import Foundation
import Security

public enum LittleAppConfig {
    public static let defaultAppGroupId = "group.dev.aggre.littlebylittle"
    public static let keychainService = "dev.aggre.littlebylittle.session"
    public static let tokenAccount = "sessionToken"
    public static let apiBaseUrlAccount = "apiBaseUrl"
    public static let snapshotFileName = "widget-summary.json"
    public static let pendingRouteKey = "little.pendingRoute"

    public static var appGroupId: String {
        if let value = Bundle.main.object(forInfoDictionaryKey: "LittleAppGroupId") as? String,
           !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return value
        }
        return defaultAppGroupId
    }

    public static var keychainAccessGroup: String? {
        if let value = Bundle.main.object(forInfoDictionaryKey: "LittleKeychainAccessGroup") as? String,
           !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
           !value.contains("$(") {
            return value
        }
        return nil
    }
}

public struct StoredNativeSession: Sendable {
    public let token: String
    public let apiBaseUrl: String

    public init(token: String, apiBaseUrl: String) {
        self.token = token
        self.apiBaseUrl = apiBaseUrl
    }
}

public enum SharedWidgetStore {
    private static func sharedDefaults() -> UserDefaults {
        UserDefaults(suiteName: LittleAppConfig.appGroupId) ?? .standard
    }

    private static func snapshotFileURL() -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: LittleAppConfig.appGroupId)?
            .appendingPathComponent(LittleAppConfig.snapshotFileName, isDirectory: false)
    }

    private static func baseKeychainQuery(account: String) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: LittleAppConfig.keychainService,
            kSecAttrAccount as String: account,
        ]
        if let group = LittleAppConfig.keychainAccessGroup {
            query[kSecAttrAccessGroup as String] = group
        }
        return query
    }

    private static func writeKeychainString(_ value: String, account: String) {
        guard let data = value.data(using: .utf8) else { return }
        let query = baseKeychainQuery(account: account)
        SecItemDelete(query as CFDictionary)

        var insertQuery = query
        insertQuery[kSecValueData as String] = data
        insertQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(insertQuery as CFDictionary, nil)
    }

    private static func readKeychainString(account: String) -> String? {
        var query = baseKeychainQuery(account: account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func deleteKeychainString(account: String) {
        let query = baseKeychainQuery(account: account)
        SecItemDelete(query as CFDictionary)
    }

    public static func saveSession(token: String, apiBaseUrl: String) {
        let trimmedToken = token.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedUrl = apiBaseUrl.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard !trimmedToken.isEmpty, !trimmedUrl.isEmpty else { return }
        writeKeychainString(trimmedToken, account: LittleAppConfig.tokenAccount)
        writeKeychainString(trimmedUrl, account: LittleAppConfig.apiBaseUrlAccount)
    }

    public static func loadSession() -> StoredNativeSession? {
        guard let token = readKeychainString(account: LittleAppConfig.tokenAccount),
              let apiBaseUrl = readKeychainString(account: LittleAppConfig.apiBaseUrlAccount),
              !token.isEmpty,
              !apiBaseUrl.isEmpty else {
            return nil
        }
        return StoredNativeSession(token: token, apiBaseUrl: apiBaseUrl)
    }

    public static func clearSession() {
        deleteKeychainString(account: LittleAppConfig.tokenAccount)
        deleteKeychainString(account: LittleAppConfig.apiBaseUrlAccount)
        if let fileURL = snapshotFileURL() {
            try? FileManager.default.removeItem(at: fileURL)
        }
        sharedDefaults().removeObject(forKey: LittleAppConfig.snapshotFileName)
    }

    public static func saveSnapshotData(_ data: Data) {
        if let fileURL = snapshotFileURL() {
            try? data.write(to: fileURL, options: .atomic)
        } else {
            sharedDefaults().set(data, forKey: LittleAppConfig.snapshotFileName)
        }
    }

    public static func saveSnapshotJson(_ json: String) {
        guard let data = json.data(using: .utf8) else { return }
        saveSnapshotData(data)
    }

    public static func loadSnapshotData() -> Data? {
        if let fileURL = snapshotFileURL(), let data = try? Data(contentsOf: fileURL) {
            return data
        }
        return sharedDefaults().data(forKey: LittleAppConfig.snapshotFileName)
    }

    public static func savePendingRoute(_ route: String) {
        let normalized = route.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !normalized.isEmpty else { return }
        sharedDefaults().set(normalized, forKey: LittleAppConfig.pendingRouteKey)
    }

    public static func consumePendingRoute() -> String? {
        let defaults = sharedDefaults()
        guard let route = defaults.string(forKey: LittleAppConfig.pendingRouteKey) else { return nil }
        defaults.removeObject(forKey: LittleAppConfig.pendingRouteKey)
        return route
    }
}
