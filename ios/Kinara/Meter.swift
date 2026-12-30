// Distance and moving time of a recording, the same sums as src/record/meter.ts, so that the locked screen and the page agree.
// Line by line the same on purpose, without heights: change both together. ios/check compares them.
import Foundation

nonisolated struct Meter: Sendable {
  private struct Rules { let acc, step, slow, top, q, gap: Double }
  private struct Spot { var t, lat, lon: Double }

  private(set) var km = 0.0
  private(set) var secs = 0.0
  private let r: Rules
  private var last: Fix?
  private var x: (lat: Double, lon: Double, v: Double)?  // the smoothed position and its doubt
  private var end: Spot?  // the end of the measured line
  private var near = (t: 0.0, d: 0.0)
  private var odd: [Fix] = []
  private var broken = false
  private var win: [Spot] = []
  private var stopped = false

  init(_ kind: String) {
    r =
      switch kind {
      case "run": Rules(acc: 40, step: 6, slow: 0.6, top: 9, q: 3.5, gap: 300)
      case "ride": Rules(acc: 45, step: 8, slow: 0.8, top: 25, q: 8, gap: 300)
      case "paddle": Rules(acc: 40, step: 6, slow: 0.25, top: 7, q: 1.8, gap: 600)
      case "travel": Rules(acc: 70, step: 15, slow: 1, top: 60, q: 25, gap: 3600)
      default: Rules(acc: 40, step: 5, slow: 0.35, top: 5, q: 1.6, gap: 600)
      }
  }

  private static func metres(_ a: Spot, _ b: Spot) -> Double {
    hypot(b.lat - a.lat, (b.lon - a.lon) * cos((a.lat + b.lat) / 2 * .pi / 180)) * 111195
  }

  /// Pause, or any known break: the next fix starts a new piece of line.
  mutating func cut() {
    x = nil
    odd = []
    broken = true
    win = []
    stopped = false
  }

  mutating func add(_ p: Fix) {
    if let last, p.t <= last.t { return }
    guard p.acc > 0, p.acc <= r.acc else { return }
    let dt = last.map { (p.t - $0.t) / 1000 } ?? 0
    if x != nil, dt > r.gap { cut() }
    let raw = Spot(t: p.t, lat: p.lat, lon: p.lon)
    var at = raw
    if let was = x, let last {
      let far = Self.metres(Spot(t: 0, lat: last.lat, lon: last.lon), raw)
      if far > r.top * max(1, dt) + p.acc + 10 {
        odd.append(p)
        if odd.count < 5 { return }
        let again = odd.suffix(2)
        cut()
        self.last = nil
        for fix in again { add(fix) }
        return
      }
      odd = []
      let v = was.v + min(120, dt) * r.q * r.q
      let k = v / (v + p.acc * p.acc)
      at.lat = was.lat + k * (p.lat - was.lat)
      at.lon = was.lon + k * (p.lon - was.lon)
      x = (at.lat, at.lon, (1 - k) * v)
    } else {
      x = (p.lat, p.lon, p.acc * p.acc)
    }
    last = p
    standing(raw, p.acc, dt)
    guard let a = end, !broken else {
      end = at
      broken = false
      near = (p.t, 0)
      return
    }
    let d = Self.metres(a, at)
    let need = max(r.step, min(25, p.acc * 0.75))
    if stopped {
      if d < need || d < near.d { near = (p.t, d) }
      return
    }
    if d < need {
      if d < need * 0.5 || d < near.d { near = (p.t, d) }
      return
    }
    let took = (p.t - near.t) / 1000
    let went = d - near.d
    let all = (p.t - a.t) / 1000
    var speed = took > 0 && went > 0 ? went / took : d / max(1, all)
    if dt > 45 { speed = d / all }
    let still = (p.speed.map { $0 >= 0 && $0 < 0.2 } ?? false) && dt < 10 && speed < r.slow * 2.5
    end = at
    near = (p.t, 0)
    if speed < r.slow || still { return }
    km += d / 1000
    secs += min(all, d / speed)
  }

  /// Compares where you were on average in the older and the newer half of the last 40 s.
  private mutating func standing(_ p: Spot, _ acc: Double, _ dt: Double) {
    if dt > 20 {
      win = []
      stopped = false
    }
    win.append(p)
    win.removeFirst(win.firstIndex { $0.t >= p.t - 40_000 } ?? 0)
    guard p.t - win[0].t >= 24_000, win.count >= 4 else { return }
    let mid = (p.t + win[0].t) / 2
    func half(_ all: [Spot]) -> Spot {
      let n = Double(all.count)
      return Spot(
        t: all.reduce(0) { $0 + $1.t } / n, lat: all.reduce(0) { $0 + $1.lat } / n,
        lon: all.reduce(0) { $0 + $1.lon } / n)
    }
    let a = half(win.filter { $0.t < mid })
    let b = half(win.filter { $0.t >= mid })
    let secs = (b.t - a.t) / 1000
    guard secs > 5 else { return }
    let need = max(r.slow, min(1, acc * 0.85 / secs))
    stopped = Self.metres(a, b) / secs < (stopped ? need * 1.5 : need)
  }
}
