# App Privacy answers (App Store Connect → App Privacy)

**Do you or your third-party partners collect data from this app?** → **Yes, we collect data from this app.**

Tick these four types. For each one: used for **App Functionality** only, **linked** to the user's identity,
and **not** used for tracking.

| Type | What it is |
| --- | --- |
| Contact Info → Email Address | The email people sign in with: typed, or given by Apple or Google (it can be an Apple private address) |
| Identifiers → User ID | The username, the account's id, and the ID Apple or Google gives for the person |
| Health & Fitness → Health | Typed body weight and height, injuries, pain and soreness, whether illness or injury caused a break |
| Health & Fitness → Fitness | Plan, workouts, mobility sessions |

Sex and age go up with the profile, so also tick **Other Data → Other Data Types**, with the same three answers.

Not collected:

| Data | Why |
| --- | --- |
| Body weight read from Apple Health, workouts written to it | Stays on the phone |
| Answers to the health questions for new lifters 65+ (conditions, symptoms, doctor's limits) | Stay on the phone |
| Error log, "How the plan is working" counts, backup files | Leave the phone only if the person sends them somewhere themselves |
| Notifications | Scheduled on the phone |

No analytics, ads or crash reporters. Tracking: **No**. Tracking domains: none. These match
`ios/App/App/PrivacyInfo.xcprivacy`.

**Privacy Policy URL:** https://lukeoch20.github.io/RepCurve/privacy.html

**Health data rules (guideline 5.1.3):** health data isn't used for advertising or shared, and people agree to it
being stored before they sign up. Nothing read from HealthKit is sent to the account or put in iCloud.

If what's stored changes, these answers, the privacy manifest, the privacy policy page and the in-app note
(`apps/web/src/ui/Privacy.tsx`) all have to change together.
