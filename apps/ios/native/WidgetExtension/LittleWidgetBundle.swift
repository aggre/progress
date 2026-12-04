import SwiftUI
import WidgetKit

@main
struct LittleWidgetBundle: WidgetBundle {
    var body: some Widget {
        DayTimelineWidget()
        WalletWidget()
    }
}

extension View {
    @ViewBuilder
    func littleWidgetBackground() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) {
                LittlePalette.canvas
            }
        } else {
            background(LittlePalette.canvas)
        }
    }
}

extension WidgetConfiguration {
    func contentMarginsDisabledIfAvailable() -> some WidgetConfiguration {
        if #available(iOS 17.0, *) {
            return contentMarginsDisabled()
        }
        return self
    }
}
