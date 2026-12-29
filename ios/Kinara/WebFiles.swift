// Serves the web app at kinara://app/ from files on the phone, including parts of files (Range) for the big maps.
import WebKit

final class WebFiles: NSObject, WKURLSchemeHandler {
  private static let types = [
    "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
    "mjs": "text/javascript; charset=utf-8",
    "css": "text/css; charset=utf-8", "json": "application/json", "geojson": "application/geo+json",
    "webmanifest": "application/manifest+json", "map": "application/json",
    "txt": "text/plain; charset=utf-8",
    "md": "text/plain; charset=utf-8", "svg": "image/svg+xml", "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg", "webp": "image/webp", "avif": "image/avif", "gif": "image/gif",
    "ico": "image/x-icon",
    "woff2": "font/woff2", "woff": "font/woff", "ttf": "font/ttf", "otf": "font/otf",
    "wasm": "application/wasm",
    "pbf": "application/x-protobuf", "mp3": "audio/mpeg", "m4a": "audio/mp4", "wav": "audio/wav",
    "mp4": "video/mp4",
    "pdf": "application/pdf",
  ]

  private var running: [ObjectIdentifier: Task<Void, Never>] = [:]

  func webView(_ web: WKWebView, start request: any WKURLSchemeTask) {
    let key = ObjectIdentifier(request)
    running[key] = Task {
      await serve(request)
      running[key] = nil
    }
  }

  // Answering a stopped request crashes the app. Both this and every answer run on the main thread, so checking
  // `isCancelled` right before an answer is enough.
  func webView(_ web: WKWebView, stop request: any WKURLSchemeTask) {
    running.removeValue(forKey: ObjectIdentifier(request))?.cancel()
  }

  private func serve(_ request: any WKURLSchemeTask) async {
    guard let url = request.request.url else { return }
    guard let (file, size) = Self.find(url) else {
      return answer(request, url, 404, ["Content-Length": "0"])
    }
    var head = [
      "Content-Type": Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream",
      "Accept-Ranges": "bytes",
    ]
    var part = 0..<size
    var status = 200
    if let asked = request.request.value(forHTTPHeaderField: "Range") {
      switch Self.range(asked, size) {
      case .part(let range):
        part = range
        status = 206
        head["Content-Range"] = "bytes \(part.lowerBound)-\(part.upperBound - 1)/\(size)"
      case .outside:
        return answer(
          request, url, 416, ["Content-Range": "bytes */\(size)", "Content-Length": "0"])
      case .none: break
      }
    }
    head["Content-Length"] = "\(part.count)"
    guard request.request.httpMethod != "HEAD", !part.isEmpty else {
      return answer(request, url, status, head)
    }

    guard let reader = try? Reader(file) else {
      return answer(request, url, 404, ["Content-Length": "0"])
    }
    var at = part.lowerBound
    while at < part.upperBound {
      let data = await reader.read(at, min(1 << 20, part.upperBound - at))
      if Task.isCancelled { return }
      guard let data, !data.isEmpty else {
        return request.didFailWithError(URLError(.cannotOpenFile))
      }
      if at == part.lowerBound { request.didReceive(Self.response(url, status, head)) }
      request.didReceive(data)
      at += data.count
    }
    request.didFinish()
  }

  private func answer(
    _ request: any WKURLSchemeTask, _ url: URL, _ status: Int, _ head: [String: String]
  ) {
    guard !Task.isCancelled else { return }
    request.didReceive(Self.response(url, status, head))
    request.didFinish()
  }

  private static func response(_ url: URL, _ status: Int, _ head: [String: String])
    -> HTTPURLResponse
  {
    // no-store: after an update nothing old may come out of WebKit's memory.
    let all = head.merging(["Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"]) {
      mine, _ in mine
    }
    return HTTPURLResponse(
      url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: all)!
  }

  /// The file for an address: from the update in use if it has one, else from the app itself.
  private static func find(_ url: URL) -> (URL, Int)? {
    var path = url.path(percentEncoded: false)
    if path.isEmpty || path.hasSuffix("/") { path += "index.html" }
    let parts = path.split(separator: "/")
    guard !parts.contains("..") else { return nil }
    for folder in [Updates.shared.folder, Updates.bundle].compactMap(\.self) {
      let file = folder.appending(path: parts.joined(separator: "/"))
      let facts = try? file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
      if let facts, facts.isRegularFile == true, let size = facts.fileSize { return (file, size) }
    }
    return nil
  }

  private enum Asked {
    case none, outside
    case part(Range<Int>)
  }

  /// `bytes=a-b`, `bytes=a-` or `bytes=-n`. Anything else (several parts, nonsense) gets the whole file, as HTTP allows.
  private static func range(_ text: String, _ size: Int) -> Asked {
    guard let found = text.wholeMatch(of: /bytes=\s*(\d*)-(\d*)\s*/) else { return .none }
    let from = Int(found.1)
    let to = Int(found.2)
    switch (from, to) {
    case (let from?, let to) where to == nil || to! >= from:
      return from < size ? .part(from..<min(to ?? size, size - 1) + 1) : .outside
    case (nil, let last?):
      return last > 0 && size > 0 ? .part(max(0, size - last)..<size) : .outside
    default: return .none
    }
  }
}

/// Reads pieces of one file away from the main thread, by seeking, so a 130 MB map never sits in memory.
private actor Reader {
  private let file: FileHandle

  init(_ url: URL) throws { file = try FileHandle(forReadingFrom: url) }
  deinit { try? file.close() }

  func read(_ from: Int, _ count: Int) -> Data? {
    do {
      try file.seek(toOffset: UInt64(from))
      return try file.read(upToCount: count)
    } catch { return nil }
  }
}
