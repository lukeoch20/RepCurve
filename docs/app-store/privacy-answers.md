# App Privacy answers (App Store Connect → App Privacy)

**Do you or your third-party partners collect data from this app?** → **No, we do not collect data from this app.**

The label then reads **Data Not Collected**.

Why that's accurate (Apple's definition: "collect" means transmitting data off the device in a
way that you or a third party can access it beyond what's needed to service the request in real time):

| Data the app handles | Leaves the phone? | Collected? |
| --- | --- | --- |
| Profile (sex, age, height, weight), injuries, pain flags, soreness | No. Stored in the app's own storage only. | No |
| Answers to health questions (conditions, symptoms, why training stopped) | No | No |
| Workouts, plan, settings | No | No |
| "How the plan is working" counts | Only if the person shares them, to a place they choose | No (user-initiated, not accessible to the developer) |
| Apple Health workouts and body weight (opt-in) | Written to / read from Health on the phone only | No |
| Error log | No. The person can copy it by hand into a message they write. | No |
| Backups | Only when the person exports one, to a place they choose | No (user-initiated, not accessible to the developer) |
| Notifications | Scheduled locally | No |

No third-party SDKs that collect data (no analytics, ads or crash reporters). No purchases.
Tracking: **No**. Tracking domains: none. These match `ios/App/App/PrivacyInfo.xcprivacy`.

**Privacy Policy URL:** https://lukeoch20.github.io/RepCurve/privacy.html

**Health data rules (guideline 5.1.3):** Health data isn't used for advertising or shared, and the
privacy policy says so. The body weight read from Health is never put
in iCloud: it's in a folder left out of backups. The HealthKit usage strings are in `ios/App/App/Info.plist`.

If this ever changes (analytics, a server, sync, a crash reporter), these answers, the privacy
manifest, the privacy policy page and the in-app privacy note (`apps/web/src/ui/Privacy.tsx`)
all have to change together.
