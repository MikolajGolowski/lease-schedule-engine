import { generateAuditWorkbookXlsx } from "./csv-xlsx.js";
import { buildIcsCalendar } from "./ics.js";
import {
  NON_CPA_DISCLAIMER,
                               
                          
} from "./types.js";
import { buildZip } from "./zip.js";

function escHtml(s        )         {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtUsd(amount        )         {
  return "$" + Math.round(amount).toLocaleString("en-US");
}

function fmtCompactUsd(amount        )         {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000)}k`;
  return `$${Math.round(amount)}`;
}

/**
 * Inline Swiss-ledger SVG Rollover-Risk Stacking Chart matching DESIGN_SPEC.md §2:
 * viewBox 0 0 560 190, hairline horizontal gridlines, deep forest green (#14532D) normal bars,
 * urgent red (#991B1B) when >= 25% of portfolio annual rent expires in one year, direct inline labels.
 */
export function renderRolloverSvg(buckets                      )         {
  if (buckets.length === 0) {
    return `<svg role="img" aria-label="No rollover expiration data" viewBox="0 0 560 120" width="100%" xmlns="http://www.w3.org/2000/svg"><title>No rollover data</title><text x="20" y="64" fill="#4b5563" font-family="monospace" font-size="12">No lease expirations to chart.</text></svg>`;
  }

  const width = 560;
  const height = 190;
  const padLeft = 16;
  const padRight = 16;
  const padTop = 30;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxRent = Math.max(1, ...buckets.map((b) => b.expiring_annual_rent));
  const count = buckets.length;
  const slotW = chartW / count;
  const barW = Math.min(54, Math.max(20, slotW * 0.56));

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((frac) => {
      const y = (padTop + chartH * (1 - frac)).toFixed(1);
      return `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#e5e7eb" stroke-width="1" />`;
    })
    .join("");

  const bars = buckets
    .map((b, i) => {
      const cx = padLeft + slotW * i + slotW / 2;
      const barH = Math.max(4, (b.expiring_annual_rent / maxRent) * chartH);
      const x = (cx - barW / 2).toFixed(1);
      const y = (padTop + chartH - barH).toFixed(1);
      const fill = b.high_concentration ? "#991b1b" : "#14532d";
      const labelY = Math.max(12, padTop + chartH - barH - 6).toFixed(1);
      const subLabel = `${b.expiring_leases}L · ${Math.round(b.pct_of_portfolio_rent)}%`;

      return [
        `<rect x="${x}" y="${y}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2" fill="${fill}" />`,
        `<text x="${cx.toFixed(1)}" y="${labelY}" text-anchor="middle" fill="#111315" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="600">${escHtml(fmtCompactUsd(b.expiring_annual_rent))}</text>`,
        `<text x="${cx.toFixed(1)}" y="${height - 18}" text-anchor="middle" fill="#111315" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600">${b.year}</text>`,
        `<text x="${cx.toFixed(1)}" y="${height - 5}" text-anchor="middle" fill="#4b5563" font-family="IBM Plex Mono, monospace" font-size="9">${escHtml(subLabel)}</text>`,
      ].join("");
    })
    .join("");

  const summaryDesc = buckets
    .map((b) => `${b.year}: ${b.expiring_leases} leases, ${fmtUsd(b.expiring_annual_rent)} (${b.pct_of_portfolio_rent}%)`)
    .join("; ");

  return `<svg role="img" aria-label="Commercial lease rollover risk by expiration year" viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg"><title>Commercial lease rollover risk by expiration year</title><desc>${escHtml(summaryDesc)}</desc>${gridLines}<line x1="${padLeft}" y1="${padTop + chartH}" x2="${width - padRight}" y2="${padTop + chartH}" stroke="#94a3b8" stroke-width="1" />${bars}</svg>`;
}

/**
 * Self-contained A4 print-ready HTML ledger (`rollover-risk-report.html`) per DESIGN_SPEC.md §3.
 */
export function renderAuditReportHtml(portfolio                         )         {
  const svg = renderRolloverSvg(portfolio.rollover_stacking);
  const rolloverRows = portfolio.rollover_stacking
    .map(
      (b) => `<tr>
        <td class="mono">${b.year}</td>
        <td class="mono num">${b.expiring_leases}</td>
        <td class="mono num">${escHtml(fmtUsd(b.expiring_annual_rent))}</td>
        <td class="mono num">${b.pct_of_portfolio_rent.toFixed(1)}%</td>
        <td><span class="tag ${b.high_concentration ? "tag-urgent" : "tag-sched"}">${b.high_concentration ? "CONCENTRATION >= 25%" : "NORMAL"}</span></td>
        <td>${escHtml(b.lease_names.join(", "))}</td>
      </tr>`
    )
    .join("");

  const deadlineRows = portfolio.all_deadlines
    .slice(0, 60)
    .map((m) => {
      const cls =
        m.status === "OPEN NOW"
          ? "tag-urgent"
          : m.status === "DUE < 90D"
            ? "tag-warn"
            : m.status === "EXPIRED"
              ? "tag-neutral"
              : "tag-sched";
      return `<tr>
        <td>${escHtml(m.lease_name)}</td>
        <td>${escHtml(m.label)}</td>
        <td class="mono">${escHtml(m.date)}</td>
        <td class="mono num">${m.days_left}d</td>
        <td><span class="tag ${cls}">${escHtml(m.status)}</span></td>
        <td>${escHtml(m.owner_name)}</td>
      </tr>`;
    })
    .join("");

  const camRows = portfolio.cam_matrix
    .map(
      (c) => `<tr>
        <td>${escHtml(c.lease_name)}</td>
        <td class="mono num">${c.cam_audit_days}d</td>
        <td class="mono num">${escHtml(fmtUsd(c.annual_cam_estimate))}</td>
        <td class="mono">${escHtml(c.next_cam_deadline)}</td>
        <td class="mono num">${c.days_left}d</td>
        <td>${escHtml(c.owner_name)}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OptionClock Portfolio Rollover &amp; Escalation Audit Report (${escHtml(portfolio.as_of_date)})</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #ffffff; color: #111315; font-size: 13px; line-height: 1.5; margin: 0 auto; max-width: 920px; padding: 24px; }
    h1 { font-size: 22px; margin: 0 0 6px; letter-spacing: -0.02em; }
    h2 { font-size: 15px; margin: 24px 0 10px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }
    .meta { color: #4b5563; font-size: 12px; margin: 0 0 16px; }
    .notice { background: #fafaf8; border: 1px solid #e5e7eb; border-left: 3px solid #14532d; padding: 10px 12px; font-size: 11.5px; color: #374151; margin: 12px 0 20px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0; break-inside: avoid; }
    .kpi { border: 1px solid #e5e7eb; padding: 10px 12px; border-radius: 4px; }
    .kpi-label { font-size: 11px; color: #4b5563; }
    .kpi-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 16px; font-weight: 600; margin-top: 4px; }
    .chart-box { border: 1px solid #e5e7eb; padding: 14px; border-radius: 4px; break-inside: avoid; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 12px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f4f4f0; font-weight: 600; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .num { text-align: right; }
    .tag { display: inline-block; font-family: ui-monospace, monospace; font-size: 10.5px; font-weight: 600; padding: 2px 6px; border-radius: 3px; border: 1px solid; white-space: nowrap; }
    .tag-urgent { color: #991b1b; background: #fef2f2; border-color: #fecaca; border-left-width: 3px; }
    .tag-warn { color: #854d0e; background: #fefce8; border-color: #fde68a; border-left-width: 3px; }
    .tag-sched { color: #1e3a5f; background: #eff6ff; border-color: #bfdbfe; }
    .tag-neutral { color: #374151; background: #f3f4f6; border-color: #d1d5db; }
    footer { margin-top: 28px; border-top: 1px solid #e5e7eb; padding-top: 12px; font-size: 11px; color: #4b5563; }
    section { break-inside: avoid; }
  </style>
</head>
<body>
  <header>
    <h1>OptionClock Portfolio Rollover &amp; Escalation Audit Report</h1>
    <p class="meta">Generated on ${escHtml(portfolio.as_of_date)} (UTC) · ${portfolio.summary.total_leases} commercial leases · techrelis Sp. z o.o. (<!--email_off-->mikolaj@techrelis.com<!--/email_off-->)</p>
    <div class="notice">${escHtml(NON_CPA_DISCLAIMER)}</div>
  </header>

  <section class="kpis">
    <div class="kpi"><div class="kpi-label">Active Leases</div><div class="kpi-val">${portfolio.summary.active_leases}</div></div>
    <div class="kpi"><div class="kpi-label">Annual Base Rent</div><div class="kpi-val">${escHtml(fmtUsd(portfolio.summary.total_annual_base_rent))}</div></div>
    <div class="kpi"><div class="kpi-label">Expiring &lt;= 24 Mo</div><div class="kpi-val">${portfolio.summary.expiring_within_24_months} (${escHtml(fmtCompactUsd(portfolio.summary.expiring_24m_annual_rent))})</div></div>
    <div class="kpi"><div class="kpi-label">Open Option Windows</div><div class="kpi-val">${portfolio.summary.open_option_windows}</div></div>
  </section>

  <section class="chart-box">
    <h2>Rollover-Risk Stacking by Expiration Year</h2>
    ${svg}
  </section>

  <section>
    <h2>Annual Rollover Concentration Table</h2>
    <table>
      <thead><tr><th>Year</th><th class="num">Leases</th><th class="num">Annual Rent</th><th class="num">Share</th><th>Status</th><th>Properties</th></tr></thead>
      <tbody>${rolloverRows}</tbody>
    </table>
  </section>

  <section>
    <h2>Critical-Date &amp; Option Cutoff Ledger</h2>
    <table>
      <thead><tr><th>Property</th><th>Milestone</th><th>Due Date</th><th class="num">Days Left</th><th>Status</th><th>Owner</th></tr></thead>
      <tbody>${deadlineRows}</tbody>
    </table>
  </section>

  <section>
    <h2>CAM Reconciliation Audit Matrix</h2>
    <table>
      <thead><tr><th>Property</th><th class="num">Audit Window</th><th class="num">Est. Annual CAM</th><th>Next Deadline</th><th class="num">Days Left</th><th>Owner</th></tr></thead>
      <tbody>${camRows}</tbody>
    </table>
  </section>

  <footer>
    <p><strong>techrelis Sp. z o.o.</strong> · ul. Wincentego Pola 10/7, 38-200 Jasło, Polska · KRS 0001170930 · NIP 6852359083 · REGON 541619338 · Share capital 5 000,00 PLN · Support: <!--email_off-->mikolaj@techrelis.com<!--/email_off--></p>
    <p>${escHtml(NON_CPA_DISCLAIMER)}</p>
  </footer>
</body>
</html>`;
}

/**
 * Builds the complete in-memory optionclock-audit-pack.zip (Zero R2, < 5ms CPU):
 * 1. rollover-risk-report.html
 * 2. lease-schedules-5yr.xlsx
 * 3. portfolio-deadlines.ics
 */
export function buildAuditPackZip(portfolio                         )             {
  const reportHtml = renderAuditReportHtml(portfolio);
  const workbookXlsx = generateAuditWorkbookXlsx(portfolio);
  const calendarIcs = buildIcsCalendar(portfolio.leases, {
    calendarName: "OptionClock Portfolio Deadlines",
  });

  return buildZip([
    { name: "rollover-risk-report.html", data: reportHtml },
    { name: "lease-schedules-5yr.xlsx", data: workbookXlsx },
    { name: "portfolio-deadlines.ics", data: calendarIcs },
  ]);
}
