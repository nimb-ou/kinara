// The train, or the recording, on the locked screen and in the Dynamic Island (Live Activities). Ride.swift and Meter.swift
// do the sums. iOS starts one only while Safar is in front, and ends it by itself after eight hours.
import ActivityKit
import CoreLocation
import UIKit
import os

final class Live {
  static let shared = Live()
  private static let saved = "ride.json"
  private static let early = 90 * 60_000.0  // how long before it leaves the train appears
  private static let old = 4 * 3_600_000.0  // opened again after that long, it starts anew, for another eight hours
  private let log = Logger(subsystem: "app.kinara.trip", category: "live")

  private struct Saved: Codable {
    var ride: Ride
    var made = Date.now.ms
    var closed = false  // over, or swiped away: it does not come back by itself
  }
  private var kept: Saved?
  private var train: Activity<RideActivity>?
  private var shown: RideNow?
  private var good = 0.0  // ms: until when `shown` can stand there without us
  private var sent = 0.0
  private var beat: Task<Void, Never>?
  private var eyes: Task<Void, Never>?

  private var track: Track?
  private var meter = Meter("")
  private var held: [Fix]?  // fixes that came while the file was still being read
  private var record: Activity<TrackActivity>?
  private var count: TrackNow?
  private var counted = 0.0
  private var began = 0.0

  /// The train on the locked screen needs to know where it is, as the alarm does.
  var following: Bool {
    guard let kept, !kept.closed, let train else { return false }
    return train.activityState != .pending || Date.now.ms >= kept.ride.leaves - Self.early
  }

  // MARK: To the system, one after the other

  private var line: Task<Void, Never>?
  private func then(_ work: @escaping @Sendable () async -> Void) {
    let before = line
    line = Task {
      await before?.value
      await work()
    }
  }

  private func away(_ one: Activity<RideActivity>) {
    let id = one.id
    then { await Self.send(RideActivity.self, id, nil, away: .immediate) }
  }
  private func away(_ one: Activity<TrackActivity>) {
    let id = one.id
    then { await Self.send(TrackActivity.self, id, nil, away: .immediate) }
  }

  @concurrent nonisolated private static func send<A: ActivityAttributes>(
    _ type: A.Type, _ id: String, _ content: ActivityContent<A.ContentState>?,
    away: ActivityUIDismissalPolicy? = nil
  ) async {
    for one in Activity<A>.activities where one.id == id {
      if let away {
        await one.end(content, dismissalPolicy: away)
      } else if let content {
        await one.update(content)
      }
    }
  }

  // MARK: Start, and in front again

  func start() {
    kept = Disk.read(Saved.self, Self.saved)
    if let kept, kept.ride.over(Date.now.ms) { self.kept?.closed = true }
    find()
    refresh()
  }

  /// Only now can a new one start.
  func opened() {
    if let kept, !kept.closed, !kept.ride.over(Date.now.ms) {
      if Date.now.ms - kept.made > Self.old, train?.activityState != .pending { stopTrain() }
      if train == nil { begin() }
    }
    if track != nil, held == nil {
      if Date.now.ms - began > Self.old, let old = record {
        record = nil
        away(old)
      }
      if record == nil { beginTrack() }  // one that was swiped away is still held, so it stays away
    }
    refresh()
  }

  /// After Safar was closed its activities still stand there: go on with the one that fits, and end the others.
  private func find() {
    for one in Activity<RideActivity>.activities {
      if train == nil, let kept, !kept.closed, one.attributes.no == kept.ride.plan.no,
        one.attributes.start == kept.ride.plan.start,
        [.active, .stale, .pending].contains(one.activityState)
      {
        hold(one)
      } else {
        away(one)
      }
    }
  }

  // MARK: The train

  /// The page hands over the train: when it is chosen, when something about it changes, and each time the page starts.
  func ride(_ plan: Ride.Plan) -> Bool {
    let same = kept?.ride.plan.no == plan.no && kept?.ride.plan.start == plan.start
    if same, let was = kept {
      let other = was.ride.plan.to != plan.to
      if !other, was.closed || was.ride.plan == plan { return !was.closed && train != nil }
      if train?.activityState == .pending { stopTrain() }  // it is asked for again, with the change
      kept?.ride.take(plan)
      if other { kept?.closed = false }
    } else {
      stopTrain()
      kept = Saved(ride: Ride(plan))
    }
    if let ride = kept?.ride, ride.over(Date.now.ms) { kept?.closed = true }
    save()
    if Life.inFront, train == nil, kept?.closed == false { begin() }
    refresh()
    Place.shared.tune()
    return train != nil
  }

  func end() {
    stopTrain()
    kept = nil
    Disk.remove(Self.saved)
    Place.shared.tune()
  }

  private func stopTrain() {
    guard let old = train else { return }
    train = nil
    shown = nil
    away(old)
  }

  private func save() { if let kept { Disk.write(kept, Self.saved) } }

  private func begin() {
    guard let kept, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let ride = kept.ride
    let ms = Date.now.ms
    let state = ride.now(ms)
    let look = RideActivity(no: ride.plan.no, name: ride.plan.name, start: ride.plan.start)
    let content = ActivityContent(
      state: state, staleDate: Date(ms: ride.until(state, ms)), relevanceScore: 100)
    do {
      if ride.leaves - ms > Self.early {
        // iOS brings it by itself, also when Safar is closed by then.
        hold(
          try Activity.request(
            attributes: look, content: content, pushType: nil, style: .standard,
            alertConfiguration: AlertConfiguration(
              title: "Your train leaves at \(state.leaves.clock)",
              body: "\(ride.plan.no) from \(state.from)", sound: .default),
            start: Date(ms: ride.leaves - Self.early)))
      } else {
        hold(try Activity.request(attributes: look, content: content))
      }
      shown = state
      sent = ms
      good = ride.until(state, ms)
      self.kept?.made = max(ms, ride.leaves - Self.early)
      save()
      log.notice("train \(ride.plan.no, privacy: .public) on the locked screen")
    } catch { log.error("no train on the locked screen: \(error, privacy: .public)") }
  }

  private func hold(_ one: Activity<RideActivity>) {
    train = one
    shown = one.content.state
    good = one.content.staleDate?.ms ?? 0
    eyes?.cancel()
    eyes = Task { [weak self] in
      for await state in one.activityStateUpdates where [.ended, .dismissed].contains(state) {
        guard let self, train?.id == one.id else { return }
        train = nil
        // Ended without us: eight hours are over, and it may come back. Dismissed: someone swiped it away,
        // or switched all of them off in Settings, and then it comes back when they are on again.
        if state == .dismissed, ActivityAuthorizationInfo().areActivitiesEnabled {
          log.notice("the train was swiped away")
          kept?.closed = true
          save()
        }
        Place.shared.tune()
        return
      }
    }
    keepTime()
  }

  /// Without fixes nothing else would move them on.
  private func keepTime() {
    guard beat == nil else { return }
    beat = Task {
      while train != nil || record != nil {
        refresh()
        tally()
        try? await Task.sleep(for: .seconds(15))
      }
      beat = nil
    }
  }

  func saw(_ fix: CLLocation) {
    guard following, fix.timestamp.ms - (kept?.ride.seen?.t ?? 0) >= 5000 else { return }
    let had = kept?.ride.seen?.t
    kept?.ride.saw(Fix(fix))
    guard kept?.ride.seen?.t != had else { return }
    refresh()
  }

  /// Sends only what can be seen to change, and in time a new "good until" while nothing does.
  private func refresh() {
    guard let kept, let train, !kept.closed else { return }
    guard train.activityState != .pending else { return }
    let ms = Date.now.ms
    let state = kept.ride.now(ms, after: shown)
    if kept.ride.over(ms) {
      log.notice("the ride is over")
      self.kept?.closed = true
      self.train = nil
      save()
      Place.shared.tune()
      let last = ActivityContent(state: state, staleDate: nil)
      let id = train.id
      then { await Self.send(RideActivity.self, id, last, away: .after(.now + 300)) }
      return
    }
    let big =
      state.phase != shown?.phase || state.next != shown?.next || state.at != shown?.at
      || state.to != shown?.to || state.sure != shown?.sure
    let until = kept.ride.until(state, ms)
    let tired = good - ms < 3 * 60_000 && until - good > 60_000
    guard big || ms - sent > 25_000 && (tired || state != shown) else { return }
    shown = state
    sent = ms
    good = until
    save()
    let content = ActivityContent(state: state, staleDate: Date(ms: good), relevanceScore: 100)
    log.notice(
      "\(state.phase.rawValue, privacy: .public): \(state.next, privacy: .public) \(state.nextAt.clock, privacy: .public), \(state.left) to go, \(state.late) min, \(state.sure ? "GPS" : "timetable", privacy: .public)"
    )
    let id = train.id
    then { await Self.send(RideActivity.self, id, content) }
  }

  // MARK: The recording

  func record(_ new: Track?) {
    let old = track
    track = new
    guard let new else {
      for one in Activity<TrackActivity>.activities {
        away(one)
      }
      record = nil
      return
    }
    if old?.id != new.id {
      meter = Meter(new.kind)
      held = []
      count = nil
      record = nil
      for one in Activity<TrackActivity>.activities {
        if one.attributes.id == new.id, [.active, .stale].contains(one.activityState) {
          record = one
          keepTime()
        } else {
          away(one)
        }
      }
      // What is already in the file: after a restart that is the whole track so far.
      Task {
        let rows = await TrackFile.points(new.id, from: 0).points
        guard track?.id == new.id else { return }
        var cuts = (new.cuts ?? [])[...]
        for row in rows {
          guard let fix = Fix(row) else { continue }
          while let cut = cuts.first, fix.t > cut {
            meter.cut()
            cuts.removeFirst()
          }
          meter.add(fix)
        }
        let waiting = held ?? []
        held = nil
        waiting.forEach { meter.add($0) }
        if Life.inFront, record == nil { beginTrack() }
        tally()
      }
    } else if new.paused, old?.paused == false {
      meter.cut()
    }
    tally()
  }

  func recorded(_ fix: CLLocation) {
    if held != nil { held?.append(Fix(fix)) } else { meter.add(Fix(fix)) }
    tally()
  }

  private var tallied: TrackNow {
    TrackNow(
      km: (meter.km * 10).rounded(.down) / 10, minutes: Int(meter.secs / 60),
      paused: track?.paused ?? false)
  }

  private func beginTrack() {
    guard let track, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    do {
      count = tallied
      counted = Date.now.ms
      record = try Activity.request(
        attributes: TrackActivity(id: track.id, kind: track.kind, started: Date(ms: track.started)),
        content: .init(state: tallied, staleDate: .now + 600))
      began = counted
      keepTime()
    } catch { log.error("no recording on the locked screen: \(error, privacy: .public)") }
  }

  private func tally() {
    if !ActivityAuthorizationInfo().areActivitiesEnabled { record = nil }  // switched off in Settings, not swiped away
    guard let record, held == nil else { return }
    let state = tallied
    let rest = Date.now.ms - counted
    guard state.paused != count?.paused || state != count && rest > 20_000 || rest > 300_000 else {
      return
    }
    count = state
    counted = Date.now.ms
    // While it is paused Safar may sleep, and what stands there stays true.
    let content = ActivityContent(state: state, staleDate: state.paused ? nil : .now + 600)
    let id = record.id
    then { await Self.send(TrackActivity.self, id, content) }
  }
}

nonisolated extension Fix {
  init(_ fix: CLLocation) {
    self.init(
      t: fix.timestamp.ms, lat: fix.coordinate.latitude, lon: fix.coordinate.longitude,
      acc: fix.horizontalAccuracy, speed: fix.speed >= 0 ? fix.speed : nil)
  }
  /// A line of a track's file.
  init?(_ row: [Double?]) {
    guard row.count >= 4, let t = row[0], let lat = row[1], let lon = row[2], let acc = row[3]
    else {
      return nil
    }
    self.init(t: t, lat: lat, lon: lon, acc: acc, speed: row.count > 5 ? row[5] : nil)
  }
}
