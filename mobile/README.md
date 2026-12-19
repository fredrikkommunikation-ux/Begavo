# BEGAVO mobile app

This is an isolated Capacitor app workspace. It does not change the live website or its deployment workflow.

## Architecture

- One BEGAVO marketplace and one existing Supabase backend.
- The mobile bundle is prepared from the existing public website files.
- iOS and Android use the same web application and account/data services.
- App-specific native features (push notifications, share sheet, camera/photo picker polish, deep links and app lifecycle handling) must be implemented and tested before store submission.

## Requirements

- Node.js 24+ and npm 12+
- Android builds: Android Studio and Android SDK
- iOS builds: macOS, Xcode 27+ and Xcode command line tools

## Local setup

From this directory:

```sh
npm install
npm run prepare:web
npx cap add android
npx cap add ios
npm run sync
```

Open the native projects:

```sh
npm run android
npm run ios
```

Run iOS commands on a Mac. Android can be built on a supported Windows, macOS or Linux development machine.

## Important launch gates

1. Confirm the existing website's login, ad creation, image upload, inbox and account pages work inside the native WebView.
2. Add native capabilities and polished app navigation; a bare website wrapper may not meet App Store review expectations.
3. Verify privacy disclosures, account deletion, support contact, age rating, screenshots and store metadata.
4. Test on real iPhone and Android devices.
5. Do not enroll in paid developer programs or submit/publish until the owner explicitly approves the cost.

No developer accounts have been created and no purchases have been made.
