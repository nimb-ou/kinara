// The two things that can stand on the locked screen: a train, and a recording.
import ActivityKit
import Foundation

nonisolated struct RideActivity: ActivityAttributes {
  typealias ContentState = RideNow
  let no: String
  let name: String
  let start: Double  // ms: 00:00 of the day it left its first station
}

nonisolated struct TrackActivity: ActivityAttributes {
  typealias ContentState = TrackNow
  let id: String
  let kind: String
  let started: Date
}
