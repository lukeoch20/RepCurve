import UIKit
import Capacitor
import WebKit

/// The app's web view, with RepCurve's own Swift plugins (in Plugins/) registered beside the npm ones.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(RepCurveHealthPlugin())
        bridge?.registerPluginInstance(RestActivityPlugin())
        bridge?.registerPluginInstance(RepCurveStorePlugin())
        bridge?.registerPluginInstance(RepCurveSignInPlugin())
        #if DEBUG
        if let expected = ProcessInfo.processInfo.environment["REPCURVE_LAUNCH_CHECK"] { launchCheck(expecting: expected) }
        #endif
    }

    #if DEBUG
    /// For apps/web/scripts/ios-launch-check.sh, in debug builds only: waits for the page to show
    /// `expected`, then writes what it shows and which plugins answer to Library/Caches/launch-check.json.
    private func launchCheck(expecting expected: String, until deadline: Date = Date().addingTimeInterval(240)) {
        let look = """
        const text = document.getElementById("root")?.textContent ?? "";
        const cap = window.Capacitor;
        if (!cap?.nativePromise || (!text.includes(expected) && !last)) return "";
        const ask = (plugin) => cap.nativePromise(plugin, "isAvailable", {}).then((r) => typeof r.available === "boolean", () => false);
        // How long the app has been open and one file check takes, to tell a slow phone from a stuck one.
        const asked = performance.now();
        const stat = cap.nativePromise("Filesystem", "stat", { path: "repcurve", directory: "LIBRARY" }).then(() => true, () => true);
        const answered = await Promise.race([stat, new Promise((r) => setTimeout(() => r(false), 10000))]);
        return JSON.stringify({
          found: text.includes(expected),
          openMs: Math.round(asked),
          fileCheckMs: answered ? Math.round(performance.now() - asked) : null,
          text: text.slice(0, 400),
          plugins: (cap.PluginHeaders ?? []).map((p) => p.name),
          answers: { RepCurveHealth: await ask("RepCurveHealth"), RestActivity: await ask("RestActivity"), RepCurveSignIn: await ask("RepCurveSignIn") },
        });
        """
        let last = Date() >= deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
            guard let self = self, let webView = self.webView else { return }
            webView.callAsyncJavaScript(look, arguments: ["expected": expected, "last": last], in: nil, in: .page) { result in
                if case .success(let value) = result, let report = value as? String, !report.isEmpty {
                    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
                    try? report.write(to: caches.appendingPathComponent("launch-check.json"), atomically: true, encoding: .utf8)
                } else if !last {
                    self.launchCheck(expecting: expected, until: deadline)
                }
            }
        }
    }
    #endif
}
