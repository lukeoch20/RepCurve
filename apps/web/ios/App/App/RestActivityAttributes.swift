import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// What the Lock Screen and Dynamic Island show while a rest, a switch or a cardio segment runs.
/// This file belongs to BOTH the App target and the RestTimerWidget extension target
/// (Xcode → File inspector → Target Membership), so the two agree on the shape.
@available(iOS 16.1, *)
public struct RestActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// "Rest over", "Switch now", "Steady now"…: what happens when the countdown ends.
        public var title: String
        /// What comes next, e.g. "Up next: A1 Incline push-up · set 2 of 2".
        public var next: String
        public var startedAt: Date
        public var endsAt: Date
        /// "rest", "switch" or "cardio".
        public var kind: String
    }

    public init() {}
}
#endif
