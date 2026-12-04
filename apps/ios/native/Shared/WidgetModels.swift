import Foundation
import SwiftUI

public struct WidgetBlockItem: Codable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let emoji: String
    public let color: String
    public let role: String
    public let kind: String
    public let startMin: Int
    public let endMin: Int
    public let durationMin: Int
    public let state: String
    public let isRunning: Bool
    public let isDone: Bool
    public let rewardYen: Int
}

public struct WidgetDaySummary: Codable, Sendable {
    public let wakeTimeMin: Int
    public let bedtimeMin: Int
    public let nowMin: Int
    public let overFull: Bool
    public let bedtimeSlipMin: Int
    public let overrunMin: Int
    public let completedCount: Int
    public let totalCount: Int
    public let currentBlock: WidgetBlockItem?
    public let nextBlock: WidgetBlockItem?
    public let blocks: [WidgetBlockItem]
}

public struct WidgetWalletSummary: Codable, Sendable {
    public let balanceYen: Int
    public let goalName: String
    public let goalEmoji: String
    public let goalTargetYen: Int
    public let remainingYen: Int
    public let percent: Int
    public let reached: Bool
}

public struct WidgetSummaryPayload: Codable, Sendable {
    public let generatedAt: String
    public let dayKey: String
    public let timeZone: String
    public let familyName: String
    public let day: WidgetDaySummary
    public let wallet: WidgetWalletSummary

    public func projected(to date: Date) -> WidgetSummaryPayload {
        let tz = TimeZone(identifier: timeZone) ?? .current
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = tz
        let comps = calendar.dateComponents([.hour, .minute], from: date)
        let projectedNowMin = (comps.hour ?? 0) * 60 + (comps.minute ?? 0)

        let substantive = day.blocks.filter { $0.role != "anchor" && $0.state != "ghost" }
        let current = day.blocks.first(where: { $0.isRunning })
            ?? substantive.first(where: { !$0.isDone && $0.startMin <= projectedNowMin && projectedNowMin < $0.endMin })
        let next = substantive.first(where: { block in
            block.id != current?.id
                && !block.isDone
                && block.startMin >= (current?.startMin ?? projectedNowMin)
                && block.endMin > projectedNowMin
        })

        let updatedDay = WidgetDaySummary(
            wakeTimeMin: day.wakeTimeMin,
            bedtimeMin: day.bedtimeMin,
            nowMin: projectedNowMin,
            overFull: day.overFull,
            bedtimeSlipMin: day.bedtimeSlipMin,
            overrunMin: day.overrunMin,
            completedCount: day.completedCount,
            totalCount: day.totalCount,
            currentBlock: current,
            nextBlock: next,
            blocks: day.blocks
        )
        return WidgetSummaryPayload(
            generatedAt: generatedAt,
            dayKey: dayKey,
            timeZone: timeZone,
            familyName: familyName,
            day: updatedDay,
            wallet: wallet
        )
    }

    public static let placeholder = WidgetSummaryPayload(
        generatedAt: "2026-12-03T08:00:00.000Z",
        dayKey: "2026-12-03",
        timeZone: "Asia/Tokyo",
        familyName: "Little family",
        day: WidgetDaySummary(
            wakeTimeMin: 420,
            bedtimeMin: 1260,
            nowMin: 975,
            overFull: false,
            bedtimeSlipMin: 0,
            overrunMin: 0,
            completedCount: 1,
            totalCount: 4,
            currentBlock: WidgetBlockItem(
                id: "placeholder-homework",
                title: "Homework",
                emoji: "✏️",
                color: "#f8daae",
                role: "protected",
                kind: "activity",
                startMin: 960,
                endMin: 1005,
                durationMin: 45,
                state: "normal",
                isRunning: true,
                isDone: false,
                rewardYen: 30
            ),
            nextBlock: WidgetBlockItem(
                id: "placeholder-play",
                title: "Free play",
                emoji: "🎮",
                color: "#d2e7b9",
                role: "absorbent",
                kind: "activity",
                startMin: 1020,
                endMin: 1080,
                durationMin: 60,
                state: "normal",
                isRunning: false,
                isDone: false,
                rewardYen: 20
            ),
            blocks: [
                WidgetBlockItem(
                    id: "placeholder-school",
                    title: "School",
                    emoji: "🏫",
                    color: "#dfd6ec",
                    role: "anchor",
                    kind: "activity",
                    startMin: 510,
                    endMin: 840,
                    durationMin: 330,
                    state: "normal",
                    isRunning: false,
                    isDone: true,
                    rewardYen: 0
                ),
                WidgetBlockItem(
                    id: "placeholder-homework",
                    title: "Homework",
                    emoji: "✏️",
                    color: "#f8daae",
                    role: "protected",
                    kind: "activity",
                    startMin: 960,
                    endMin: 1005,
                    durationMin: 45,
                    state: "normal",
                    isRunning: true,
                    isDone: false,
                    rewardYen: 30
                ),
                WidgetBlockItem(
                    id: "placeholder-play",
                    title: "Free play",
                    emoji: "🎮",
                    color: "#d2e7b9",
                    role: "absorbent",
                    kind: "activity",
                    startMin: 1020,
                    endMin: 1080,
                    durationMin: 60,
                    state: "normal",
                    isRunning: false,
                    isDone: false,
                    rewardYen: 20
                ),
                WidgetBlockItem(
                    id: "placeholder-dinner",
                    title: "Dinner & bath",
                    emoji: "🛁",
                    color: "#f6c7af",
                    role: "flexible",
                    kind: "activity",
                    startMin: 1110,
                    endMin: 1200,
                    durationMin: 90,
                    state: "normal",
                    isRunning: false,
                    isDone: false,
                    rewardYen: 20
                ),
            ]
        ),
        wallet: WidgetWalletSummary(
            balanceYen: 450,
            goalName: "Ice cream treat",
            goalEmoji: "🍦",
            goalTargetYen: 500,
            remainingYen: 50,
            percent: 90,
            reached: false
        )
    )
}

public enum LittleWidgetFormat {
    public static func clock(_ minutes: Int) -> String {
        let normalized = ((minutes % 1440) + 1440) % 1440
        let hh = normalized / 60
        let mm = normalized % 60
        return String(format: "%02d:%02d", hh, mm)
    }

    public static func yen(_ amount: Int) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = Locale(identifier: "en_US_POSIX")
        let formatted = formatter.string(from: NSNumber(value: max(0, amount))) ?? "\(max(0, amount))"
        return "¥\(formatted)"
    }
}

public enum LittlePalette {
    public static let canvas = Color(hex: "#fffdfa")
    public static let surface = Color(hex: "#ffffff")
    public static let surfaceSoft = Color(hex: "#faf6f0")
    public static let surfacePink = Color(hex: "#fff0ed")
    public static let surfaceGreen = Color(hex: "#f0f6e8")
    public static let ink = Color(hex: "#493f3c")
    public static let textMuted = Color(hex: "#766c63")
    public static let roseInk = Color(hex: "#a15358")
    public static let greenInk = Color(hex: "#4e693e")
    public static let danger = Color(hex: "#c9404b")
    public static let border = Color(hex: "#e8dfd5")
    public static let pastelPink = Color(hex: "#f4b8b1")
    public static let pastelApricot = Color(hex: "#f8daae")
    public static let pastelGreen = Color(hex: "#d2e7b9")
}

public extension Color {
    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&int)
        let r, g, b: UInt64
        switch cleaned.count {
        case 6:
            (r, g, b) = ((int >> 16) & 0xFF, (int >> 8) & 0xFF, int & 0xFF)
        default:
            (r, g, b) = (244, 184, 177)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255.0,
            green: Double(g) / 255.0,
            blue: Double(b) / 255.0,
            opacity: 1.0
        )
    }
}
