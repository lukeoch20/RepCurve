# The iPhone app (App Store)

The App Store app is the same web app, built in `ios` mode and wrapped by Capacitor 8. The
Xcode project lives in `apps/web/ios`. Capacitor 8 rather than 9: Capacitor 9's command line
needs Node 24, and this repo builds on Node 22.

What the `ios` build changes (all behind `IS_NATIVE` in `src/platform/runtime.ts`):

- No service worker, install screens or "update ready" banner; no browser or Safari wording.
- Real haptics (`@capacitor/haptics`): a tap per set, a tick per stepper or effort notch, a
  buzz when rest is over, a warning on "It hurt".
- A rest, switch or cardio segment that ends while the phone is locked sends a notification
  (`@capacitor/local-notifications`), and shows a live countdown on the Lock Screen and in the
  Dynamic Island (the RestTimerWidget extension, below).
- Training-day reminders are repeating notifications instead of a calendar file.
- Export backup and Save picture open the share sheet (`@capacitor/share`, `@capacitor/filesystem`).
- Keep the screen on (`@capacitor-community/keep-awake`), status bar colour per look, text that
  follows the iPhone's Text Size, a rating prompt after the 3rd and 10th workout or a new record.
- Apple Health (the app's own Swift plugin, `ios/App/App/Plugins/RepCurveHealthPlugin.swift`):
  off until turned on in Settings; then each finished workout is saved, and body weight can be read.
- iPhone only, portrait only.

## Build and run (on the Mac)

```sh
pnpm install
pnpm build:ios          # vite build --mode ios, then cap sync ios
open apps/web/ios/App/App.xcodeproj
```

In Xcode, pick your team under App → Signing & Capabilities, choose an iPhone and Run. After
any web change, run `pnpm build:ios` again (Xcode picks up the new files on the next Run).

The bundle id is `com.repcurve.app` (in `capacitor.config.ts` and the Xcode project). Change it in
both if that id is taken in App Store Connect.

## One-time setup in Xcode

These need Xcode's own editors, so they aren't in the repo yet.

1. **HealthKit capability.** App target → Signing & Capabilities → + Capability → HealthKit.
   The entitlements file (`App/App.entitlements`) and the usage text in Info.plist are already
   there; this registers HealthKit with your App ID.
2. **Lock Screen countdown (Live Activity).**
   1. File → New → Target → Widget Extension. Name it `RestTimerWidget`, tick
      "Include Live Activity", untick "Include Configuration App Intent". Activate the scheme if asked.
   2. Delete the Swift files Xcode generated in the new RestTimerWidget folder, then drag in
      `ios/App/RestTimerWidget/RestTimerWidget.swift` (target: RestTimerWidget only).
   3. Select `App/RestActivityAttributes.swift` and, in the File inspector, tick RestTimerWidget
      under Target Membership as well as App.
   4. RestTimerWidget target → General → Minimum Deployments: iOS 16.2.
   5. Run on a phone, start a session, log a set, and lock the phone: the rest counts down on the
      Lock Screen; on a Dynamic Island phone, swipe home to see it there.
   Without these steps the app still works; the countdown just doesn't show.

## Icons and launch screen

`pnpm --filter @repcurve/web ios-assets` renders the 1024 px App Store icon and the launch
image from the same mark as the web icons (`scripts/make-ios-assets.mjs`).

## Before submitting

- App Store Connect needs a privacy policy URL and a support URL. The in-app privacy note
  (Settings → Privacy) can be the policy's text; it still says "There's no contact address yet".
- App Privacy: "Data Not Collected" (nothing leaves the phone; Health data stays in Health).
- Age rating: onboarding only accepts ages 14 and up.
- Check on a real phone: the share sheet for backups and the share card, a rest notification with
  the phone locked, reminders, the top of each screen around the Dynamic Island, and dark mode.

## Not done yet

- Saved data still lives in the web view's IndexedDB and localStorage. iOS keeps it for an
  installed app, but moving it to native storage (Capacitor Preferences or SQLite) would rule out
  the OS ever clearing it. Users moving from the home-screen web app use backup → restore.
- The mobility session's hold timers don't send notifications yet (strength rests and cardio do).
