import UIKit
import Capacitor

@objc(LittleViewController)
open class LittleViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(WidgetBridgePlugin())
    }
}
