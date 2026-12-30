// The web view, and everything the page can ask for. docs/native.md lists the commands and events.
import SafariServices
import UIKit
import WebKit
import os

final class Page: UIViewController {
  static let shared = Page()
  private let log = Logger(subsystem: "app.kinara.trip", category: "page")

  private var web: WKWebView?
  private var ready = false  // the page has said so
  private var waiting: [(String, [String: Any])] = []  // events that must not get lost
  private var dead = false
  private var deaths: [Date] = []

  private let select = UISelectionFeedbackGenerator()
  private let tap = UIImpactFeedbackGenerator(style: .light)
  private let notice = UINotificationFeedbackGenerator()

  override func viewDidLoad() {
    let setup = WKWebViewConfiguration()
    setup.setURLSchemeHandler(WebFiles(), forURLScheme: "kinara")
    setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "kinara")
    setup.allowsInlineMediaPlayback = true
    setup.mediaTypesRequiringUserActionForPlayback = []

    let web = WKWebView(frame: view.bounds, configuration: setup)
    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    web.navigationDelegate = self
    web.uiDelegate = self
    web.isInspectable = true
    web.allowsLinkPreview = false
    web.scrollView.contentInsetAdjustmentBehavior = .never  // the page uses env(safe-area-inset-…)
    web.scrollView.bounces = false
    // Until the page draws, its colour shows instead of white.
    view.backgroundColor = UIColor(named: "Launch")
    web.isOpaque = false
    web.backgroundColor = .clear
    web.underPageBackgroundColor = UIColor(named: "Launch")
    view.addSubview(web)
    self.web = web
    size()
    registerForTraitChanges([UITraitPreferredContentSizeCategory.self]) { (page: Page, _) in
      page.size()
    }
    try? FileManager.default.removeItem(at: Self.shareFolder)
    load()
  }

  /// The page follows the phone's text size, at most 1.2 times: it then has 327 points, and it needs 320. It is done with the
  /// page's own viewport. WKWebView.pageZoom makes this page larger too, but not narrower: its right side is off the screen.
  private func size() {
    let zoom =
      switch traitCollection.preferredContentSizeCategory {
      case .extraLarge: "1.05"
      case .extraExtraLarge: "1.1"
      case .extraExtraExtraLarge: "1.15"
      case let step where step.isAccessibilityCategory: "1.2"
      default: "1"
      }
    let view = "initial-scale=\(zoom), maximum-scale=\(zoom), viewport-fit=cover"
    let js = "document.querySelector('meta[name=viewport]')?.setAttribute('content', '\(view)')"
    guard let web else { return }
    let scripts = web.configuration.userContentController
    scripts.removeAllUserScripts()
    scripts.addUserScript(
      WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    web.evaluateJavaScript("void \(js)")
  }

  func load() {
    ready = false
    dead = false
    Updates.shared.loading()
    web?.load(URLRequest(url: URL(string: "kinara://app/")!))
  }

  // MARK: Leaving and coming back

  func left() { Updates.shared.left() }

  func back() {
    if dead { load() } else if ready { send("resume", [:]) }
    flush()
  }

  // MARK: Shell to page

  /// Events that must arrive (`keep`) wait until the page is ready and in front. The others are only worth something now.
  func tell(_ type: String, _ payload: [String: Any], keep: Bool = false) {
    if keep {
      waiting.append((type, payload))
      flush()
    } else if Life.inFront {
      send(type, payload)
    }
  }

  private func flush() {
    guard ready, Life.inFront else { return }
    let all = waiting
    waiting = []
    for (type, payload) in all { send(type, payload) }
  }

  private func send(_ type: String, _ payload: [String: Any]) {
    guard let web, let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
    web.evaluateJavaScript(
      "void window.kinaraNative?.('\(type)', \(String(decoding: data, as: UTF8.self)))")
  }

  // MARK: Page to shell

  private struct Trouble: Error { let text: String }

  private struct Ask {
    let body: [String: Any]
    func text(_ key: String) throws -> String {
      guard let value = body[key] as? String else { throw Trouble(text: "\(key) is missing") }
      return value
    }
    func number(_ key: String) throws -> Double {
      guard let value = maybe(key) else { throw Trouble(text: "\(key) is missing") }
      return value
    }
    func maybe(_ key: String) -> Double? { (body[key] as? NSNumber)?.doubleValue }
    func flag(_ key: String) -> Bool { (body[key] as? NSNumber)?.boolValue ?? false }
    func name(_ key: String) throws -> String {
      guard let name = Disk.safe(try text(key)) else {
        throw Trouble(text: "\(key) cannot be a file name")
      }
      return name
    }
  }

  private func run(_ cmd: String, _ ask: Ask) async throws -> Any {
    let place = Place.shared
    let alarms = Alarms.shared
    let updates = Updates.shared
    switch cmd {
    case "hello":
      let info = Bundle.main.infoDictionary ?? [:]
      return [
        "app": info["CFBundleShortVersionString"] ?? "", "build": info["CFBundleVersion"] ?? "",
        "ios": UIDevice.current.systemVersion, "web": updates.version,
        "from": updates.folder == nil ? "bundle" : "update",
      ]
    case "ready":
      ready = true
      updates.ready()
      defer { flush() }
      return [String: Any]()

    case "loc": return ["state": place.follow(ask.flag("on"), precise: ask.flag("precise"))]
    case "heading":
      place.compass(ask.flag("on"))
      return [String: Any]()

    case "track.start":
      return ["ok": await place.startTrack(try ask.name("id"), ask.body["kind"] as? String ?? "")]
    case "track.pause": return ["ok": place.pauseTrack(try ask.text("id"))]
    case "track.resume": return ["ok": place.resumeTrack(try ask.text("id"))]
    case "track.stop": return ["ok": place.stopTrack(try ask.text("id"))]
    case "track.points":
      let found = await TrackFile.points(try ask.name("id"), from: Int(ask.maybe("from") ?? 0))
      return ["points": found.points.map { $0.map { orNull($0) } }, "total": found.total]
    case "track.active":
      guard let track = place.track else { return NSNull() }
      return ["id": track.id, "kind": track.kind, "started": track.started, "paused": track.paused]

    case "alarm.set":
      let station = Station(
        id: try ask.text("id"), lat: try ask.number("lat"), lon: try ask.number("lon"),
        meters: try ask.number("meters"),
        title: try ask.text("title"), body: ask.body["body"] as? String ?? "", eta: ask.maybe("eta"),
        starts: ask.maybe("starts")
      )
      guard abs(station.lat) <= 90, abs(station.lon) <= 180, station.meters > 0 else {
        throw Trouble(text: "lat, lon or meters is out of range")
      }
      let set = await alarms.set(station)
      return ["ok": set.ok, "sound": set.sound]
    case "alarm.clear":
      await alarms.clear(try ask.text("id"))
      return ["ok": true]
    case "alarm.list":
      return [
        "alarms": alarms.waiting.map {
          [
            "id": $0.id, "lat": $0.lat, "lon": $0.lon, "meters": $0.meters, "title": $0.title,
            "body": $0.body,
            "eta": orNull($0.eta), "backup": orNull($0.backup),
          ] as [String: Any]
        }
      ]
    case "live.ride":
      // Everything but the command itself is the ride (Ride.Plan).
      let data = try JSONSerialization.data(withJSONObject: ask.body)
      let plan = try JSONDecoder().decode(Ride.Plan.self, from: data)
      guard plan.good else { throw Trouble(text: "the stops are not in order") }
      return ["ok": Live.shared.ride(plan)]
    case "live.end":
      Live.shared.end()
      return ["ok": true]
    case "remind.set":
      return [
        "ok": await alarms.remind(
          try ask.text("id"), try ask.text("title"), ask.body["body"] as? String ?? "",
          at: try ask.number("at"))
      ]
    case "remind.clear":
      alarms.forget(try ask.text("id"))
      return ["ok": true]

    case "share":
      // Without a name it is a message, not a file.
      if let words = ask.body["text"] as? String, (ask.body["name"] as? String ?? "").isEmpty {
        return ["ok": share(words)]
      }
      let text = (ask.body["text"] as? String).map { Data($0.utf8) }
      let bytes = (ask.body["base64"] as? String).flatMap {
        Data(base64Encoded: $0, options: .ignoreUnknownCharacters)
      }
      guard let data = text ?? bytes else { throw Trouble(text: "text or base64 is missing") }
      return ["ok": try share(ask.name("name"), data)]
    case "open": return ["ok": await open(try ask.text("url"))]
    case "can":
      guard let url = URL(string: try ask.text("url")) else { return ["ok": false] }
      return ["ok": Self.isWeb(url) || UIApplication.shared.canOpenURL(url)]

    case "haptic":
      switch try ask.text("kind") {
      case "select": select.selectionChanged()
      case "tap": tap.impactOccurred()
      case "success": notice.notificationOccurred(.success)
      case "warning": notice.notificationOccurred(.warning)
      default: throw Trouble(text: "unknown kind")
      }
      return [String: Any]()
    case "awake":
      UIApplication.shared.isIdleTimerDisabled = ask.flag("on")
      return [String: Any]()

    case "keep":
      let file = Disk.keep.appending(path: try ask.name("key") + ".json")
      let json = Data(try ask.text("json").utf8)
      return ["ok": (try? json.write(to: file, options: .atomic)) != nil]
    case "kept":
      let file = Disk.keep.appending(path: try ask.name("key") + ".json")
      return ["json": orNull(try? String(contentsOf: file, encoding: .utf8))]

    case "battery":
      UIDevice.current.isBatteryMonitoringEnabled = true
      let level = UIDevice.current.batteryLevel
      return [
        "level": orNull(level >= 0 ? level : nil),
        "charging": [.charging, .full].contains(UIDevice.current.batteryState),
      ]

    case "update.check": return await updates.check()
    case "update.get": return ["ok": await updates.get()]
    case "update.apply":
      guard updates.apply() else { return ["ok": false] }
      Task { load() }  // after the answer
      return ["ok": true]

    default: throw Trouble(text: "unknown command: \(cmd)")
    }
  }

  // MARK: Sheets

  private static let shareFolder = FileManager.default.temporaryDirectory.appending(path: "share")

  private var top: UIViewController {
    var top: UIViewController = self
    while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
    return top
  }

  private func share(_ name: String, _ data: Data) throws -> Bool {
    let folder = Self.shareFolder.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appending(path: name)
    try data.write(to: file)
    return share(file)
  }
  private func share(_ thing: Any) -> Bool {
    top.present(
      UIActivityViewController(activityItems: [thing], applicationActivities: nil), animated: true)
    return true
  }

  private static func isWeb(_ url: URL) -> Bool {
    ["http", "https"].contains(url.scheme?.lowercased())
  }

  /// Web pages open in a sheet over Safar, everything else (calls, messages, maps) in its own app.
  private func open(_ text: String) async -> Bool {
    guard let url = URL(string: text), let scheme = url.scheme?.lowercased() else { return false }
    if Self.isWeb(url) {
      top.present(SFSafariViewController(url: url), animated: true)
      return true
    }
    if ["kinara", "file", "data", "blob", "about", "javascript"].contains(scheme) { return false }
    return await UIApplication.shared.open(url)
  }
}

extension Page: WKScriptMessageHandlerWithReply {
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
      let cmd = body["cmd"] as? String
    else {
      return replyHandler(nil, "cmd is missing")
    }
    Task {
      do {
        replyHandler(try await run(cmd, Ask(body: body)), nil)
      } catch let trouble as Trouble {
        replyHandler(nil, "\(cmd): \(trouble.text)")
      } catch {
        replyHandler(nil, "\(cmd): \(error.localizedDescription)")
      }
    }
  }
}

extension Page: WKNavigationDelegate, WKUIDelegate {
  /// A new page, also when it reloaded itself: it has no wishes yet.
  func webView(_ web: WKWebView, didCommit navigation: WKNavigation!) {
    ready = false
    Place.shared.forget()
    UIApplication.shared.isIdleTimerDisabled = false
  }

  /// iOS ends the page's process when memory is short, mostly in the background.
  func webViewWebContentProcessDidTerminate(_ web: WKWebView) {
    log.error("the page's process died")
    ready = false
    dead = true
    guard Life.inFront else { return }  // `back` loads it again
    deaths = deaths.filter { $0.timeIntervalSinceNow > -20 } + [.now]
    let wait = deaths.count > 3 ? 5 : 0  // do not spin if it dies at once every time
    Task {
      try? await Task.sleep(for: .seconds(wait))
      if dead { load() }
    }
  }

  func webView(
    _ web: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = action.request.url, action.targetFrame?.isMainFrame ?? true,
      url.scheme != "kinara"
    else {
      return decisionHandler(.allow)
    }
    decisionHandler(.cancel)
    Task { await open(url.absoluteString) }
  }

  /// `target="_blank"` and `window.open`.
  func webView(
    _ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url { Task { await open(url.absoluteString) } }
    return nil
  }

  // Without these two, alert() shows nothing and confirm() always says no.
  func webView(
    _ web: WKWebView, runJavaScriptAlertPanelWithMessage text: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor @Sendable () -> Void
  ) {
    let box = UIAlertController(title: nil, message: text, preferredStyle: .alert)
    box.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
    top.present(box, animated: true)
  }

  func webView(
    _ web: WKWebView, runJavaScriptConfirmPanelWithMessage text: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor @Sendable (Bool) -> Void
  ) {
    let box = UIAlertController(title: nil, message: text, preferredStyle: .alert)
    box.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
    box.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
    top.present(box, animated: true)
  }
}
