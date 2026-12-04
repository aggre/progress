import Foundation
import Capacitor
#if canImport(WidgetKit)
import WidgetKit
#endif

@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetBridgePlugin"
    public let jsName = "WidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "syncSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getLaunchRoute", returnType: CAPPluginReturnPromise),
    ]

    public static let routeNotificationName = Notification.Name("LittleNativeRouteNotification")

    public static func dispatchRoute(_ route: String) {
        let normalized = route.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !normalized.isEmpty else { return }
        SharedWidgetStore.savePendingRoute(normalized)
        NotificationCenter.default.post(
            name: routeNotificationName,
            object: nil,
            userInfo: ["route": normalized]
        )
    }

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleNativeRoute(_:)),
            name: Self.routeNotificationName,
            object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    @objc private func handleNativeRoute(_ notification: Notification) {
        guard let route = notification.userInfo?["route"] as? String else { return }
        let safeRoute = route.replacingOccurrences(of: "'", with: "")
        let js = "window.dispatchEvent(new CustomEvent('little-native-route', { detail: { route: '\(safeRoute)' } }));"
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func reloadWidgets() {
        #if canImport(WidgetKit)
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        #endif
    }

    @objc public func syncSession(_ call: CAPPluginCall) {
        guard let token = call.getString("token"),
              let apiBaseUrl = call.getString("apiBaseUrl"),
              !token.isEmpty,
              !apiBaseUrl.isEmpty else {
            call.reject("token and apiBaseUrl are required.")
            return
        }
        SharedWidgetStore.saveSession(token: token, apiBaseUrl: apiBaseUrl)
        reloadWidgets()
        call.resolve()
    }

    @objc public func clearSession(_ call: CAPPluginCall) {
        SharedWidgetStore.clearSession()
        reloadWidgets()
        call.resolve()
    }

    @objc public func saveSnapshot(_ call: CAPPluginCall) {
        guard let snapshotJson = call.getString("snapshotJson"), !snapshotJson.isEmpty else {
            call.reject("snapshotJson is required.")
            return
        }
        SharedWidgetStore.saveSnapshotJson(snapshotJson)
        reloadWidgets()
        call.resolve()
    }

    @objc public func getLaunchRoute(_ call: CAPPluginCall) {
        let route = SharedWidgetStore.consumePendingRoute()
        call.resolve(["route": route ?? NSNull()])
    }
}
