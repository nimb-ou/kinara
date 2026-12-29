// Where things live on the phone. Small JSON files are written in one piece, so a crash never leaves half a file.
import Foundation

nonisolated enum Disk {
  static let support = folder(.applicationSupportDirectory, "")
  static let keep = folder(.applicationSupportDirectory, "keep")
  static let tracks = folder(.documentDirectory, "tracks")  // in Documents, so the Files app shows it

  private static func folder(_ base: FileManager.SearchPathDirectory, _ name: String) -> URL {
    let root = FileManager.default.urls(for: base, in: .userDomainMask)[0]
    let url = name.isEmpty ? root : root.appending(path: name)
    try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    return url
  }

  /// A name from the page, if it can be a file name.
  static func safe(_ name: String) -> String? {
    let bad = name.isEmpty || name.utf8.count > 200 || name.hasPrefix(".")
    return bad || name.contains("/") || name.contains("\0") ? nil : name
  }

  static func read<T: Decodable>(_ type: T.Type, _ name: String) -> T? {
    guard let data = try? Data(contentsOf: support.appending(path: name)) else { return nil }
    return try? JSONDecoder().decode(type, from: data)
  }

  static func write(_ value: some Encodable, _ name: String) {
    try? JSONEncoder().encode(value).write(to: support.appending(path: name), options: .atomic)
  }

  static func remove(_ name: String) {
    try? FileManager.default.removeItem(at: support.appending(path: name))
  }
}

nonisolated extension Date {
  /// Milliseconds since 1970, the way the page counts time.
  var ms: Double { (timeIntervalSince1970 * 1000).rounded() }
  init(ms: Double) { self.init(timeIntervalSince1970: ms / 1000) }
}

/// JavaScript's null for something missing.
nonisolated func orNull(_ value: Any?) -> Any { value ?? NSNull() }

/// One track is one file: a line per fix, `[ms, lat, lon, accuracy, altitude or null, speed or null]`.
nonisolated enum TrackFile {
  // One thing at a time, and never on the main thread.
  private static let queue = DispatchQueue(label: "app.kinara.tracks")

  private static func url(_ id: String) -> URL { Disk.tracks.appending(path: id + ".jsonl") }

  static func create(_ id: String) -> Bool {
    let path = url(id).path(percentEncoded: false)
    return FileManager.default.fileExists(atPath: path)
      || FileManager.default.createFile(atPath: path, contents: nil)
  }

  /// Opens, adds, saves and closes each time: nothing is lost if the app or the battery dies a second later.
  static func append(_ lines: String, to id: String) {
    queue.async {
      guard create(id), let file = try? FileHandle(forUpdating: url(id)) else { return }
      defer { try? file.close() }
      var text = lines
      if let end = try? file.seekToEnd(), end > 0 {
        // A crash can leave half a line. Start a new one after it, so that only the broken one is lost.
        try? file.seek(toOffset: end - 1)
        if (try? file.read(upToCount: 1)) != Data("\n".utf8) { text = "\n" + text }
      }
      try? file.write(contentsOf: Data(text.utf8))
      try? file.synchronize()
    }
  }

  static func points(_ id: String, from: Int) async -> (points: [[Double?]], total: Int) {
    await withCheckedContinuation { done in
      queue.async {
        let data = (try? Data(contentsOf: url(id))) ?? Data()
        let whole = data.split(separator: UInt8(ascii: "\n")).filter {
          $0.first == UInt8(ascii: "[") && $0.last == UInt8(ascii: "]")
        }
        let json =
          Data("[".utf8) + Data(whole.dropFirst(max(0, from)).joined(separator: Data(",".utf8)))
          + Data("]".utf8)
        done.resume(
          returning: ((try? JSONDecoder().decode([[Double?]].self, from: json)) ?? [], whole.count))
      }
    }
  }
}
