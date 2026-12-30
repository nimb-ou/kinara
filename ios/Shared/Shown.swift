// What stands on the locked screen. The app works it out (Kinara/Ride.swift, Kinara/Live.swift), the widget draws it (Live/Live.swift).
import Foundation

nonisolated struct RideNow: Codable, Hashable, Sendable {
  enum Phase: String, Codable { case waits, rides, there, past }
  var phase: Phase
  var from: String  // where you get on
  var leaves: Date  // by the timetable
  var to: String  // where you get off
  var arrives: Date  // expected there, with today's delay
  var at: String?  // the stop it stands at now
  var next: String
  var nextAt: Date
  var left: Int  // stops until yours; 1 = yours is next
  var late: Int  // minutes, negative = early
  var sure: Bool  // from a GPS position. Otherwise by the timetable, with the last delay that was seen
  var seen: Date?  // the last GPS position that fitted this train
  var began: Date  // the line fills by itself from here to `arrives`
  var marks: [Double]  // the stops in between, as parts of the line
}

nonisolated struct TrackNow: Codable, Hashable, Sendable {
  var km: Double
  var minutes: Int  // moving
  var paused: Bool
}

nonisolated extension Date {
  /// "16:05", always India's time.
  var clock: String {
    let minutes = Int((timeIntervalSince1970 + 19_800) / 60) % 1440
    return String(format: "%02d:%02d", minutes / 60, minutes % 60)
  }
}
