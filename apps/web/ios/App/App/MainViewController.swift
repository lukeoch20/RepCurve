import UIKit
import Capacitor

/// The app's web view, with RepCurve's own Swift plugins (in Plugins/) registered beside the npm ones.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(RepCurveHealthPlugin())
        bridge?.registerPluginInstance(RestActivityPlugin())
        bridge?.registerPluginInstance(RepCurveStorePlugin())
    }
}
