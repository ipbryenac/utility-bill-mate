# Utility Bill-Mate — User Guide

Utility Bill-Mate works **100% offline** on your phone. All bills, meter readings, and photos stay saved on your device.

At the bottom of the screen, there are 4 main tabs:

1. **Compute** — Enter this month's main bill and meter readings, and generate tenant bills.
2. **Buildings** — Manage buildings, rooms, tenant names, and occupied/vacant status.
3. **History** — View past monthly bills, send receipts again, and mark tenants as **Paid** or **Unpaid**.
4. **Backup** — Save a backup file of your data or restore it on a new phone.

---

## 1. What's Already Set Up for You

When you first open the app, it is already set to **Dec 2026** for **Main Residence (2-Floor)**, using your **Nov 2026** readings as the starting reference:

- **Upper Unit A (Prince)** — _Occupied_
  - **Electric:** Sub-metered under **Upper Floor Meter** (previous reading: `1699`)
  - **Water:** Shares the remaining water bill after Sir Dan's sub-meter and your landlady share
- **Upper Unit B** — _Vacant_
  - Automatically hidden in **2. Meters** while vacant so you don't have to type anything for it.
- **Bottom Floor (Sir Dan)** — _Occupied_
  - **Electric:** Absorbs the remaining electric bill after the Upper Floor Meter
  - **Water:** Sub-metered (previous reading: `149`)
- **Default Water Settings (Main Residence):**
  - **Landlady Share:** `₱100`
  - **Minimum Charge:** `₱175`

---

## 2. Monthly Billing Workflow (Compute Tab)

You do this **twice per building each month**: once for **Electric**, and once for **Water**.

### Step A — Pick the Building, Month, and Utility

1. At the top, tap your building (e.g., **Main Residence (2-Floor)**).
2. Check the **Month** pill (e.g., `Dec 2026`).
   - To change months, **swipe left or right** on the month/bill area (or use the month arrows).
3. Tap **Electric** or **Water**.

---

### Step B — `1. Main Bill` (Enter the Utility Bill from the Provider)

1. **Total Building Bill (₱):** Enter the total peso amount on your Meralco / Water bill.
2. **Total Building Usage (`kWh` or `m³`):** Enter the total usage shown on the bill.
   - The app automatically computes the rate per `kWh` or `m³` in the top-right badge.
3. _(Optional)_ Tap **Rate, Deduction & Remainder Options** if you need to adjust:
   - **Landlady Deduction (₱)** (already defaults to `₱100` for Water, `₱0` for Electric)
   - **Water Minimum Charge (₱)** (already defaults to `₱175` for Water)
4. Tap **Next: Enter Meter Readings →**.

---

### Step C — `2. Meters` (Enter Current Meter Readings)

You only need to type the **Current** reading—the **Previous** reading is filled in automatically from last month.

- **For Electric (`Main Residence`):**
  1. **Upper Floor Meter:** Enter the current reading on the upper floor meter (previous: `1120`).
  2. **Upper Unit A (Prince):** Tap the **Upper Floor Meter** card to expand/collapse its sub-units if needed, then enter Prince's current sub-meter reading (previous: `1699`).
     - Any difference between the **Upper Floor Meter** and Prince's sub-meter is shown as the **Hallway remainder**.
  3. **Bottom Floor (Sir Dan):** Auto-calculated as the **Absorber** (takes whatever `kWh` remains from the main building bill). No reading needed!
- **For Water (`Main Residence`):**
  1. **Bottom Floor (Sir Dan):** Enter Sir Dan's current water sub-meter reading (previous: `149`).
  2. **Upper Floor (Absorber) / Upper Unit A (Prince):** Auto-calculated from the remaining usage. No reading needed!

#### Helpful Meter Tools

- **Camera icon:** Tap the camera button on any meter card to take a photo (or pick from gallery) of the meter as proof. Tap the thumbnail anytime to zoom/view it.
- **Include in this bill switch:** Turn off if a tenant should be temporarily excluded from a specific month's bill.
- Tap **Next: Review & Save Bills →** when done.

---

### Step D — `3. Bills` (Review, Save, and Send Receipts)

1. Check each tenant's computed **usage** and **amount due (₱)**.
2. Tap **Save Monthly Bill** (or **Update Saved Bill** if editing a saved month).
   - **Important:** Saving locks in the month so next month automatically uses these readings as its **Previous** readings.
3. **Send a Receipt to a Tenant:**
   - Tap **Preview / Share Receipt** (or the share/copy option on a tenant's bill card).
   - Tap **Copy Message** to paste into Messenger/SMS, or **Share to Messenger / SMS** to send directly.

---

## 3. Tracking Payments & Past Bills (History Tab)

1. Open the **History** tab.
2. At the top, you can see **Outstanding Unpaid Utility Bills** (total unpaid across saved bills).
3. Filter by building at the top, or switch between:
   - **By Utility / Cycles:** Expand **Electric** or **Water**, then tap a month to see each tenant's breakdown, photos, and receipt.
   - **Combined Statements:** Shows a tenant's **Electric + Water** together in one monthly statement you can copy or share.
4. **Mark Paid / Unpaid:** Tap a tenant's payment status badge (`Unpaid` / `Paid`) to toggle it as soon as they pay.

---

## 4. Managing Rooms & New Tenants (Buildings Tab)

Use the **Buildings** tab whenever a tenant moves in/out or you add a new unit:

- **When a vacant unit gets a tenant (e.g., Upper Unit B):**
  1. Go to **Buildings** → select **Main Residence (2-Floor)**.
  2. Under **Rooms & Tenants**, tap the **Upper Floor** group to expand it, then tap **Upper Unit B**.
  3. Enter the new tenant's name, switch status from **Vacant** to **Occupied**, and save.
  4. It will now automatically appear in **Compute → 2. Meters**.
- **Adding a new unit or building:**
  - Tap **+ Building** at the top right to add a new property.
  - Tap **+ Add Room** inside a building to add another unit.
- **Editing default Water shares:**
  - Inside the building summary card, you can update **Default Water Landlady Share (₱)** and **Default Water Minimum Charge (₱)**.

---

## 5. Keeping Your Data Safe (Backup Tab)

Because everything is stored offline on your phone:

1. Open the **Backup** tab once a month (or before changing phones).
2. Tap **Create Backup File** and send the file to yourself via **Messenger, Email, or Google Drive / Files**.
3. If you ever switch phones or reinstall the app, tap **Restore From a Backup File** and select that saved file—all buildings, history, readings, and meter photos come back.
4. If phone storage gets full later on, tap **Delete Photos Older Than 12 Months**—this removes old meter photos while keeping all bill amounts and meter numbers intact.

---

## Quick Monthly Checklist

1. **Compute** → Select building & month → **Electric** → Enter **1. Main Bill** → Enter **2. Meters** → **3. Bills** → **Save**.
2. Switch to **Water** → Enter **1. Main Bill** → Enter **2. Meters** → **3. Bills** → **Save**.
3. Send receipts via **Share to Messenger / SMS**.
4. Mark tenants **Paid** in **History** as payments arrive.

---

## Testing inputs

First: Enable the 3rd Tenant
Go to Buildings → Main Residence (2-Floor) → Rooms & Tenants.
Expand Upper Floor, tap Upper Unit B, switch it from Vacant to Occupied (and give them a name if you'd like), then save.

1. Dec 2026 — Electric

1. Main Bill

Total Building Bill (₱): 4125
Total Building Usage (kWh): 275

2. Meters

Upper Floor Meter: Previous 0 → Enter Current: 70 (70 kWh total)
Upper Unit A (Prince): Previous 1699 → Enter Current: 1743 (44 kWh)
Upper Unit B: Previous 0 → Enter Current: 22 (22 kWh)
Bottom Floor (Sir Dan): Auto-calculated (no input needed)

3. Bills (Expected Results)

Rate: ₱15.0000 / kWh
Hallway Remainder: 4 kWh (split equally: 2 kWh each to Prince & Upper Unit B)
Upper Unit A (Prince): 44 + 2 shared = 46 kWh → ₱690.00
Upper Unit B: 22 + 2 shared = 24 kWh → ₱360.00
Bottom Floor (Sir Dan): 205 kWh → ₱3,075.00
Reconciliation Diff: ₱0.00 (690 + 360 + 3,075 = ₱4,125.00) 2. Dec 2026 — Water

1. Main Bill

Total Building Bill (₱): 640
Total Building Usage (m³): 30
Landlady Deduction (₱): leave at default (100)
Water Minimum Charge (₱): leave at default (175)

2. Meters

Bottom Floor (Sir Dan): Previous 149 → Enter Current: 163 (14 m³)
Upper Unit A & Upper Unit B: Auto-calculated (no input needed)

3. Bills (Expected Results)

Rate: ₱21.3333 / m³
Net Billable to Tenants: ₱540.00 (₱640 − ₱100 Landlady Share)
Upper Unit A (Prince): 8 m³ (− ₱87.50 min + ₱25.00 min share) → ₱108.17
Upper Unit B: 8 m³ (− ₱87.50 min + ₱25.00 min share) → ₱108.17
Bottom Floor (Sir Dan): 14 m³ (+ ₱25.00 min share) → ₱323.67
Reconciliation Diff: -₱0.01 (108.17 + 108.17 + 323.67 = ₱540.01)
