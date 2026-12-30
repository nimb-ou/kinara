// Wakes someone asleep on a train. Four things can ring, so that one of them failing does not mean a missed station:
// 1. GPS says we are close: an AlarmKit alarm (it also sounds on silent), a notification and a looping sound.
// 2. A backup alarm for the expected arrival waits with the system. It rings even if Kinara is dead or GPS is lost.
// 3. The system itself watches for the place and shows a notification, also if Kinara is dead.
// Reminders, which are plain notifications, live here too.
import AVFoundation
import ActivityKit
import AlarmKit
import AppIntents
import CoreLocation
import SwiftUI
import UserNotifications
import os

nonisolated struct Station: Codable, Sendable {
  let id: String
  let lat: Double
  let lon: Double
  let meters: Double
  let title: String
  let body: String
  let eta: Double?  // ms, from the page
  let starts: Double?  // ms: when the train leaves. Set the evening before, that is hours away
  var away: Bool?  // we have been outside the circle since then
  var made = Date.now.ms
  var first: [Double]?  // [ms, metres left] at the first fix, for the average speed
  var backup: Double?  // ms: when the system rings by itself
  var backupID: UUID?  // the AlarmKit alarm that does it; without one it is a notification
}

final class Alarms {
  static let shared = Alarms()
  private static let saved = "alarms.json"
  private let log = Logger(subsystem: "app.kinara.trip", category: "alarm")
  private let notes = UNUserNotificationCenter.current()

  private(set) var waiting: [Station] = [] { didSet { Disk.write(waiting, Self.saved) } }
  private var ringing: Set<String> = []
  private var gap: [String: Double] = [:]  // metres to the edge of each circle, from the last fix
  private var moved: [String: Date] = [:]  // when each backup was last moved
  private var seen = Date.now  // the last usable fix
  private var watch: Task<Void, Never>?

  /// Within 8 km of a circle, or not sure where we are: GPS works at its best. Farther away it may rest.
  var near: Bool { waiting.contains { gap[$0.id, default: 0] < 8000 } }

  func start() {
    let old = Disk.read([Station].self, Self.saved) ?? []
    waiting = old.filter { !isOver($0) }
    // These rang by the clock while Kinara was not running.
    for station in old where rang(station) {
      Page.shared.tell("alarm", ["id": station.id], keep: true)
    }
    // Alarms the system still has but we do not know, for example after a crash halfway through moving one.
    let known = Set(waiting.compactMap(\.backupID))
    for alarm in system where alarm.state != .alerting && !known.contains(alarm.id) {
      try? AlarmManager.shared.cancel(id: alarm.id)
    }
    keepWatch()
  }

  /// Someone opened Kinara, so they are awake.
  func opened() {
    ringing = []
    Ringer.shared.stop()
    for alarm in system where alarm.state == .alerting {
      try? AlarmManager.shared.stop(id: alarm.id)
    }
  }

  private var system: [Alarm] { (try? AlarmManager.shared.alarms) ?? [] }
  private func rang(_ station: Station) -> Bool { (station.backup ?? .infinity) <= Date.now.ms }
  /// It rang, or nobody came near the place for a day and a half: a forgotten alarm must not use GPS for ever.
  private func isOver(_ station: Station) -> Bool {
    rang(station) || Date.now.ms > max(station.made, station.eta ?? 0) + 36 * 3_600_000
  }

  // MARK: Setting and clearing

  func set(_ station: Station) async -> (ok: Bool, sound: String) {
    await clear(station.id)
    let placed = await Place.shared.allow()
    waiting.append(station)
    seen = .now
    Place.shared.tune()
    Place.shared.exact()
    let loud = await mayRing()
    let quiet = await mayNotify()
    if let eta = station.eta, eta > Date.now.ms {
      await moveBackup(station.id, to: Self.lead((eta - Date.now.ms) / 1000))
    }
    if placed, quiet {
      let circle = CLCircularRegion(
        center: .init(latitude: station.lat, longitude: station.lon), radius: station.meters,
        identifier: station.id)
      circle.notifyOnExit = false
      await notify(station, UNLocationNotificationTrigger(region: circle, repeats: false))
    }
    keepWatch()
    let backed = waiting.first { $0.id == station.id }?.backup != nil
    log.notice(
      "set \(station.id, privacy: .public): place \(placed), alarm \(loud), notification \(quiet)")
    return (placed || backed, loud ? "alarm" : quiet ? "notification" : "none")
  }

  func clear(_ id: String) async {
    if let station = waiting.first(where: { $0.id == id }) {
      waiting.removeAll { $0.id == id }
      cancelBackup(station)
    }
    if ringing.contains(id) { opened() }
    gap[id] = nil
    moved[id] = nil
    notes.removePendingNotificationRequests(withIdentifiers: ["alarm-" + id])
    notes.removeDeliveredNotifications(withIdentifiers: ["alarm-" + id, "backup-" + id])
    Place.shared.tune()
  }

  private func mayRing() async -> Bool {
    if AlarmManager.shared.authorizationState == .notDetermined {
      return (try? await AlarmManager.shared.requestAuthorization()) == .authorized
    }
    return AlarmManager.shared.authorizationState == .authorized
  }

  private func mayNotify() async -> Bool {
    (try? await notes.requestAuthorization(options: [.alert, .sound])) ?? false
  }

  // MARK: Watching

  /// Every fix comes through here.
  func saw(_ fix: CLLocation) {
    guard !waiting.isEmpty, fix.timestamp.timeIntervalSinceNow > -120 else { return }
    seen = .now
    let wasNear = near
    for station in waiting {
      let left = fix.distance(from: CLLocation(latitude: station.lat, longitude: station.lon))
      let early = (station.starts ?? 0) > Date.now.ms
      if left > station.meters + 1000, station.away != true,
        let i = waiting.firstIndex(where: { $0.id == station.id })
      {
        waiting[i].away = true
      }
      // The train has not left, and we sleep near the stop it goes to: wait until we have been away from there.
      if early, left <= station.meters + 1000, station.away != true {
        gap[station.id] = 1_000_000
        continue
      }
      gap[station.id] = left - station.meters
      if left <= station.meters, fix.horizontalAccuracy <= max(5000, station.meters * 2) {
        log.notice("\(Int(left)) m from \(station.id, privacy: .public): ring")
        fire(station)
      } else if !early {
        estimate(station, left)
      }
    }
    if near != wasNear { Place.shared.tune() }
  }

  private func estimate(_ station: Station, _ left: Double) {
    guard let i = waiting.firstIndex(where: { $0.id == station.id }) else { return }
    let now = Date.now
    if waiting[i].first == nil { waiting[i].first = [now.ms, left] }
    guard let first = waiting[i].first else { return }
    let time = (now.ms - first[0]) / 1000
    let gone = first[1] - left
    let average = time > 300 && gone > 2000 ? gone / time : nil
    let planned = station.eta.map { ($0 - station.made) / 1000 }.map {
      Self.lead($0) - (now.ms - station.made) / 1000
    }
    guard let wait = Self.backup(left: left, average: average, planned: planned) else { return }

    // Moving it is a call to the system, so not for every small change.
    let rest = now.timeIntervalSince(moved[station.id] ?? .distantPast)
    let current = waiting[i].backup.map { ($0 - now.ms) / 1000 } ?? 0
    guard rest > 10 && current < 60 || rest > 30 && abs(wait - current) > 45 else { return }
    moved[station.id] = now
    Task { await moveBackup(station.id, to: wait) }
  }

  /// How long before the arrival to ring: 8 minutes, or half the time when less than 16 are left.
  nonisolated static func lead(_ seconds: Double) -> Double {
    max(seconds - min(480, seconds / 2), 150)
  }

  /// Seconds until the backup should ring, with `left` metres to go. `planned` comes from the timetable.
  /// The average speed can only make it earlier than the timetable: an average that includes an hour of waiting on the
  /// platform would push the alarm hours past the station. A late train is seen from the distance instead: the alarm
  /// waits as long as even 90 km/h could not have brought us there.
  nonisolated static func backup(left: Double, average: Double?, planned: Double?) -> Double? {
    let guess = average.map { lead(left / max($0, 11)) }
    guard let wait = [guess, planned].compactMap(\.self).min() else { return nil }
    return max(wait, lead(left / 25))
  }

  /// Looks at the clock while an alarm waits: has the backup rung, and are there still fixes?
  private func keepWatch() {
    guard watch == nil, !waiting.isEmpty else { return }
    watch = Task {
      while !waiting.isEmpty {
        try? await Task.sleep(for: .seconds(15))
        for station in waiting {
          if rang(station) {
            fire(station, byClock: true)
          } else if isOver(station) {
            await clear(station.id)
          }
        }
        // Nothing for 3 minutes: let GPS try its hardest until there is a fix again.
        if seen.timeIntervalSinceNow < -180, !gap.isEmpty {
          gap = [:]
          Place.shared.tune()
        }
      }
      watch = nil
    }
  }

  // MARK: Ringing

  private func fire(_ station: Station, byClock: Bool = false) {
    waiting.removeAll { $0.id == station.id }
    ringing.insert(station.id)
    Ringer.shared.start()
    Page.shared.tell("alarm", ["id": station.id], keep: true)
    Task {
      // The same name replaces the notification that waits for the place.
      await notify(station, nil)
      // First the new alarm, then the backup goes, so there is always one. By the clock, the backup itself is ringing.
      if !byClock, await ring(station, at: .now + 1) != nil || station.backupID == nil {
        cancelBackup(station)
      }
      Place.shared.tune()
    }
  }

  private func moveBackup(_ id: String, to wait: Double) async {
    guard let station = waiting.first(where: { $0.id == id }) else { return }
    let date = Date.now + wait
    let new = await ring(station, at: date)
    var backed = new != nil
    if new == nil {
      let clock = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
      backed = await notify(station, clock, name: "backup-")
    }
    // It may have been cleared, or have rung, while the system was busy.
    guard let i = waiting.firstIndex(where: { $0.id == id && $0.made == station.made }) else {
      if let new { try? AlarmManager.shared.cancel(id: new) }
      notes.removePendingNotificationRequests(withIdentifiers: ["backup-" + id])
      return
    }
    if let old = waiting[i].backupID { try? AlarmManager.shared.cancel(id: old) }
    waiting[i].backupID = new
    waiting[i].backup = backed ? date.ms : nil
    log.notice(
      "backup for \(id, privacy: .public) in \(Int(wait / 60)) min, by \(new == nil ? "note" : "alarm", privacy: .public)"
    )
  }

  private func cancelBackup(_ station: Station) {
    if let id = station.backupID { try? AlarmManager.shared.cancel(id: id) }
    notes.removePendingNotificationRequests(withIdentifiers: ["backup-" + station.id])
  }

  /// A plain alarm at a time: it needs no countdown, so no widget extension.
  private func ring(_ station: Station, at date: Date) async -> UUID? {
    guard AlarmManager.shared.authorizationState == .authorized else { return nil }
    let open = AlarmButton(
      text: "Open", textColor: .white, systemImageName: "arrow.up.forward.app.fill")
    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      alert = .init(
        title: "\(station.title)", secondaryButton: open, secondaryButtonBehavior: .custom)
    } else {
      let stop = AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.fill")
      alert = .init(
        title: "\(station.title)", stopButton: stop, secondaryButton: open,
        secondaryButtonBehavior: .custom)
    }
    let look = AlarmAttributes<Plain>(
      presentation: .init(alert: alert), tintColor: Color(red: 0.12, green: 0.48, blue: 0.5))
    let id = UUID()
    do {
      _ = try await AlarmManager.shared.schedule(
        id: id,
        configuration: .alarm(
          schedule: .fixed(date), attributes: look, secondaryIntent: OpenKinara()))
      return id
    } catch {
      log.error("AlarmKit said no: \(error, privacy: .public)")
      return nil
    }
  }

  @discardableResult
  private func notify(
    _ station: Station, _ trigger: UNNotificationTrigger?, name: String = "alarm-"
  ) async -> Bool {
    await post(name + station.id, station.title, station.body, trigger, loud: true)
  }

  private func post(
    _ id: String, _ title: String, _ body: String, _ trigger: UNNotificationTrigger?, loud: Bool
  ) async -> Bool {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = loud ? UNNotificationSound(named: .init("alarm.caf")) : .default  // half a minute, not one short tone
    return
      (try? await notes.add(
        UNNotificationRequest(identifier: id, content: content, trigger: trigger))) != nil
  }

  // MARK: Reminders

  func remind(_ id: String, _ title: String, _ body: String, at: Double) async -> Bool {
    let wait = Date(ms: at).timeIntervalSinceNow
    guard wait > 0, await mayNotify() else { return false }
    let clock = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
    return await post("remind-" + id, title, body, clock, loud: false)
  }

  func forget(_ id: String) {
    notes.removePendingNotificationRequests(withIdentifiers: ["remind-" + id])
    notes.removeDeliveredNotifications(withIdentifiers: ["remind-" + id])
  }
}

nonisolated struct Plain: AlarmMetadata {}

/// The "Open" button on the alarm.
nonisolated struct OpenKinara: LiveActivityIntent {
  static let title: LocalizedStringResource = "Open Kinara"
  static let supportedModes: IntentModes = .foreground(.immediate)
  func perform() async throws -> some IntentResult { .result() }
}

/// The sound that goes on until Kinara is opened. It also plays on silent, at the volume for music.
private final class Ringer {
  static let shared = Ringer()
  private let log = Logger(subsystem: "app.kinara.trip", category: "ringer")
  private var player: AVAudioPlayer?
  private var beat: Task<Void, Never>?

  func start() {
    guard beat == nil, let file = Bundle.main.url(forResource: "alarm", withExtension: "caf") else {
      return
    }
    player = try? AVAudioPlayer(contentsOf: file)
    player?.numberOfLoops = -1
    beat = Task {
      // Ten minutes at most. Each time round it starts the sound again if a call or another alarm cut it off.
      for _ in 0..<200 where !Task.isCancelled {
        if player?.isPlaying == false {
          // From the background iOS only lets a sound start if it mixes with others.
          try? AVAudioSession.sharedInstance().setCategory(.playback, options: .mixWithOthers)
          try? AVAudioSession.sharedInstance().setActive(true)
          let on = player?.play() ?? false
          log.notice("loop \(on ? "sounds" : "could not start", privacy: .public)")
        }
        try? await Task.sleep(for: .seconds(3))
      }
      if !Task.isCancelled { stop() }
    }
  }

  func stop() {
    guard beat != nil else { return }
    beat?.cancel()
    beat = nil
    player?.stop()
    player = nil
    do {
      try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      log.notice("loop over")
    } catch { log.error("the audio session stays open: \(error, privacy: .public)") }
  }
}
