# Google Sheet write-back: setup (about 5 minutes, one time)

The app's Worker has no Google login. An Apps Script web app bound to the sheet does the writing.
The Worker sends it the data plus a shared secret.

1. Open the sheet: https://docs.google.com/spreadsheets/d/1m-EIDom-CJd8ZYCXPC5pt_K18Za7b3aiHI9DDH2LpQ8
2. Menu **Extensions → Apps Script**. A new tab opens with an empty `Code.gs`.
3. Delete everything in `Code.gs`, paste the whole of `Code.gs` from this folder, and click the **Save** (disk) icon.
4. Click the **gear (Project Settings)** on the left → **Script Properties → Add script property**:
   - Property: `SHEET_WEBHOOK_SECRET`
   - Value: the value of `SHEET_WEBHOOK_SECRET` from `/workspace/b2b-plan-secrets/.env` (the same value is stored on the Worker)
   - **Save script properties**.
5. Top right: **Deploy → New deployment** → click the gear next to "Select type" → **Web app**.
   - Description: `B2B Plan write-back`
   - Execute as: **Me**
   - Who has access: **Anyone** (the shared secret protects it; "Anyone" is needed because the Worker is not signed in to Google)
   - **Deploy** → **Authorize access** → pick your Google account → if you see "Google hasn't verified this app", click **Advanced → Go to … (unsafe)** → **Allow**.
6. Copy the **Web app URL** (ends in `/exec`) and send it to the assistant. It is stored on the Worker as `SHEET_WEBHOOK_URL`.

After that, the Worker pushes to the sheet automatically after each Garmin sync, each Lyfta sync and each meal you save.
What gets written:
- **Daily Tracker**: row found by date. Columns C–J (activity, duration, distance, pace, HR, TE, load) and K–R (recovery) are filled only when the cell is empty, so hand-written entries stay. S (Done vs plan) is filled when empty. T (Coach note) gets a "Plan check: …" line added under any existing note. Formula columns B, U, V, W are never touched.
- **Food Log**: new meals are appended. If the same date + time + meal is already there, the foods, kcal, protein, carbs, fat, confidence and note are updated in that row.
