// New versions of the web app over the air. An update is one folder with only the files that differ from the app's own
// copy. It counts only once every file is there and correct. If the page does not start with it, it is thrown away and the
// last version that did start comes back.
import CryptoKit
import Network
import UIKit
import os

final class Updates {
  static let shared = Updates()
  static let bundle = Bundle.main.url(forResource: "web", withExtension: nil)!
  /// `-base http://127.0.0.1:8000/` as a launch argument points it at a test server.
  private static let base =
    UserDefaults.standard.string(forKey: "base").flatMap(URL.init(string:)) ?? URL(
      string: "https://nimb-ou.github.io/kinara/")!
  private static let root = Disk.support.appending(path: "updates")
  private static let saved = "updates.json"
  private let log = Logger(subsystem: "app.kinara.trip", category: "update")

  nonisolated struct List: Codable, Sendable {
    nonisolated struct File: Codable, Sendable {
      let h: String
      let n: Int
    }
    var version = "?"
    var files: [String: File] = [:]
  }

  private struct State: Codable {
    var bundle = ""  // which copy inside the app the update belongs to
    var current: String?  // in use
    var next: String?  // complete, waiting for the next start
    var good: String?  // the last one that became ready; stays on the phone until its successor has too
    var trying = false  // a start with `current` has not become ready yet
    var strikes: [String: Int] = [:]  // failed starts of a version; from 2 on it is left alone
  }

  private var state = State() { didSet { Disk.write(state, Self.saved) } }
  private let own = Updates.list(in: Updates.bundle) ?? List()
  private var used = List()
  private(set) var folder: URL?  // of the update in use, or nil for the app's own copy
  private var getting: Task<Void, Never>?
  private var watch: Task<Void, Never>?
  private var secondsSeen = 0
  private var time = UIBackgroundTaskIdentifier.invalid

  var version: String { used.version }

  // MARK: Start and start-up watch

  func start() {
    state = Disk.read(State.self, Self.saved) ?? State()
    let mine = Self.hex(
      SHA256.hash(
        data: (try? Data(contentsOf: Self.bundle.appending(path: "files.json"))) ?? Data()))
    if state.bundle != mine {
      // First start, or a newer copy came with the app from the Mac: updates made for the old copy do not fit.
      try? FileManager.default.removeItem(at: Self.root)
      state = State(bundle: mine)
    }
    if state.trying { drop(strikes: 1) }
    promote()
    use()
    Task {
      try? await Task.sleep(for: .seconds(3))  // the page goes first
      await automatic()
    }
  }

  /// Puts a finished update in the place of the current one.
  private func promote() {
    guard let next = state.next else { return }
    if let old = state.current, old != next, old != state.good { remove(old) }
    state.current = next
    state.next = nil
  }

  /// Switches to the finished update. The page has to load again after this.
  func apply() -> Bool {
    guard state.next != nil else { return false }
    promote()
    use()
    return true
  }

  private func use() {
    if let current = state.current, let list = Self.list(in: Self.place(current)) {
      (folder, used) = (Self.place(current), list)
    } else {
      (folder, used) = (nil, own)
    }
  }

  /// The page is about to load. With an update, it has 15 seconds in front to say it is ready.
  func loading() {
    watch?.cancel()
    secondsSeen = 0
    guard folder != nil else { return }
    state.trying = true
    watch = Task {
      while secondsSeen < 15 {
        try? await Task.sleep(for: .seconds(1))
        if Task.isCancelled { return }
        guard Life.inFront else { continue }
        secondsSeen += 1
        if !state.trying { state.trying = true }  // they came back
      }
      drop(strikes: 2)
      Page.shared.load()
    }
  }

  func ready() {
    watch?.cancel()
    guard folder != nil, let current = state.current else { return }
    if let old = state.good, old != current { remove(old) }
    state.good = current
    state.trying = false
    state.strikes[current] = nil
  }

  /// Someone who leaves within a few seconds did not give the update a chance, so it is not its fault.
  func left() {
    if state.trying, secondsSeen < 5 { state.trying = false }
  }

  private func drop(strikes: Int) {
    guard let bad = state.current else {
      state.trying = false
      return
    }
    log.error("dropping update \(bad, privacy: .public): the page never became ready")
    remove(bad)
    state.strikes[bad, default: 0] += strikes
    if state.good == bad { state.good = nil }
    state.current = state.good  // or nil: the app's own copy
    state.trying = false
    use()
    log.notice("back to \(self.version, privacy: .public)")
    Page.shared.tell(
      "update", ["state": "failed", "done": 0, "total": 0, "version": bad], keep: true)
  }

  // MARK: Looking for a new version

  struct Found {
    let list: List
    let new: Bool
    let need: [String]  // files to download
    let bytes: Int
  }

  /// Nil when the server cannot be reached or has no proper list.
  private func look() async -> Found? {
    var request = URLRequest(url: Self.base.appending(path: "files.json"), timeoutInterval: 15)
    request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
    guard let (data, answer) = try? await URLSession.shared.data(for: request),
      (answer as? HTTPURLResponse)?.statusCode == 200,
      let list = try? JSONDecoder().decode(List.self, from: data)
    else { return nil }
    let new = isNewer(list.version) && state.strikes[list.version, default: 0] < 2
    let need =
      !new || list.version == state.next
      ? [] : list.files.keys.filter { source(of: $0, list) == nil }.sorted()
    return Found(list: list, new: new, need: need, bytes: need.reduce(0) { $0 + list.files[$1]!.n })
  }

  /// Versions made of digits (dates, numbers) must go up, so that an old copy on the server never replaces a newer app.
  private func isNewer(_ version: String) -> Bool {
    let digits = /[0-9][0-9.:TZ_+-]*/
    if version.wholeMatch(of: digits) != nil, used.version.wholeMatch(of: digits) != nil {
      return version.compare(used.version, options: .numeric) == .orderedDescending
    }
    return version != used.version
  }

  private enum Source { case app, update }

  /// Where a file of a new version is on this phone already, judged by its hash.
  private func source(of path: String, _ list: List) -> Source? {
    let hash = list.files[path]?.h
    if own.files[path]?.h == hash { return .app }
    return folder != nil && used.files[path]?.h == hash ? .update : nil
  }

  func check() async -> [String: Any] {
    guard let found = await look() else {
      return ["current": version, "latest": NSNull(), "bytes": 0, "state": "offline"]
    }
    return [
      "current": version, "latest": found.list.version, "bytes": found.bytes,
      "state": found.new ? "available" : "none",
    ]
  }

  // MARK: Getting it

  func get() async -> Bool {
    if getting != nil { return true }
    guard let found = await look(), found.new else { return false }
    download(found, cheap: false)
    return true
  }

  private func automatic() async {
    guard getting == nil, let found = await look(), found.new, found.list.version != state.next
    else { return }
    // Above 15 MB only on Wi-Fi.
    let big = found.bytes > 15_000_000
    if big {
      for await path in NWPathMonitor() {
        if path.isExpensive || path.isConstrained { return }
        break
      }
    }
    download(found, cheap: big)
  }

  private func download(_ found: Found, cheap: Bool) {
    guard getting == nil else { return }
    let version = found.list.version
    // A little time to finish if Kinara is left meanwhile. What is there already is kept for the next try.
    time = UIApplication.shared.beginBackgroundTask { self.endTime() }
    getting = Task {
      do {
        if version != state.next { try await fetch(found, cheap: cheap) }
        if let old = state.next, old != version { remove(old) }
        state.next = version
        log.notice("update \(version, privacy: .public) is ready")
        tell("ready", found, found.bytes)
      } catch {
        log.error("update \(version, privacy: .public) failed: \(error, privacy: .public)")
        tell("failed", found, 0)
      }
      getting = nil
      endTime()
    }
  }

  private func endTime() {
    UIApplication.shared.endBackgroundTask(time)
    time = .invalid
  }

  private func tell(_ what: String, _ found: Found, _ done: Int) {
    let facts: [String: Any] = [
      "state": what, "done": done, "total": found.bytes, "version": found.list.version,
    ]
    Page.shared.tell("update", facts, keep: what != "downloading")
  }

  private func fetch(_ found: Found, cheap: Bool) async throws {
    let files = FileManager.default
    let part = Self.place(found.list.version + ".part")
    let using =
      [state.current, state.next, state.good].compactMap {
        $0.map { Self.place($0).lastPathComponent }
      } + [part.lastPathComponent]
    for old in (try? files.contentsOfDirectory(atPath: Self.root.path(percentEncoded: false))) ?? []
    where !using.contains(old) {
      try? files.removeItem(at: Self.root.appending(path: old))
    }
    try files.createDirectory(at: part, withIntermediateDirectories: true)
    var root = Self.root
    var facts = URLResourceValues()
    facts.isExcludedFromBackup = true
    try? root.setResourceValues(facts)

    tell("downloading", found, 0)
    var done = 0
    for (path, file) in found.list.files {
      guard !path.split(separator: "/").contains("..") else { throw URLError(.badURL) }
      let to = part.appending(path: path)
      let from = source(of: path, found.list)
      if from == .app { continue }
      if await Self.hash(file: to) != file.h {
        try? files.removeItem(at: to)
        try files.createDirectory(
          at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
        if from == .update, let folder {
          try files.copyItem(at: folder.appending(path: path), to: to)
        } else {
          let got = try await one(path, file, cheap) { self.tell("downloading", found, done + $0) }
          defer { try? files.removeItem(at: got) }
          guard await Self.hash(file: got) == file.h else {
            throw URLError(.cannotDecodeContentData)
          }
          try files.moveItem(at: got, to: to)
        }
      }
      if from == nil {
        done += file.n
        tell("downloading", found, done)
      }
    }
    try JSONEncoder().encode(found.list).write(
      to: part.appending(path: "files.json"), options: .atomic)
    let whole = Self.place(found.list.version)
    try? files.removeItem(at: whole)
    try files.moveItem(at: part, to: whole)
  }

  /// Downloads one file and reports the bytes so far, four times a second.
  private func one(
    _ path: String, _ file: List.File, _ cheap: Bool, progress: @escaping (Int) -> Void
  ) async throws -> URL {
    // The hash in the address gets past caches on the way that still hold the old file.
    let url = Self.base.appending(path: path).appending(queryItems: [
      URLQueryItem(name: "h", value: String(file.h.prefix(12)))
    ])
    var request = URLRequest(
      url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 30)
    request.allowsExpensiveNetworkAccess = !cheap
    request.allowsConstrainedNetworkAccess = !cheap
    let hold = Hold()
    let ticking = Task {
      while true {
        try await Task.sleep(for: .milliseconds(250))
        progress(min(hold.bytes, file.n))
      }
    }
    defer { ticking.cancel() }
    let (got, answer) = try await URLSession.shared.download(for: request, delegate: hold)
    guard (answer as? HTTPURLResponse)?.statusCode == 200 else {
      try? FileManager.default.removeItem(at: got)
      throw URLError(.badServerResponse)
    }
    return got
  }

  // MARK: Files

  private static func place(_ version: String) -> URL {
    root.appending(path: version.replacing(/[^A-Za-z0-9._-]/, with: "_"))
  }

  private func remove(_ version: String) {
    try? FileManager.default.removeItem(at: Self.place(version))
  }

  private static func list(in folder: URL) -> List? {
    guard let data = try? Data(contentsOf: folder.appending(path: "files.json")) else { return nil }
    return try? JSONDecoder().decode(List.self, from: data)
  }

  nonisolated private static func hex(_ digest: SHA256.Digest) -> String {
    digest.map { String(format: "%02x", $0) }.joined()
  }

  /// In pieces and off the main thread: map files are big.
  @concurrent nonisolated private static func hash(file: URL) async -> String? {
    guard let reader = try? FileHandle(forReadingFrom: file) else { return nil }
    defer { try? reader.close() }
    var sum = SHA256()
    while true {
      guard let piece = try? autoreleasepool(invoking: { try reader.read(upToCount: 1 << 20) })
      else { break }
      if piece.isEmpty { break }
      sum.update(data: piece)
    }
    return hex(sum.finalize())
  }
}

/// Keeps hold of a download, to ask it how far it is.
nonisolated private final class Hold: NSObject, URLSessionTaskDelegate {
  private let task = OSAllocatedUnfairLock<URLSessionTask?>(initialState: nil)
  var bytes: Int { Int(task.withLock { $0?.countOfBytesReceived } ?? 0) }
  func urlSession(_ session: URLSession, didCreateTask new: URLSessionTask) {
    task.withLock { $0 = new }
  }
}
