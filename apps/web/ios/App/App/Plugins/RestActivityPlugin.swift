import Foundation
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The rest countdown on the Lock Screen and in the Dynamic Island (a Live Activity).
/// The countdown itself runs in the widget (Text(timerInterval:)), so it stays right while
/// the app is suspended. Needs the RestTimerWidget extension; without it nothing shows.
/// JavaScript side: apps/web/src/platform/native.ts (`restActivity()`), driven by ui/nativeAlerts.ts.
@objc(RestActivityPlugin)
public class RestActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RestActivityPlugin"
    public let jsName = "RestActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    @objc func isAvailable(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
            return
        }
        #endif
        call.resolve(["available": false])
    }

    @objc func show(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled,
                  let endsAt = call.getDouble("endsAt"),
                  let startedAt = call.getDouble("startedAt") else {
                call.resolve()
                return
            }
            let end = Date(timeIntervalSince1970: endsAt / 1000)
            let state = RestActivityAttributes.ContentState(
                title: call.getString("title") ?? "Rest over",
                next: call.getString("next") ?? "",
                startedAt: Date(timeIntervalSince1970: startedAt / 1000),
                endsAt: end,
                kind: call.getString("kind") ?? "rest"
            )
            // Stale once the countdown is over: the widget then says "Go".
            let content = ActivityContent(state: state, staleDate: end)
            Task {
                if let current = Activity<RestActivityAttributes>.activities.first {
                    await current.update(content)
                } else {
                    _ = try? Activity.request(attributes: RestActivityAttributes(), content: content, pushType: nil)
                }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }

    @objc func end(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task {
                for activity in Activity<RestActivityAttributes>.activities {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }
}
