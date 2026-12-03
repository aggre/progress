# Little by little — iOS App & Home Screen Widgets

Capacitor iOS wrapper around `@little/web` with native Swift **WidgetKit** Home Screen widgets:

- **Today’s Day Timeline (Medium)**: Elastic day timeline bar with live current-time marker, active/next block, bedtime slip indicator, and allowance balance badge.
- **Allowance Wallet (Small)**: Current balance (`¥`), savings goal name/emoji, progress bar, and remaining amount.

## Local setup on Mac (Xcode)

```bash
npm ci
npm run ios:prepare
npm run ios:open
```

1. In Xcode, select your **Team** under **Signing & Capabilities** for both the `App` target and the `LittleWidgetExtension` target.
2. If you use a custom Bundle ID, run:
   ```bash
   IOS_BUNDLE_ID=com.example.littlebylittle npm run ios:prepare
   ```
   This automatically updates the App Bundle ID, Widget Extension Bundle ID (`<bundle>.LittleWidgetExtension`), App Group (`group.<bundle>`), and Keychain Sharing entitlements.
3. Build and run the `App` scheme on your iPhone or Simulator, sign in with your family QR code, then add the **Little by little** widgets from the Home Screen widget gallery.

## GitHub Actions

Workflow: [`.github/workflows/ios.yml`](../../.github/workflows/ios.yml)

- **Automatic Simulator Build (Free)**: Runs on `macos-latest` for PRs/pushes touching `apps/ios/**`, `apps/web/**`, or `packages/shared/**` to compile both `App` and `LittleWidgetExtension` without signing certificates.
- **TestFlight Distribution (Manual trigger)**: Run `iOS build and TestFlight` via `workflow_dispatch` with `deploy_testflight: true` after configuring these repository secrets:
  - `IOS_TEAM_ID`
  - `IOS_DIST_CERT_P12_BASE64` & `IOS_DIST_CERT_PASSWORD`
  - `IOS_APP_PROFILE_BASE64` (App Store profile for `IOS_BUNDLE_ID` with App Group & Keychain Sharing)
  - `IOS_WIDGET_PROFILE_BASE64` (App Store profile for `<IOS_BUNDLE_ID>.LittleWidgetExtension` with the same App Group)
  - `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY_P8` (App Store Connect API Key)
