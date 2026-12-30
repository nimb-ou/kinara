// Where the phone is: the dot on the map, the compass, and the walk or ride being recorded.
import CoreLocation
import UIKit
import os

nonisolated struct Track: Codable, Sendable {
  let id: String
  let kind: String
  let started: Double
  var paused = false
  var cuts: [Double]?  // ms: each time it was paused
}

final class Place: NSObject, CLLocationManagerDelegate {
  static let shared = Place()
  private static let saved = "track.json"
  private let log = Logger(subsystem: "app.kinara.trip", category: "place")

  private let manager = CLLocationManager()
  private var session: CLBackgroundActivitySession?
  private var asking: [CheckedContinuation<Bool, Never>] = []

  // What the page wants to see.
  private var follow = false
  private var precise = false
  private var compass = false
  private var told = ""
  private var shown = Date.distantPast
  private var last: CLLocation?

  private(set) var track: Track?
  private var kept = Date.now  // only fixes newer than this go into the track

  func start() {
    manager.delegate = self
    manager.pausesLocationUpdatesAutomatically = false
    manager.showsBackgroundLocationIndicator = true
    manager.activityType = .otherNavigation
    manager.headingFilter = 2
    track = Disk.read(Track.self, Self.saved)
    if let track {
      log.notice("carrying on with track \(track.id, privacy: .public)")
      Live.shared.record(track)
    }
    tune()
  }

  /// Safar is in front again. Only now can a background session be sure to start, so make a new one.
  func opened() {
    if session != nil {
      let new = CLBackgroundActivitySession()
      session?.invalidate()
      session = new
    }
    tune()
  }

  // MARK: Permission

  private var allowed: Bool {
    [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus)
  }

  /// Asks the first time, and waits for the answer.
  func allow() async -> Bool {
    if manager.authorizationStatus == .notDetermined {
      return await withCheckedContinuation {
        asking.append($0)
        manager.requestWhenInUseAuthorization()
      }
    }
    return allowed
  }

  /// If "Precise Location" is off, asks to have it on for now. Without it the dot is kilometres off and no alarm can work.
  func exact() {
    guard allowed, manager.accuracyAuthorization == .reducedAccuracy else { return }
    manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "trip")
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard manager.authorizationStatus != .notDetermined else { return }
    let waiting = asking
    asking = []
    waiting.forEach { $0.resume(returning: allowed) }
    tune()
    if follow, state != told {
      told = state
      Page.shared.tell("locstate", ["state": state], keep: true)
    }
  }

  private var state: String {
    guard follow else { return "off" }
    if manager.authorizationStatus == .notDetermined { return "asking" }
    return allowed ? "on" : "denied"
  }

  // MARK: The page's wishes

  func follow(_ on: Bool, precise: Bool) -> String {
    follow = on
    self.precise = precise
    if on, manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
    told = state
    shown = .distantPast
    tune()
    if on, precise { exact() }
    // The place we already know, so the dot does not wait for the next fix.
    if on, allowed, let last, last.timestamp.timeIntervalSinceNow > -300 { Task { show(last) } }
    return told
  }

  func compass(_ on: Bool) {
    compass = on
    tune()
  }

  /// A new page starts without wishes.
  func forget() {
    follow = false
    compass = false
    tune()
  }

  // MARK: Tracks

  func startTrack(_ id: String, _ kind: String) async -> Bool {
    if track?.id == id { return resumeTrack(id) }
    guard await allow(), TrackFile.create(id) else { return false }
    exact()
    if let track {
      log.notice("track \(track.id, privacy: .public) ends because another one starts")
    }
    set(Track(id: id, kind: kind, started: Date.now.ms))
    return true
  }

  func pauseTrack(_ id: String) -> Bool {
    change(id) {
      $0.paused = true
      $0.cuts = ($0.cuts ?? []) + [Date.now.ms]
    }
  }
  func resumeTrack(_ id: String) -> Bool { change(id) { $0.paused = false } }

  func stopTrack(_ id: String) -> Bool {
    guard track?.id == id else { return false }
    set(nil)
    return true
  }

  private func change(_ id: String, _ edit: (inout Track) -> Void) -> Bool {
    guard var new = track, new.id == id else { return false }
    edit(&new)
    set(new)
    return true
  }

  private func set(_ new: Track?) {
    track = new
    kept = .now
    if let new { Disk.write(new, Self.saved) } else { Disk.remove(Self.saved) }
    Live.shared.record(new)
    tune()
  }

  // MARK: Core Location

  /// Sets GPS to the least that everything asked for needs. Called whenever a need changes.
  func tune() {
    guard allowed else { return manager.stopUpdatingLocation() }
    let recording = track.map { !$0.paused } ?? false
    let working = recording || !Alarms.shared.waiting.isEmpty || Live.shared.following
    let looking = follow && Life.inFront

    // Without this session iOS 26 and later may stop giving fixes about a minute after the screen locks.
    if working, session == nil { session = CLBackgroundActivitySession() }
    if !working {
      session?.invalidate()
      session = nil
    }
    manager.allowsBackgroundLocationUpdates = working
    // Never coarser than 100 m and never with a distance filter: iOS would then put the app to sleep.
    // With the map in front of you the dot has to be right.
    let best = recording || looking || Alarms.shared.near
    let accuracy = best ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters
    if accuracy != manager.desiredAccuracy {
      log.notice("GPS \(best ? "best" : "coarse", privacy: .public)")
    }
    manager.desiredAccuracy = accuracy
    if working || looking {
      manager.startUpdatingLocation()
    } else {
      manager.stopUpdatingLocation()
    }
    if compass, Life.inFront {
      manager.startUpdatingHeading()
    } else {
      manager.stopUpdatingHeading()
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations fixes: [CLLocation]) {
    let good = fixes.filter { $0.horizontalAccuracy >= 0 }
    record(good)
    guard let fix = good.last else { return }
    last = fix
    Alarms.shared.saw(fix)
    Live.shared.saw(fix)
    show(fix)
  }

  func locationManager(_ manager: CLLocationManager, didUpdateHeading heading: CLHeading) {
    guard compass, Life.inFront, heading.headingAccuracy >= 0 else { return }
    let deg = heading.trueHeading >= 0 ? heading.trueHeading : heading.magneticHeading
    Page.shared.tell("heading", ["deg": (deg * 10).rounded() / 10])
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
    log.notice("no fix: \(error.localizedDescription, privacy: .public)")  // it keeps trying by itself
  }

  private func record(_ fixes: [CLLocation]) {
    guard let track, !track.paused else { return }
    var lines = ""
    for fix in fixes where fix.horizontalAccuracy < 50 && fix.timestamp > kept {
      kept = fix.timestamp
      let alt = fix.verticalAccuracy > 0 ? String(format: "%.1f", fix.altitude) : "null"
      let speed = fix.speed >= 0 ? String(format: "%.2f", fix.speed) : "null"
      lines += String(
        format: "[%.0f,%.6f,%.6f,%.1f,%@,%@]\n", fix.timestamp.ms, fix.coordinate.latitude,
        fix.coordinate.longitude,
        fix.horizontalAccuracy, alt, speed)
      Live.shared.recorded(fix)
    }
    if !lines.isEmpty { TrackFile.append(lines, to: track.id) }
  }

  private func show(_ fix: CLLocation) {
    guard follow, Life.inFront, fix.timestamp.timeIntervalSince(shown) >= 0.9 else { return }
    shown = fix.timestamp
    Page.shared.tell(
      "loc",
      [
        "t": fix.timestamp.ms, "lat": fix.coordinate.latitude, "lon": fix.coordinate.longitude,
        "acc": fix.horizontalAccuracy, "alt": orNull(fix.verticalAccuracy > 0 ? fix.altitude : nil),
        "speed": orNull(fix.speed >= 0 ? fix.speed : nil),
        "course": orNull(fix.course >= 0 ? fix.course : nil),
      ])
  }
}
