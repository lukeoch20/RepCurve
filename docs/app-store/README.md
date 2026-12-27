# App Store submission kit

Everything App Store Connect asks for, ready to paste, for RepCurve 1.0 on iPhone. Nothing here
has been submitted to Apple. Work through it top to bottom in App Store Connect (a browser is enough; no Mac or Xcode needed).

**Launch decisions (Luke, 20 Dec 2026):** the app is **free** with no subscription, published as
an individual (no company), **available in the United States only**, and the "not medical advice"
disclaimer is front and center: the first lines of the description, and in the app itself.

| Step | Where | File |
| --- | --- | --- |
| 1. Create the app record: name `RepCurve: Fitness`, bundle id `com.repcurve.app`, primary language English (U.S.) | App Store Connect → Apps → + | – |
| 2. Price: Free. Availability: United States only | Pricing and Availability | [availability.md](availability.md) |
| 3. Paste name, subtitle, description, keywords, URLs | App Information, version page | [listing.md](listing.md) |
| 4. Answer App Privacy | App Privacy | [privacy-answers.md](privacy-answers.md) |
| 5. Answer the age rating questions | App Information → Age Rating | [age-rating.md](age-rating.md) |
| 6. Upload screenshots (6.9" iPhone, 1320 × 2868) | Version page → iPhone | [screenshots/](screenshots) |
| 7. Paste review notes | Version page → App Review Information | [review-notes.md](review-notes.md) |
| 8. Add the build: the iOS release workflow uploads one from every push to `main` (build number = run number); pick the newest processed one | Version page → Build | [../ios.md](../ios.md) |

## Public pages

Both are in `apps/web/public` and publish with the web app on GitHub Pages (main branch):

- Privacy Policy: https://lukeoch20.github.io/RepCurve/privacy.html
- Support: https://lukeoch20.github.io/RepCurve/support.html
- Terms of Use: Apple's standard licence (EULA), https://www.apple.com/legal/internet-services/itunes/dev/stdeula/

They go live once this branch reaches `main`. Open both from a phone that isn't signed in to
GitHub before submitting (RC-12 acceptance).

## Reconcile before each submission (RC-12)

The build must match what the listing declares. Check these every release:

- **Network:** the app makes no network requests of its own (no `fetch`, XHR or sockets in
  `apps/web/src`); StoreKit talks to Apple. If that changes, App Privacy and the privacy policy change too.
- **Plugins:** `apps/web/package.json` lists every Capacitor plugin. None collects data or adds a
  tracking domain. A new plugin means rechecking `ios/App/App/PrivacyInfo.xcprivacy`
  (required-reason APIs) and the App Privacy answers.
- **Crash logs:** the error log stays on the phone and is only copied by hand. If you turn on
  Apple's crash reporting sharing in TestFlight, that's Apple's collection, not the app's.
- **Backups:** made only when the person exports one, to a place they pick.
- **Health:** off by default; usage strings are in Info.plist; Health data is never sent anywhere.
- **Privacy report:** the release workflow's "List the privacy manifests in the build" step should list only Capacitor's manifests and RepCurve's (File Timestamp, C617.1), with no
  collected data types.
