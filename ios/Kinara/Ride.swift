// The train you are on, worked out without the page: iOS stops the page's JavaScript when the phone is locked.
// The same sums as src/trains/onboard.ts, on the stops the page handed over. No clock and no GPS in here, so it can be
// tested on a Mac (ios/check). Times are ms since 1970, distances km along the line.
import Foundation

nonisolated struct Fix: Sendable {
  let t: Double
  let lat, lon: Double
  let acc: Double
  let speed: Double?  // m/s
}

nonisolated struct Ride: Codable, Sendable {
  /// What the page hands over with `live.ride`.
  struct Plan: Codable, Sendable, Equatable {
    struct Stop: Codable, Sendable, Equatable {
      let name: String
      let lat, lon: Double?
      let arr, dep: Double
      let km: Double
    }
    let no: String
    let name: String
    let start: Double  // 00:00 of the day it left its first station
    let stops: [Stop]  // from where you get on to the last one
    let to: Int  // where you get off
    let line: [[Double]]?  // [lat, lon, km]: the stations it only passes lie on it too
    let gone: Bool?  // seen moving off before its time

    var good: Bool {
      stops.count > 1 && stops.indices.contains(to) && to > 0
        && zip(stops, stops.dropFirst()).allSatisfy { $0.km <= $1.km && $0.dep <= $1.arr }
    }
  }
  struct Seen: Codable, Sendable {
    var km: Double
    var t: Double
    var late: Double  // ms
  }

  private(set) var plan: Plan
  private(set) var seen: Seen?
  private var gone: Bool
  private var stood = false  // you were at the stop where you get on
  private var reached: Double?  // when it came to your stop

  init(_ plan: Plan) {
    self.plan = plan
    gone = plan.gone ?? false
  }

  /// The page hands over the same train again, perhaps with another stop to get off at.
  mutating func take(_ new: Plan) {
    if new.to != plan.to || new.stops != plan.stops { reached = nil }
    plan = new
    gone = gone || new.gone ?? false
  }

  var leaves: Double { plan.stops[0].dep }
  private var stops: [Plan.Stop] { plan.stops }
  private var goal: Plan.Stop { plan.stops[plan.to] }
  private var last: Int { plan.stops.count - 1 }
  private static let minute = 60_000.0

  // MARK: Along the line

  /// The nearest point on the line. `near` is where it should be about now: where a line passes a place twice, that decides.
  private func along(_ fix: Fix, near: Double) -> (km: Double, off: Double)? {
    let line =
      plan.line
      ?? stops.compactMap { stop in stop.lat.flatMap { a in stop.lon.map { [a, $0, stop.km] } } }
    let y = 111.2
    let x = cos(fix.lat * .pi / 180) * y
    var best: (km: Double, off: Double)?
    var cost = Double.infinity
    for (a, b) in zip(line, line.dropFirst()) {
      let ax = (a[1] - fix.lon) * x
      let ay = (a[0] - fix.lat) * y
      let dx = (b[1] - a[1]) * x
      let dy = (b[0] - a[0]) * y
      let long = dx * dx + dy * dy
      let f = long > 0 ? min(1, max(0, -(ax * dx + ay * dy) / long)) : 0
      let off = hypot(ax + f * dx, ay + f * dy)
      let km = a[2] + f * (b[2] - a[2])
      let price = off + min(6, abs(km - near) * 0.03)
      if price < cost {
        cost = price
        best = (km, off)
      }
    }
    return best
  }

  /// When the timetable has it there. At a stop: the time it leaves.
  private func due(_ km: Double) -> Double {
    if km <= stops[0].km { return stops[0].dep }
    for (a, b) in zip(stops, stops.dropFirst()) where km < b.km {
      return a.dep + (km - a.km) / (b.km - a.km) * (b.arr - a.dep)
    }
    return stops[last].arr
  }

  /// Where the timetable has it at a time.
  private func km(at ms: Double) -> Double {
    if ms <= stops[0].dep { return stops[0].km }
    for (a, b) in zip(stops, stops.dropFirst()) {
      if ms < b.arr { return a.km + (ms - a.dep) / (b.arr - a.dep) * (b.km - a.km) }
      if ms <= b.dep { return b.km }
    }
    return stops[last].km
  }

  /// The stop it stands at.
  private func halt(_ km: Double) -> Int? {
    stops.indices.filter { abs(stops[$0].km - km) <= 0.7 }
      .min { abs(stops[$0].km - km) < abs(stops[$1].km - km) }
  }

  /// Standing in a station before it is due out is not late, and where you get on you may be waiting for it: that is not early.
  private func late(_ km: Double, _ ms: Double) -> Double {
    guard let j = halt(km) else { return ms - due(km) }
    if j > 0, ms < stops[j].arr || j == last { return ms - stops[j].arr }
    return max(0, ms - stops[j].dep)
  }

  // MARK: A GPS position

  mutating func saw(_ fix: Fix) {
    guard fix.acc >= 0, fix.acc <= 3000, fix.t > seen?.t ?? 0 else { return }
    if !gone, fix.t < leaves {
      guard leftEarly(fix) else { return }
      gone = true
    }
    let near = km(at: fix.t - (seen?.late ?? 0))
    guard var spot = along(fix, near: near), spot.off <= 9 + fix.acc / 1000 else { return }
    // A small step back is GPS noise or a bend in the real track, not a train going backwards.
    if let seen, spot.km < seen.km, seen.km - spot.km < 0.6 + fix.acc / 1000,
      fix.t - seen.t < 30 * Self.minute
    {
      spot.km = seen.km
    }
    // "You are there" needs a good position close to the stop.
    if fix.acc > 500 || spot.off > 1.5, abs(spot.km - goal.km) <= 1 {
      spot.km = min(spot.km, goal.km - 1)
    }
    seen = Seen(km: spot.km, t: fix.t, late: late(spot.km, fix.t))
    if halt(spot.km) == plan.to, reached == nil { reached = fix.t }
  }

  /// Off before its time: you were at your stop, and now you move along its line. A new timetable can do that.
  private mutating func leftEarly(_ fix: Fix) -> Bool {
    guard leaves - fix.t <= 90 * Self.minute, fix.acc <= 200, let lat = stops[0].lat,
      let lon = stops[0].lon
    else { return false }
    if hypot(fix.lat - lat, (fix.lon - lon) * cos(lat * .pi / 180)) * 111.2 < 1 { stood = true }
    guard stood, let spot = along(fix, near: stops[0].km), spot.off <= 9 else { return false }
    return spot.km - stops[0].km > 3 && fix.speed ?? 0 > 5.5
  }

  // MARK: What to show

  /// `old` is what stands there now. A few seconds of difference do not change a minute on it, and the line moves by itself.
  func now(_ ms: Double, after old: RideNow? = nil) -> RideNow {
    let waits = !gone && ms < leaves
    let fresh = !waits && seen.map { ms - $0.t < 2 * Self.minute } ?? false
    var place = stops[0].km
    var behind = 0.0
    if let seen, !waits {
      behind = fresh ? late(seen.km, ms) : seen.late
      // Without GPS it is carried on by the timetable, but never past your stop.
      let carried = min(km(at: ms - behind), goal.km)
      place = fresh ? seen.km : max(seen.km, carried)
    } else if !waits {
      place = min(km(at: ms), goal.km)
    }
    let at = halt(place)
    let next = at.map { $0 + 1 } ?? stops.firstIndex { $0.km > place } ?? last + 1

    // It makes up no time on the way, but never leaves a stop before it is due.
    var clock = max(ms, at.map { $0 < last ? stops[$0].dep : ms } ?? ms)
    var from = at.map { $0 < last ? stops[$0].dep : stops[$0].arr } ?? due(place)
    var etas: [Int: Double] = [:]
    for j in stride(from: next, through: last, by: 1) {
      let eta = max(ms, clock + stops[j].arr - from)
      etas[j] = eta
      from = stops[j].dep
      clock = max(stops[j].dep, eta + min(2 * Self.minute, stops[j].dep - stops[j].arr))
    }

    let phase: RideNow.Phase =
      waits || fresh && at == 0
      ? .waits : at == plan.to ? .there : next > plan.to ? .past : .rides
    let arrives = etas[plan.to] ?? reached ?? goal.arr + behind
    let trip = goal.arr - leaves
    let part = min(0.98, max(0, (due(place) - leaves) / trip))
    let there = Self.whole(arrives, old?.arrives)
    var began = Self.whole(
      min(ms, arrives - Self.minute) - part / (1 - part) * max(0, arrives - ms))
    if let old, old.arrives == there, there.ms > ms {
      let shown = (ms - old.began.ms) / (old.arrives.ms - old.began.ms)
      if abs(shown - part) < 0.03 { began = old.began }
    }
    if waits { began = Date(ms: leaves) }  // empty until it leaves
    let board = min(next, last)
    let name = stops[board].name
    var minutes = Int((behind / Self.minute).rounded())
    if let old, abs(behind / Self.minute - Double(old.late)) < 0.9 { minutes = old.late }
    return RideNow(
      phase: phase, from: stops[0].name, leaves: Date(ms: leaves), to: goal.name,
      arrives: there, at: at.map { stops[$0].name }, next: name,
      nextAt: Self.whole(etas[board] ?? ms, old?.next == name ? old?.nextAt : nil),
      left: plan.to - next + 1,
      late: minutes, sure: fresh,
      seen: fresh ? nil : seen.map { Self.whole($0.t) }, began: began,
      marks: plan.to < 16 ? stops[1..<plan.to].map { ($0.arr - leaves) / trip } : [])
  }

  /// Minutes are what can be read, so only a new minute is something new.
  private static func whole(_ ms: Double, _ old: Date? = nil) -> Date {
    if let old, (-0.25..<1.25).contains((ms - old.ms) / minute) { return old }
    return Date(ms: (ms / minute).rounded(.down) * minute)
  }

  /// Until when that can be trusted if Safar no longer runs.
  func until(_ shown: RideNow, _ ms: Double) -> Double {
    switch shown.phase {
    case .waits where ms < leaves: leaves + Self.minute
    case .rides:
      min(max(shown.nextAt.ms + 2 * Self.minute, ms + 4 * Self.minute), ms + 10 * Self.minute)
    default: ms + 10 * Self.minute
    }
  }

  /// You got off, or it is long past the time. A train stands at your stop for some minutes, and may take you on by mistake.
  func over(_ ms: Double) -> Bool {
    let state = now(ms)
    if state.phase == .there, let reached,
      ms - reached >= max(Self.minute, goal.dep - goal.arr) + 2 * Self.minute
    {
      return true
    }
    return ms > goal.arr + max(0, seen?.late ?? 0) + 90 * Self.minute
  }
}
