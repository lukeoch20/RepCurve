import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The App Store app. `pnpm build:ios` builds the web app in "ios" mode into dist-ios and copies
 * it into the Xcode project (ios/), then open ios/App/App.xcodeproj on a Mac (docs/ios.md).
 */
const config: CapacitorConfig = {
  appId: "com.repcurve.app",
  appName: "RepCurve",
  webDir: "dist-ios",
  ios: {
    // The web view runs edge to edge; the app pads itself with the safe areas.
    contentInset: "never",
    backgroundColor: "#eaf1fb",
    // Link previews and the long-press menu belong to web pages, not this app.
    allowsLinkPreview: false,
  },
  plugins: {
    SplashScreen: {
      // Hidden by the app once its first screen has drawn, so there's no white flash.
      launchAutoHide: false,
      backgroundColor: "#eaf1fb",
      showSpinner: false,
    },
    LocalNotifications: {
      // A rest alert shows even if RepCurve happens to be open (it only schedules one in the background).
      presentationOptions: ["banner", "sound"],
    },
  },
};

export default config;
