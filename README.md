# lease-schedule-engine

Zero-dependency JavaScript and TypeScript engine for commercial lease option windows, stepped or CPI-U rent schedules, operational straight-line tables, rollover-risk stacking, and RFC 5545 `.ics` calendar exports.

Built and maintained by **techrelis Sp. z o.o.** as the open-source core of [OptionClock](https://optionclock.techrelis.com?utm_source=github&utm_campaign=exp8_github_lease_engine).

## Install

```bash
npm install lease-schedule-engine
```

## Quick Start

```js
import { calculateLease, buildSingleLeaseIcs } from "lease-schedule-engine";

const result = calculateLease(
  {
    lease_name: "Westside Dental Clinic",
    start_date: "2024-04-01",
    end_date: "2031-03-31",
    monthly_rent: 12400,
    free_rent_months: 3,
    escalation_type: "cpi_u",
    cpi_estimate_pct: 3.4,
    cpi_floor_pct: 2.0,
    cpi_cap_pct: 5.0,
    option_earliest_days: 365,
    option_latest_days: 180,
    cam_audit_days: 90,
  },
  "2026-12-17"
);

console.log(result.milestones);
console.log(result.five_year_schedule);

const ics = buildSingleLeaseIcs(result);
```

## What It Computes

- Exact leap-year-safe UTC `YYYY-MM-DD` option notice windows and CAM audit deadlines.
- Fixed percentage, stepped dollar, and CPI-U floor/cap rent escalations.
- Free-rent abatement and operational straight-line rent planning schedules.
- Present-value ROU asset and lease liability operational planning tables.
- Multi-lease rollover-risk stacking by expiration year.
- RFC 5545 `.ics` calendar files with 180/120/90/60/30-day alerts.
- Zero-dependency CSV and `.xlsx` rent-roll parsing and 4-tab `.xlsx` workbook generation.

## CLI Usage

```bash
npx lease-schedule-engine sample --as-of 2026-12-17
npx lease-schedule-engine analyze ./rent-roll.xlsx
```

## Hosted Watchdog & Google Sheets Add-on

Need automated daily deadline alerts, Slack or Teams escalation webhooks, owner sign-off audit trails, live `.ics` calendar feeds, and Google Sheets sync? Try [OptionClock](https://optionclock.techrelis.com?utm_source=github&utm_campaign=exp8_github_lease_engine).

## Operational Notice & Contact

This package runs rule-based financial and date formulas. It provides operational planning schedules only. It is not CPA/GAAP audit advice or legal counsel under § 2 of the German Legal Services Act (RDG) or Polish law. No AI model alters lease dates or rent schedules.

Maintained by **techrelis Sp. z o.o.**, ul. Wincentego Pola 10/7, 38-200 Jasło, Polska (KRS 0001170930, NIP 6852359083, REGON 541619338, share capital 5 000,00 PLN). Support: mikolaj@techrelis.com.

## Zero-CASA Google Sheets Add-on (`sheets-addon/`)

The `sheets-addon/` folder contains the Apps Script manifest (`appsscript.json`), `Code.gs`, and `Sidebar.html` for bidirectional Google Sheets rent-roll sync using only two non-restricted Google OAuth scopes (`spreadsheets.currentonly` and `script.external_request`). See [`sheets-addon/README.md`](./sheets-addon/README.md) for setup steps.
