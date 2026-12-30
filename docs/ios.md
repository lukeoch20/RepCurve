# The iPhone app (App Store)

The App Store app is the same web app, built in `ios` mode and wrapped by Capacitor 8. The
Xcode project lives in `apps/web/ios`. Capacitor 8 rather than 9: Capacitor 9's command line
needs Node 24, and this repo builds on Node 22.

What the `ios` build changes (all behind `IS_NATIVE` in `src/platform/runtime.ts`):

- No service worker, install screens or "update ready" banner; no browser or Safari wording.
- Real haptics (`@capacitor/haptics`): a tap per set, a light tap per warm-up step and a strong
  double one for the last, a tick per stepper or effort notch, a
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
  That weight is kept in Library/NoCloud, which is left out of iPhone and iCloud backups (Apple's
  guideline 5.1.3); everything else in the app is backed up with the phone.
- RepCurve Pro ($4.99/month, 2 weeks free) through StoreKit 2, switched off for the free 1.0 launch
  and kept for later. See [app-store/subscription.md](app-store/subscription.md).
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

## Checks and uploads on GitHub

`.github/workflows/ios.yml` builds on GitHub's `xcode-27` Macs, so nobody needs one:

- **Pull requests:** compiles the app, then opens it in an iPhone simulator
  (`apps/web/scripts/ios-launch-check.sh`) to check that it starts, that RepCurve's own Swift plugins
  answer and that saved data survives a damaged file and a save cut short.
- **Pushes to `main`:** every web and unit check runs first, and only then the signed upload to TestFlight.

To move to a newer Xcode, change `XCODE_VERSION` in that file to one the runner image has. The
pull request's own simulator check then tries it.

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
image from the same artwork as the web icons (`scripts/make-ios-assets.mjs`).

## Before submitting

- Follow [app-store/README.md](app-store/README.md): listing text, App Privacy answers, age
  rating, screenshots, review notes, and free pricing in the United States only.
- The privacy manifest is `App/PrivacyInfo.xcprivacy`; the subscription plugin is
  `App/Plugins/RepCurveStorePlugin.swift`, tested locally with `RepCurve.storekit`.
- Check on a real phone: the share sheet for backups and the share card, a rest notification with
  the phone locked, reminders, the top of each screen around the Dynamic Island, and dark mode.

## Not done yet

- Saved data still lives in the web view's IndexedDB and localStorage. iOS keeps it for an
  installed app, but moving it to native storage (Capacitor Preferences or SQLite) would rule out
  the OS ever clearing it. Users moving from the home-screen web app use backup → restore.
- The mobility session's hold timers don't send notifications yet (strength rests and cardio do).
