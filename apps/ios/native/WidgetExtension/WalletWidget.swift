import SwiftUI
import WidgetKit

struct WalletWidgetView: View {
    let entry: LittleWidgetEntry

    var body: some View {
        Group {
            if !entry.isSignedIn {
                signedOutContent
            } else if let wallet = entry.summary?.wallet {
                walletContent(wallet)
            } else {
                loadingContent
            }
        }
        .widgetURL(URL(string: "littlebylittle://wallet"))
        .littleWidgetBackground()
    }

    private func walletContent(_ wallet: WidgetWalletSummary) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 5) {
                Text("🪙")
                    .font(.system(size: 14))
                Text("ALLOWANCE")
                    .font(.system(size: 9, weight: .bold, design: .rounded))
                    .tracking(1.1)
                    .foregroundColor(LittlePalette.textMuted)
                Spacer(minLength: 0)
            }

            Text(LittleWidgetFormat.yen(wallet.balanceYen))
                .font(.system(size: 28, weight: .heavy, design: .rounded))
                .foregroundColor(LittlePalette.ink)
                .minimumScaleFactor(0.7)
                .lineLimit(1)

            Spacer(minLength: 2)

            if wallet.goalTargetYen > 0 {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 4) {
                        Text(wallet.goalEmoji.isEmpty ? "🎁" : wallet.goalEmoji)
                            .font(.system(size: 13))
                        Text(wallet.goalName.isEmpty ? "Savings goal" : wallet.goalName)
                            .font(.system(size: 11, weight: .bold, design: .rounded))
                            .foregroundColor(LittlePalette.ink)
                            .lineLimit(1)
                    }

                    GeometryReader { geo in
                        let width = max(0, geo.size.width)
                        let fillWidth = width * CGFloat(min(100, max(0, wallet.percent))) / 100.0
                        ZStack(alignment: .leading) {
                            Capsule()
                                .fill(LittlePalette.border.opacity(0.6))
                            Capsule()
                                .fill(wallet.reached ? LittlePalette.pastelGreen : LittlePalette.pastelPink)
                                .frame(width: max(fillWidth, wallet.percent > 0 ? 8 : 0))
                        }
                    }
                    .frame(height: 8)

                    Text(wallet.reached
                         ? "🎉 Goal reached!"
                         : "\(LittleWidgetFormat.yen(wallet.remainingYen)) to go · \(wallet.percent)%")
                        .font(.system(size: 10, weight: .semibold, design: .rounded))
                        .foregroundColor(wallet.reached ? LittlePalette.greenInk : LittlePalette.roseInk)
                        .lineLimit(1)
                }
            } else {
                Text("Tap to set a savings goal")
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .foregroundColor(LittlePalette.textMuted)
                    .lineLimit(2)
            }
        }
        .padding(14)
    }

    private var signedOutContent: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("🪙")
                .font(.system(size: 24))
            Text("Allowance")
                .font(.system(size: 14, weight: .heavy, design: .rounded))
                .foregroundColor(LittlePalette.ink)
            Text("Open Little by little to sign in.")
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundColor(LittlePalette.textMuted)
        }
        .padding(14)
    }

    private var loadingContent: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("🪙")
                .font(.system(size: 24))
            Text("Allowance")
                .font(.system(size: 14, weight: .heavy, design: .rounded))
                .foregroundColor(LittlePalette.ink)
            Text("Open the app once to sync your balance.")
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundColor(LittlePalette.textMuted)
        }
        .padding(14)
    }
}

struct WalletWidget: Widget {
    let kind: String = "LittleWalletWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: LittleWidgetProvider()) { entry in
            WalletWidgetView(entry: entry)
        }
        .configurationDisplayName("Allowance Wallet")
        .description("See your current allowance balance and savings goal progress.")
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabledIfAvailable()
    }
}
