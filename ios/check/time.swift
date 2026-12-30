import Foundation

/// As in Kinara/Disk.swift, which needs the phone.
nonisolated extension Date {
  var ms: Double { (timeIntervalSince1970 * 1000).rounded() }
  init(ms: Double) { self.init(timeIntervalSince1970: ms / 1000) }
}
