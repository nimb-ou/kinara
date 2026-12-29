// Kinara for iPhone: one full-screen web page, plus the few things a web page cannot do by itself (docs/native.md).
import SwiftUI
import UserNotifications

@main struct KinaraApp: App {
  @UIApplicationDelegateAdaptor(Life.self) private var life

  var body: some Scene {
    WindowGroup { Shell().ignoresSafeArea() }
  }
}

private struct Shell: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> Page { Page.shared }
  func updateUIViewController(_ page: Page, context: Context) {}
}

/// Start, leaving, coming back.
final class Life: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  private(set) static var inFront = false

  func application(
    _ app: UIApplication,
    didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    Updates.shared.start()
    // Straight away, also when iOS starts the app in the background: a location session that was running before the app
    // died can only be picked up at once.
    Alarms.shared.start()
    Place.shared.start()
    let center = NotificationCenter.default
    center.addObserver(
      self, selector: #selector(left), name: UIApplication.didEnterBackgroundNotification,
      object: nil)
    center.addObserver(
      self, selector: #selector(back), name: UIApplication.didBecomeActiveNotification, object: nil)
    return true
  }

  @objc private func left() {
    Life.inFront = false
    Page.shared.left()
    Place.shared.tune()
  }

  /// At the start and on coming back. It also runs after a system alert, when Kinara never left the front.
  @objc private func back() {
    guard !Life.inFront else { return }
    Life.inFront = true
    Alarms.shared.opened()
    Place.shared.opened()
    Page.shared.back()
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification
  ) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
}
