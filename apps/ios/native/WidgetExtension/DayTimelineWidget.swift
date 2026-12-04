import SwiftUI
import WidgetKit

struct DayTimelineWidgetView: View {
    let entry: LittleWidgetEntry

    var body: some View {
        Group {
            if !entry.isSignedIn {
                signedOutContent
            } else if let summary = entry.summary {
                timelineContent(summary)
            } else {
                loadingContent
            }
        }
        .widgetURL(URL(string: "littlebylittle://day"))
        .littleWidgetBackground()
    }

    private func timelineContent(_ summary: WidgetSummaryPayload) -> some View {
        let day = summary.day
        let wallet = summary.wallet

        return VStack(alignment: .leading, spacing: 10) {
            // Header: current block + allowance pill
            HStack(alignment: .center, spacing: 8) {
                if let current = day.currentBlock {
                    HStack(spacing: 6) {
                        Text(current.emoji)
                            .font(.system(size: 18))
                        VStack(alignment: .leading, spacing: 1) {
                            HStack(spacing: 5) {
                                Text(current.title)
                                    .font(.system(size: 14, weight: .heavy, design: .rounded))
                                    .foregroundColor(LittlePalette.ink)
                                    .lineLimit(1)
                                if day.overrunMin > 0 {
                                    Text("+\(day.overrunMin)m")
                                        .font(.system(size: 10, weight: .heavy, design: .rounded))
                                        .foregroundColor(.white)
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 2)
                                        .background(Capsule().fill(LittlePalette.danger))
                                }
                            }
                            Text("\(LittleWidgetFormat.clock(current.startMin)) – \(LittleWidgetFormat.clock(current.endMin))")
                                .font(.system(size: 10, weight: .semibold, design: .rounded))
                                .foregroundColor(LittlePalette.textMuted)
                        }
                    }
                } else {
                    HStack(spacing: 6) {
                        Text("⌛")
                            .font(.system(size: 17))
                        VStack(alignment: .leading, spacing: 1) {
                            Text(day.completedCount == day.totalCount && day.totalCount > 0 ? "All done today!" : "Today’s rhythm")
                                .font(.system(size: 14, weight: .heavy, design: .rounded))
                                .foregroundColor(LittlePalette.ink)
                            Text("\(day.completedCount)/\(day.totalCount) activities finished")
                                .font(.system(size: 10, weight: .semibold, design: .rounded))
                                .foregroundColor(LittlePalette.textMuted)
                        }
                    }
                }

                Spacer(minLength: 4)

                HStack(spacing: 4) {
                    Text("🪙")
                        .font(.system(size: 11))
                    Text(LittleWidgetFormat.yen(wallet.balanceYen))
                        .font(.system(size: 12, weight: .heavy, design: .rounded))
                        .foregroundColor(LittlePalette.ink)
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(
                    Capsule()
                        .fill(LittlePalette.surfaceSoft)
                        .overlay(Capsule().stroke(LittlePalette.border, lineWidth: 1))
                )
            }

            // Elastic day bar
            ElasticTimelineBar(day: day)
                .frame(height: 28)

            // Footer: next block + bedtime status
            HStack(spacing: 8) {
                if let next = day.nextBlock {
                    HStack(spacing: 4) {
                        Text("NEXT")
                            .font(.system(size: 9, weight: .bold, design: .rounded))
                            .tracking(0.8)
                            .foregroundColor(LittlePalette.textMuted)
                        Text(next.emoji)
                            .font(.system(size: 12))
                        Text(next.title)
                            .font(.system(size: 11, weight: .bold, design: .rounded))
                            .foregroundColor(LittlePalette.ink)
                            .lineLimit(1)
                        Text(LittleWidgetFormat.clock(next.startMin))
                            .font(.system(size: 10, weight: .semibold, design: .rounded))
                            .foregroundColor(LittlePalette.textMuted)
                    }
                } else {
                    Text("\(day.completedCount)/\(day.totalCount) done")
                        .font(.system(size: 11, weight: .bold, design: .rounded))
                        .foregroundColor(LittlePalette.greenInk)
                }

                Spacer(minLength: 4)

                if day.bedtimeSlipMin > 0 {
                    Text("🌙 +\(day.bedtimeSlipMin)m late")
                        .font(.system(size: 10, weight: .heavy, design: .rounded))
                        .foregroundColor(LittlePalette.danger)
                } else {
                    Text("🌙 \(LittleWidgetFormat.clock(day.bedtimeMin))")
                        .font(.system(size: 10, weight: .semibold, design: .rounded))
                        .foregroundColor(LittlePalette.textMuted)
                }
            }
        }
        .padding(14)
    }

    private var signedOutContent: some View {
        HStack(spacing: 12) {
            Text("⌛")
                .font(.system(size: 30))
            VStack(alignment: .leading, spacing: 4) {
                Text("Today’s Day Timeline")
                    .font(.system(size: 15, weight: .heavy, design: .rounded))
                    .foregroundColor(LittlePalette.ink)
                Text("Open Little by little to sign in with your family and see your day here.")
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .foregroundColor(LittlePalette.textMuted)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
    }

    private var loadingContent: some View {
        HStack(spacing: 12) {
            Text("⌛")
                .font(.system(size: 30))
            VStack(alignment: .leading, spacing: 4) {
                Text("Today’s Day Timeline")
                    .font(.system(size: 15, weight: .heavy, design: .rounded))
                    .foregroundColor(LittlePalette.ink)
                Text("Open the app once to sync today’s schedule.")
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .foregroundColor(LittlePalette.textMuted)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
    }
}

private struct ElasticTimelineBar: View {
    let day: WidgetDaySummary

    var body: some View {
        GeometryReader { geo in
            let width = max(1, geo.size.width)
            let startBound = day.wakeTimeMin
            let maxBlockEnd = day.blocks
                .filter { $0.state != "ghost" }
                .map(\.endMin)
                .max() ?? day.bedtimeMin
            let endBound = max(day.bedtimeMin, maxBlockEnd)
            let span = max(60, endBound - startBound)

            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(LittlePalette.surfaceSoft)
                    .overlay(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .stroke(LittlePalette.border, lineWidth: 1)
                    )

                ForEach(day.blocks.filter { $0.state != "ghost" && $0.durationMin > 0 }) { block in
                    let x = CGFloat(max(0, block.startMin - startBound)) / CGFloat(span) * width
                    let w = max(6, CGFloat(block.durationMin) / CGFloat(span) * width - 1.5)

                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(Color(hex: block.color).opacity(block.isDone ? 0.45 : 0.95))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(
                                    block.state == "over-full"
                                        ? LittlePalette.danger
                                        : block.isRunning
                                            ? LittlePalette.ink
                                            : Color.clear,
                                    lineWidth: block.isRunning || block.state == "over-full" ? 1.8 : 0
                                )
                        )
                        .overlay(
                            Group {
                                if w >= 20 {
                                    Text(block.emoji)
                                        .font(.system(size: 11))
                                }
                            }
                        )
                        .frame(width: min(w, max(6, width - x)), height: 22)
                        .offset(x: min(x, max(0, width - 6)))
                }

                // Current time marker
                let clampedNow = min(endBound, max(startBound, day.nowMin))
                let markerX = CGFloat(clampedNow - startBound) / CGFloat(span) * width
                RoundedRectangle(cornerRadius: 1.5)
                    .fill(LittlePalette.roseInk)
                    .frame(width: 2.5, height: 28)
                    .offset(x: min(max(0, markerX - 1.25), width - 2.5))
            }
        }
    }
}

struct DayTimelineWidget: Widget {
    let kind: String = "LittleDayTimelineWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: LittleWidgetProvider()) { entry in
            DayTimelineWidgetView(entry: entry)
        }
        .configurationDisplayName("Today’s Day Timeline")
        .description("See today’s elastic timeline, active block, and allowance balance.")
        .supportedFamilies([.systemMedium])
        .contentMarginsDisabledIfAvailable()
    }
}
