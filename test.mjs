import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzePortfolio,
  buildAuditPackZip,
  buildSingleLeaseIcs,
  calculateLease,
  generateRentRollTemplateXlsx,
  parseRentRollXlsx,
  SAMPLE_PORTFOLIO_12,
  SINGLE_LEASE_FIXTURES,
} from "./dist/index.js";

test("npm package computes CPI-U floor/cap lease and builds RFC 5545 .ics", () => {
  const clinic = SINGLE_LEASE_FIXTURES[1].lease;
  const calc = calculateLease(clinic, "2026-12-17");
  assert.equal(calc.lease.effective_annual_pct, 3.4);
  assert.equal(calc.term_months, 84);
  assert.equal(calc.free_rent_savings, 37200);
  const ics = buildSingleLeaseIcs(calc);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /TRIGGER:-P180D/);
  assert.match(ics, /mikolaj@techrelis\.com/);
});

test("npm package round-trips .xlsx template and builds audit pack ZIP", async () => {
  const xlsx = generateRentRollTemplateXlsx();
  const parsed = await parseRentRollXlsx(xlsx);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.leases.length, 3);

  const portfolio = analyzePortfolio([...SAMPLE_PORTFOLIO_12], "2026-12-17");
  assert.equal(portfolio.summary.total_leases, 12);
  const zip = buildAuditPackZip(portfolio);
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
});
