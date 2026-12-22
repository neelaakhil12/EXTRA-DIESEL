# Extra Diesel — Mobile App (React Native / Expo)

This is the dedicated mobile application codebase for **Extra Diesel**, developed with React Native, Expo, and TypeScript. It features the exact same brand theme, colors, screens, and assets as the web application.

---

## 🎨 Brand Theme & Colors

- **Primary Red:** `#D50000`
- **Deep Red:** `#B90000`
- **Secondary Yellow:** `#FFD600`
- **Amber:** `#FFB300`
- **Dark Text:** `#171717`
- **Light Background:** `#F7F8FA`
- **Soft Gray:** `#E9EDF2`
- **Green (Verified/Delivered):** `#10B981`

---

## 📱 Implemented Screens

1. **Splash Screen (`SplashScreen.tsx`):**
   - Brand logo, Legal Metrology certified badges, and "Get Started" action.
2. **Login Screen (`LoginScreen.tsx`):**
   - Indian (+91) phone input, 6-digit OTP verification, guest mode option.
3. **Home Dashboard (`HomeScreen.tsx`):**
   - Live daily diesel price ticker (₹94.50/L), doorstep delivery hero card, 2x2 services grid (Order Diesel, My Orders, Subscriptions, Track Bowser).
4. **Order Diesel Screen (`OrderDieselScreen.tsx`):**
   - Delivery site selector, quick liter presets (100L, 200L, 500L, 1000L), custom stepper, vehicle type (DG set, excavator, fleet), delivery slots, and dynamic price breakdown with GST.
5. **Live Tracking Screen (`TrackOrderScreen.tsx`):**
   - Real-time milestone tracker, route map preview, driver profile (Ramesh Kumar, Bowser TS 09 ED 7721), and direct phone/WhatsApp calling.
6. **My Orders Screen (`MyOrdersScreen.tsx`):**
   - Filter tabs (All, Pending, Delivered), order status badges, itemized cost details, digital GST invoice access, repeat order button.
7. **Subscription Screen (`SubscriptionScreen.tsx`):**
   - Scheduled recurring diesel delivery (weekly, bi-weekly, monthly), preferred day picker, active subscription manager.
8. **Profile & Account Center (`ProfileScreen.tsx`):**
   - B2B Corporate Credit line (₹5,00,000 limit), delivery sites, GSTIN management, 24/7 support hotline, session logout.

---

## 🚀 How to Run the Mobile App

Navigate into the `mobile-app` directory:

```bash
cd mobile-app
```

### 1. Start the Expo Development Server:
```bash
npm start
# or
npx expo start
```

### 2. Run on Your Phone:
- Download the **Expo Go** app from the Google Play Store or Apple App Store.
- Scan the QR code displayed in your terminal using the Expo Go app (on Android) or the Camera app (on iOS).

### 3. Run on Android Emulator or iOS Simulator:
```bash
npm run android   # For Android emulator
npm run ios       # For iOS simulator (macOS required)
```

---

## 🔐 Android Signing Keys & Google Sign-In Reference

- **Package Name:** `com.extradiesel.app`
- **Local Keystore (Upload / Direct APK Key):** `mobile-app/extradiesel-release.keystore` (identical copy: `extradiesel-release.jks`), referenced by `mobile-app/credentials.json` and `eas.json` (`"credentialsSource": "local"`).
- **Important for New Expo Accounts:** Because `eas.json` uses `"credentialsSource": "local"`, switching to any new Expo account will automatically reuse `extradiesel-release.keystore` (never generate a new Play Store upload keystore). If uploading credentials manually on `expo.dev`, always upload `extradiesel-release.jks` with the alias/passwords stored in your local `mobile-app/credentials.json`.

### Registered SHA-1 / SHA-256 Fingerprints (Google Cloud Console → `Clients`)
- **Local Upload / Direct APK Key (`extradiesel-release.keystore`):**
  - `SHA-1`: `47:9C:33:BF:C8:14:01:35:38:83:5A:CF:36:F4:C2:3C:C0:D2:15:8E`
  - `SHA-256`: `C1:50:BE:D8:1F:3B:1D:6D:5C:97:03:7A:F5:21:1B:C3:C5:68:F2:57:85:81:58:B8:62:F5:28:01:9F:EA:20:77`
- **Google Play App Signing Keys (Play Console → Protected with Play → App signing):**
  - `SHA-1` (Active / Play Store download): `50:81:1D:2E:41:1B:5D:D6:36:C1:B8:EC:9C:EB:39:A4:9C:DC:02:4E`
  - `SHA-1` (Current Classical): `18:74:73:8F:06:F6:53:58:30:14:85:6B:D3:C4:49:E9:79:57:02:66`
  - `SHA-1` (Previous): `CA:07:31:AD:26:C3:52:1B:11:4C:35:95:B5:04:56:52:C9:9C:28:0F`
- **Debug Key (`android/app/debug.keystore`):**
  - `SHA-1`: `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`
- **Google OAuth Web Client ID (`webClientId`):** `818952981825-0rcecfahu2vqunp0pjc6ufep70oknq35.apps.googleusercontent.com`
- **Google Cloud Project Requirements:** `Google Auth Platform → Audience` must stay **In production** (`External`), `Data Access` must include `userinfo.email`, `userinfo.profile`, `openid`, and `extradiesel.in` must stay verified in Google Search Console.
