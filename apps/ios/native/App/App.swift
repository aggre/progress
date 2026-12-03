import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    if handleWidgetDeepLink(url) {
                        return
                    }
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }

    @discardableResult
    private func handleWidgetDeepLink(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "littlebylittle" else { return false }
        let route = (url.host ?? url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))).lowercased()
        guard !route.isEmpty else { return false }
        WidgetBridgePlugin.dispatchRoute(route)
        return true
    }
}
