# Utility Bill-Mate

Offline-first mobile utility billing calculator and tenant ledger built with **Expo (React Native + TypeScript)**, **`expo-sqlite`**, and **`expo-file-system`**.

## Key Capabilities

- **Flexible Meter Zone Tree (`src/engine/billingEngine.ts`):**
  - Supports **Sub-metered** units (`Current − Previous`), **Remainder / Absorber** units or zones (`Parent − Sum(Sub-meters)`), **Fixed Amount**, and **None**.
  - Supports **nested Floor / Meter Zones** (e.g., an Upper Floor electric meter whose hallway remainder splits only among occupied upper-floor units, while excluding the bottom-floor tenant).
  - Supports **Electric (kWh)** and **Water (m³)** independently per building, including **Landlady Minimum / Deduction (₱)** on utility bills.
  - Adapts automatically as rooms toggle between **Occupied** and **Vacant**, keeping meter reading continuity on the unit rather than the tenant.
- **Offline Storage & Compressed Meter Photos (`src/db/`, `src/services/mediaStorage.ts`):**
  - All data is stored on-device in SQLite with schema versioning (`PRAGMA user_version`).
  - Meter photos are resized and JPEG-compressed (~1200px wide, 72% quality) into persistent `Paths.document/meters/` storage, storing only relative filenames in SQLite.
- **Shareable Statements & Payment Tracking (`src/screens/HistoryScreen.tsx`, `src/engine/receiptFormatter.ts`):**
  - 1-tap copy/share individual utility receipts or combined monthly statements (Rent + Electric + Water) for Messenger/SMS.
  - Mark tenant bills **Paid / Unpaid** and track outstanding balances.
- **1-Tap Backup & Restore (`src/screens/BackupScreen.tsx`):**
  - Export/restore a single `.json` backup via the system share sheet and document picker.
  - Backups embed the SQLite tables **and** the compressed meter photos as base64, so a restore on a new phone keeps photo history intact. Larger photo libraries produce larger backup files.
  - A fresh install ships with the built-in November 2026 data (Main Residence + Other Building templates); **Backup → Restore Default Data** restores it later.

## Commands

```bash
# Typecheck
npm run typecheck

# Run billing engine, mapper, formatter, backup & SQLite repository tests
npm test

# Start Expo dev server
npm start
```

## Build an Installable Android `.apk` (No Play Store Needed)

1. Log in with EAS CLI (run via `npx` to avoid a global install):
   ```bash
   npx eas-cli@latest login
   ```
2. Build the preview `.apk` (configured in `eas.json`):
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```
3. Open the download link / QR code on the Android phone and install the `.apk`.
4. For future JS/UI updates via Expo Updates (already configured):
   ```bash
   npx eas-cli@latest update --channel preview --message "Update billing rules"
   ```
5. Production builds auto-increment `versionCode` / `buildNumber` in `app.json`; commit those changes after each production build.
