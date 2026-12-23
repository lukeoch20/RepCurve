import ActivityKit
import SwiftUI
import WidgetKit

/// RepCurve's Live Activity: the rest (or switch, or cardio segment) countdown on the Lock Screen
/// and in the Dynamic Island. Started and updated by the app's RestActivityPlugin.
/// Add RestActivityAttributes.swift (in App/) to this target too. Setup steps: docs/ios.md.
@main
struct RestTimerWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestTimerLiveActivity()
    }
}

private let accent = Color(red: 0.36, green: 0.78, blue: 0.47)

struct RestTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestActivityAttributes.self) { context in
            LockScreenRest(state: context.state, over: context.isStale)
                .activityBackgroundTint(Color(red: 0.055, green: 0.09, blue: 0.15))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(label(context.state), systemImage: icon(context.state))
                        .font(.headline)
                        .foregroundStyle(accent)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Countdown(state: context.state, over: context.isStale)
                        .font(.title2.monospacedDigit().weight(.semibold))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(context.state.next)
                        .font(.subheadline)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: icon(context.state)).foregroundStyle(accent)
            } compactTrailing: {
                Countdown(state: context.state, over: context.isStale)
                    .monospacedDigit()
                    .frame(maxWidth: 48)
            } minimal: {
                Image(systemName: icon(context.state)).foregroundStyle(accent)
            }
        }
    }
}

private func label(_ s: RestActivityAttributes.ContentState) -> String {
    switch s.kind {
    case "switch": return "Switch"
    case "cardio": return "Cardio"
    default: return "Rest"
    }
}

private func icon(_ s: RestActivityAttributes.ContentState) -> String {
    s.kind == "cardio" ? "figure.walk" : "timer"
}

/// Counts down by itself; once the time is up it says "Go".
struct Countdown: View {
    let state: RestActivityAttributes.ContentState
    let over: Bool
    var body: some View {
        if over || state.endsAt <= Date() {
            Text("Go").foregroundStyle(accent)
        } else {
            Text(timerInterval: state.startedAt...state.endsAt, countsDown: true)
                .multilineTextAlignment(.trailing)
        }
    }
}

struct LockScreenRest: View {
    let state: RestActivityAttributes.ContentState
    let over: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label(over ? state.title : label(state), systemImage: icon(state))
                    .font(.headline)
                    .foregroundStyle(accent)
                Spacer()
                Countdown(state: state, over: over)
                    .font(.title.monospacedDigit().weight(.bold))
                    .foregroundStyle(.white)
            }
            if !over {
                ProgressView(timerInterval: state.startedAt...state.endsAt, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
                    .tint(accent)
            }
            Text(state.next)
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.85))
                .lineLimit(2)
        }
        .padding(16)
    }
}
