# OptionClock Google Sheets Add-on (Zero-CASA)

Sync your commercial rent roll between Google Sheets and OptionClock Live Watchdog using non-restricted Google OAuth scopes.

Live service: https://optionclock.techrelis.com

## Zero-CASA OAuth Scope Design

`appsscript.json` requests only two non-restricted scopes:

- `https://www.googleapis.com/auth/spreadsheets.currentonly` — Reads and updates only the spreadsheet where the user opens the add-on.
- `https://www.googleapis.com/auth/script.external_request` — Sends lease rows to `https://optionclock.techrelis.com/v1/sheets/sync` using your workspace `OC_API_KEY`.

The add-on does not request `drive`, `gmail`, `calendar`, or broad `spreadsheets` access.

## Files Included

- `appsscript.json` — Google Apps Script manifest with restricted URL fetch whitelist (`https://optionclock.techrelis.com/`).
- `Code.gs` — Menu registration, document-scoped key storage, sample header insertion, and bidirectional push/pull sync.
- `Sidebar.html` — 300px sidebar UI matching OptionClock visual design.

## Setup in Google Apps Script

1. Open your commercial rent-roll spreadsheet in Google Sheets.
2. Open **Extensions -> Apps Script** and copy `appsscript.json`, `Code.gs`, and `Sidebar.html`.
3. Reload the spreadsheet and open **OptionClock -> Open Watchdog Sidebar**.
4. Paste your `OC_API_KEY` from your OptionClock workspace and click **Save Key**.
5. Click **Push Active Sheet to Watchdog** or **Pull Watchdog Dates to Sheet**.

## Operational Notice & Contact

OptionClock runs rule-based financial and date formulas on techrelis edge. It is not CPA/GAAP audit advice or legal counsel under § 2 of the German Legal Services Act (RDG) or Polish law. No AI model alters lease dates or rent schedules.

Operated by **techrelis Sp. z o.o.**, ul. Wincentego Pola 10/7, 38-200 Jasło, Polska (KRS 0001170930, NIP 6852359083, REGON 541619338, share capital 5 000,00 PLN). Support: mikolaj@techrelis.com.
