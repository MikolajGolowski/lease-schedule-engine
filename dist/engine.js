import {
  addDays,
  addMonths,
  diffDays,
  isValidIsoDate,
  leaseTermMonths,
  parseIsoDate,
  todayUtcIso,
} from "./dates.js";
import {
  NON_CPA_DISCLAIMER,
                    
                         
                      
                              
                  
                       
                       
                               
                          
                        
                       
                         
} from "./types.js";

function round2(n        )         {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function clamp(value        , min        , max        )         {
  return Math.min(max, Math.max(min, value));
}

function slugId(name        , index = 0)         {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return base ? `${base}-${index + 1}` : `lease-${index + 1}`;
}

export function normalizeSteppedSchedule(
  entries                                ,
  baseMonthlyRent        
)                                                      {
  const normalized                                                      = [];
  if (Array.isArray(entries)) {
    for (const item of entries) {
      if (!item || typeof item !== "object") continue;
      const rent = Number(item.monthly_rent);
      if (!Number.isFinite(rent) || rent < 0 || rent > 50_000_000) continue;
      let fromMonth = 1;
      if (typeof item.from_month === "number" && Number.isFinite(item.from_month) && item.from_month >= 1) {
        fromMonth = Math.trunc(item.from_month);
      } else if (typeof item.start_year === "number" && Number.isFinite(item.start_year) && item.start_year >= 1) {
        fromMonth = (Math.trunc(item.start_year) - 1) * 12 + 1;
      }
      normalized.push({ from_month: fromMonth, monthly_rent: round2(rent) });
    }
  }
  if (!normalized.some((s) => s.from_month === 1)) {
    normalized.push({ from_month: 1, monthly_rent: round2(baseMonthlyRent) });
  }
  // Deduplicate same from_month keeping the last entry, then sort ascending.
  const byMonth = new Map                ();
  for (const s of normalized) {
    byMonth.set(s.from_month, s.monthly_rent);
  }
  return Array.from(byMonth.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([from_month, monthly_rent]) => ({ from_month, monthly_rent }));
}

export function validateLeaseInput(raw         , rowIndex         )   
              
                          
                            
  {
  const issues                    = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      issues: [{ field: "lease", message: "Lease payload must be a JSON object.", row: rowIndex }],
    };
  }
  const input = raw                           ;

  const leaseName = typeof input.lease_name === "string" ? input.lease_name.trim() : "";
  if (!leaseName || leaseName.length > 140) {
    issues.push({
      field: "lease_name",
      message: "Property or lease name is required (1 to 140 characters).",
      row: rowIndex,
    });
  }

  const startDate = typeof input.start_date === "string" ? input.start_date.trim() : "";
  const endDate = typeof input.end_date === "string" ? input.end_date.trim() : "";
  if (!isValidIsoDate(startDate)) {
    issues.push({
      field: "start_date",
      message: "Commencement date must be a valid YYYY-MM-DD calendar date.",
      row: rowIndex,
    });
  }
  if (!isValidIsoDate(endDate)) {
    issues.push({
      field: "end_date",
      message: "Expiration date must be a valid YYYY-MM-DD calendar date.",
      row: rowIndex,
    });
  }
  if (isValidIsoDate(startDate) && isValidIsoDate(endDate)) {
    const days = diffDays(startDate, endDate);
    if (days < 27) {
      issues.push({
        field: "end_date",
        message: "Expiration date must be at least 1 month after commencement date.",
        row: rowIndex,
      });
    } else if (days > 365 * 40) {
      issues.push({
        field: "end_date",
        message: "Lease term cannot exceed 40 years.",
        row: rowIndex,
      });
    }
  }

  const monthlyRent = Number(input.monthly_rent);
  if (!Number.isFinite(monthlyRent) || monthlyRent <= 0 || monthlyRent > 50_000_000) {
    issues.push({
      field: "monthly_rent",
      message: "Monthly base rent must be a positive number up to 50,000,000.",
      row: rowIndex,
    });
  }

  const freeRentMonths = input.free_rent_months === undefined || input.free_rent_months === ""
    ? 0
    : Number(input.free_rent_months);
  if (!Number.isFinite(freeRentMonths) || freeRentMonths < 0 || freeRentMonths > 36) {
    issues.push({
      field: "free_rent_months",
      message: "Free-rent months must be between 0 and 36.",
      row: rowIndex,
    });
  }

  const rawEsc = typeof input.escalation_type === "string" ? input.escalation_type.trim().toLowerCase() : "fixed_pct";
  const escType                 =
    rawEsc === "stepped" || rawEsc === "cpi_u" || rawEsc === "fixed_pct"
      ? rawEsc
      : "fixed_pct";
  if (rawEsc && rawEsc !== "fixed_pct" && rawEsc !== "stepped" && rawEsc !== "cpi_u") {
    issues.push({
      field: "escalation_type",
      message: "Escalation type must be fixed_pct, stepped, or cpi_u.",
      row: rowIndex,
    });
  }

  const annualEscPct = input.annual_escalation_pct === undefined || input.annual_escalation_pct === ""
    ? 3.0
    : Number(input.annual_escalation_pct);
  if (!Number.isFinite(annualEscPct) || annualEscPct < 0 || annualEscPct > 25) {
    issues.push({
      field: "annual_escalation_pct",
      message: "Annual escalation percentage must be between 0% and 25%.",
      row: rowIndex,
    });
  }

  const cpiEstimate = input.cpi_estimate_pct === undefined || input.cpi_estimate_pct === ""
    ? 3.2
    : Number(input.cpi_estimate_pct);
  const cpiFloor = input.cpi_floor_pct === undefined || input.cpi_floor_pct === ""
    ? 2.0
    : Number(input.cpi_floor_pct);
  const cpiCap = input.cpi_cap_pct === undefined || input.cpi_cap_pct === ""
    ? 5.0
    : Number(input.cpi_cap_pct);
  if (
    !Number.isFinite(cpiEstimate) ||
    !Number.isFinite(cpiFloor) ||
    !Number.isFinite(cpiCap) ||
    cpiFloor < 0 ||
    cpiCap > 25 ||
    cpiFloor > cpiCap
  ) {
    issues.push({
      field: "cpi_floor_pct",
      message: "CPI-U floor must be >= 0%, cap <= 25%, and floor <= cap.",
      row: rowIndex,
    });
  }

  const earliestDays = input.option_earliest_days === undefined || input.option_earliest_days === ""
    ? 270
    : Math.trunc(Number(input.option_earliest_days));
  const latestDays = input.option_latest_days === undefined || input.option_latest_days === ""
    ? 180
    : Math.trunc(Number(input.option_latest_days));
  if (
    !Number.isFinite(earliestDays) ||
    !Number.isFinite(latestDays) ||
    earliestDays < 0 ||
    latestDays < 0 ||
    earliestDays > 1095 ||
    latestDays > 1095
  ) {
    issues.push({
      field: "option_earliest_days",
      message: "Option notice window days must be between 0 and 1095.",
      row: rowIndex,
    });
  } else if (earliestDays > 0 && latestDays > earliestDays) {
    issues.push({
      field: "option_latest_days",
      message: "Latest option notice cutoff days cannot exceed earliest notice days.",
      row: rowIndex,
    });
  }

  const camAuditDays = input.cam_audit_days === undefined || input.cam_audit_days === ""
    ? 90
    : Math.trunc(Number(input.cam_audit_days));
  if (!Number.isFinite(camAuditDays) || camAuditDays < 0 || camAuditDays > 365) {
    issues.push({
      field: "cam_audit_days",
      message: "CAM reconciliation audit window must be between 0 and 365 days.",
      row: rowIndex,
    });
  }

  const discountRate = input.discount_rate_pct === undefined || input.discount_rate_pct === ""
    ? 6.0
    : Number(input.discount_rate_pct);
  if (!Number.isFinite(discountRate) || discountRate < 0 || discountRate > 30) {
    issues.push({
      field: "discount_rate_pct",
      message: "Discount rate must be between 0% and 30%.",
      row: rowIndex,
    });
  }

  const annualCam = input.annual_cam_estimate === undefined || input.annual_cam_estimate === ""
    ? 0
    : Number(input.annual_cam_estimate);
  if (!Number.isFinite(annualCam) || annualCam < 0 || annualCam > 10_000_000) {
    issues.push({
      field: "annual_cam_estimate",
      message: "Annual CAM estimate must be between 0 and 10,000,000.",
      row: rowIndex,
    });
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const effectiveAnnualPct =
    escType === "cpi_u"
      ? round2(clamp(cpiEstimate, cpiFloor, cpiCap))
      : escType === "fixed_pct"
        ? round2(annualEscPct)
        : 0;

  const steppedSchedule = normalizeSteppedSchedule(
    input.stepped_schedule                                  ,
    monthlyRent
  );

  const optionPeriods = input.option_periods === undefined || input.option_periods === ""
    ? (earliestDays > 0 ? 1 : 0)
    : clamp(Math.trunc(Number(input.option_periods) || 0), 0, 5);
  const optionTermYears = input.option_term_years === undefined || input.option_term_years === ""
    ? 5
    : clamp(Math.trunc(Number(input.option_term_years) || 5), 1, 20);

  const leaseIdRaw = typeof input.lease_id === "string" && input.lease_id.trim()
    ? input.lease_id.trim().slice(0, 64)
    : slugId(leaseName, rowIndex ?? 0);

  const normalized                  = {
    lease_id: leaseIdRaw,
    lease_name: leaseName,
    landlord: typeof input.landlord === "string" ? input.landlord.trim().slice(0, 120) : undefined,
    location: typeof input.location === "string" ? input.location.trim().slice(0, 120) : undefined,
    start_date: startDate,
    end_date: endDate,
    monthly_rent: round2(monthlyRent),
    free_rent_months: Math.trunc(freeRentMonths),
    escalation_type: escType,
    annual_escalation_pct: round2(annualEscPct),
    cpi_estimate_pct: round2(cpiEstimate),
    cpi_floor_pct: round2(cpiFloor),
    cpi_cap_pct: round2(cpiCap),
    effective_annual_pct: effectiveAnnualPct,
    stepped_schedule: steppedSchedule,
    option_earliest_days: earliestDays,
    option_latest_days: latestDays,
    option_periods: optionPeriods,
    option_term_years: optionTermYears,
    cam_audit_days: camAuditDays,
    annual_cam_estimate: round2(annualCam),
    discount_rate_pct: round2(discountRate),
    owner_name: typeof input.owner_name === "string" && input.owner_name.trim()
      ? input.owner_name.trim().slice(0, 80)
      : "Unassigned Owner",
    notes: typeof input.notes === "string" ? input.notes.trim().slice(0, 400) : undefined,
  };

  return { ok: true, lease: normalized, issues: [] };
}

/**
 * Returns contractual monthly rent for 1-based month index (before free-rent abatement).
 */
export function contractualMonthlyRent(lease                 , monthIndex1        )         {
  const yearIdx = Math.floor((monthIndex1 - 1) / 12);
  if (lease.escalation_type === "stepped") {
    let activeRent = lease.monthly_rent;
    for (const step of lease.stepped_schedule) {
      if (step.from_month <= monthIndex1) {
        activeRent = step.monthly_rent;
      } else {
        break;
      }
    }
    return round2(activeRent);
  }
  const rate = lease.effective_annual_pct / 100;
  return round2(lease.monthly_rent * Math.pow(1 + rate, yearIdx));
}

function classifyStandardStatus(daysLeft        )                  {
  if (daysLeft < 0) return "EXPIRED";
  if (daysLeft <= 30) return "OPEN NOW";
  if (daysLeft <= 90) return "DUE < 90D";
  return "SCHEDULED";
}

function computeNextCamDeadline(lease                 , asOfDate        )         {
  const asOf = parseIsoDate(asOfDate) ;
  const start = parseIsoDate(lease.start_date) ;
  const end = parseIsoDate(lease.end_date) ;

  // Check prior calendar year's reconciliation deadline first, then current year, then lease end year.
  const candidateYears = [asOf.year - 1, asOf.year, asOf.year + 1];
  for (const yr of candidateYears) {
    if (yr < start.year) continue;
    if (yr > end.year) break;
    const deadline = addDays(`${yr}-12-31`, lease.cam_audit_days);
    if (diffDays(asOfDate, deadline) >= 0) {
      return deadline;
    }
  }
  // If lease already ended and all CAM windows passed, return final lease year CAM deadline.
  return addDays(`${end.year}-12-31`, lease.cam_audit_days);
}

function computeNextRentStepUp(
  lease                 ,
  termMonths        ,
  asOfDate        
)                                                              {
  if (lease.escalation_type === "stepped") {
    for (let i = 0; i < lease.stepped_schedule.length; i += 1) {
      const step = lease.stepped_schedule[i];
      if (step.from_month <= 1 || step.from_month > termMonths) continue;
      const stepDate = addMonths(lease.start_date, step.from_month - 1);
      if (diffDays(asOfDate, stepDate) >= 0) {
        const prevRent = i > 0 ? lease.stepped_schedule[i - 1].monthly_rent : lease.monthly_rent;
        return { date: stepDate, nextRent: step.monthly_rent, prevRent };
      }
    }
    // Fallback to last step if all passed
    const last = lease.stepped_schedule[lease.stepped_schedule.length - 1];
    if (last && last.from_month > 1 && last.from_month <= termMonths) {
      return {
        date: addMonths(lease.start_date, last.from_month - 1),
        nextRent: last.monthly_rent,
        prevRent: lease.monthly_rent,
      };
    }
    return null;
  }

  if (lease.effective_annual_pct <= 0) return null;
  const totalYears = Math.ceil(termMonths / 12);
  for (let yr = 1; yr < totalYears; yr += 1) {
    const stepDate = addMonths(lease.start_date, yr * 12);
    if (diffDays(stepDate, lease.end_date) <= 0) break;
    if (diffDays(asOfDate, stepDate) >= 0) {
      const prevRent = contractualMonthlyRent(lease, yr * 12);
      const nextRent = contractualMonthlyRent(lease, yr * 12 + 1);
      return { date: stepDate, nextRent, prevRent };
    }
  }
  if (totalYears >= 2) {
    const lastYr = totalYears - 1;
    return {
      date: addMonths(lease.start_date, lastYr * 12),
      nextRent: contractualMonthlyRent(lease, lastYr * 12 + 1),
      prevRent: contractualMonthlyRent(lease, lastYr * 12),
    };
  }
  return null;
}

export function calculateLease(
  input                              ,
  asOfDate = todayUtcIso()
)                         {
  const validated = validateLeaseInput(input);
  if (!validated.ok || !validated.lease) {
    throw new Error(validated.issues.map((i) => `${i.field}: ${i.message}`).join("; "));
  }
  const lease = validated.lease;
  const refDate = isValidIsoDate(asOfDate) ? asOfDate : todayUtcIso();

  const termDays = diffDays(lease.start_date, lease.end_date) + 1;
  const termMonths = leaseTermMonths(lease.start_date, lease.end_date);
  const clampedFreeMonths = Math.min(lease.free_rent_months, termMonths);

  // 1. Monthly cash rent schedule across entire lease term
  const monthlyCash           = [];
  const monthlyContractual           = [];
  let totalCashRent = 0;
  let freeRentSavings = 0;

  for (let m = 1; m <= termMonths; m += 1) {
    const base = contractualMonthlyRent(lease, m);
    monthlyContractual.push(base);
    const cash = m <= clampedFreeMonths ? 0 : base;
    if (m <= clampedFreeMonths) {
      freeRentSavings += base;
    }
    monthlyCash.push(cash);
    totalCashRent += cash;
  }

  totalCashRent = round2(totalCashRent);
  freeRentSavings = round2(freeRentSavings);
  const monthlyStraightLine = round2(totalCashRent / termMonths);

  // 2. Operational Present-Value Lease Liability & ROU Asset amortization (monthly)
  const monthlyDiscountRate = (lease.discount_rate_pct / 100) / 12;
  let initialPv = 0;
  for (let m = 1; m <= termMonths; m += 1) {
    const cf = monthlyCash[m - 1];
    initialPv += monthlyDiscountRate > 0 ? cf / Math.pow(1 + monthlyDiscountRate, m) : cf;
  }
  initialPv = round2(initialPv);
  const initialRou = initialPv;

  // Step through each month and aggregate into lease years (12-month blocks)
  const yearlySchedule                      = [];
  let liability = initialPv;
  let rou = initialRou;
  let cumulativeCash = 0;

  const totalYears = Math.ceil(termMonths / 12);
  for (let y = 0; y < totalYears; y += 1) {
    const mStart = y * 12 + 1;
    const mEnd = Math.min(termMonths, (y + 1) * 12);
    const monthsInYear = mEnd - mStart + 1;
    const periodStart = addMonths(lease.start_date, y * 12);
    const nextPeriodStart = addMonths(lease.start_date, (y + 1) * 12);
    const computedEnd = addDays(nextPeriodStart, -1);
    const periodEnd = diffDays(computedEnd, lease.end_date) < 0 ? lease.end_date : computedEnd;

    let annualCash = 0;
    let annualStraight = 0;
    let repMonthly = 0;

    for (let m = mStart; m <= mEnd; m += 1) {
      const cash = monthlyCash[m - 1];
      annualCash += cash;
      repMonthly = monthlyContractual[m - 1];
      const sl = m === termMonths
        ? round2(totalCashRent - monthlyStraightLine * (termMonths - 1))
        : monthlyStraightLine;
      annualStraight += sl;

      const interest = liability * monthlyDiscountRate;
      const principalReduction = cash - interest;
      liability = Math.max(0, liability - principalReduction);
      // Operating lease ROU amortization = straight-line expense - interest accretion
      const rouAmort = sl - interest;
      rou = Math.max(0, rou - rouAmort);
    }

    if (y === totalYears - 1) {
      // Eliminate tiny floating rounding dust at lease end
      if (liability < 1) liability = 0;
      if (rou < 1) rou = 0;
    }

    annualCash = round2(annualCash);
    annualStraight = round2(annualStraight);
    cumulativeCash = round2(cumulativeCash + annualCash);

    yearlySchedule.push({
      lease_year: y + 1,
      period_start: periodStart,
      period_end: periodEnd,
      months_in_year: monthsInYear,
      monthly_cash_rent: round2(repMonthly),
      annual_cash_rent: annualCash,
      annual_straight_line_rent: annualStraight,
      deferred_rent_delta: round2(annualStraight - annualCash),
      cumulative_cash_rent: cumulativeCash,
      ending_lease_liability: round2(liability),
      ending_rou_asset: round2(rou),
    });
  }

  // Determine current monthly rent as of refDate
  let currentMonthlyRent = lease.monthly_rent;
  if (diffDays(lease.start_date, refDate) >= 0 && diffDays(refDate, lease.end_date) >= 0) {
    const elapsedMonths = Math.max(
      1,
      Math.min(termMonths, Math.floor(diffDays(lease.start_date, refDate) / 30.4375) + 1)
    );
    currentMonthlyRent = monthlyContractual[elapsedMonths - 1] ?? lease.monthly_rent;
  } else if (diffDays(refDate, lease.end_date) < 0) {
    currentMonthlyRent = monthlyContractual[termMonths - 1] ?? lease.monthly_rent;
  }

  // 3. Critical Milestones
  const milestones                      = [];

  if (lease.option_earliest_days > 0) {
    const openDate = addDays(lease.end_date, -lease.option_earliest_days);
    const cutoffDate = addDays(lease.end_date, -lease.option_latest_days);
    const daysToOpen = diffDays(refDate, openDate);
    const daysToCutoff = diffDays(refDate, cutoffDate);
    const windowIsOpen = daysToOpen <= 0 && daysToCutoff >= 0;

    milestones.push({
      lease_id: lease.lease_id,
      lease_name: lease.lease_name,
      key: "option_window_opens",
      label: "Option Window Opens",
      date: openDate,
      days_left: daysToOpen,
      status: windowIsOpen ? "OPEN NOW" : classifyStandardStatus(daysToOpen),
      detail: `${lease.option_earliest_days} days prior to expiration (${lease.option_periods} x ${lease.option_term_years}yr option)`,
      owner_name: lease.owner_name,
    });

    milestones.push({
      lease_id: lease.lease_id,
      lease_name: lease.lease_name,
      key: "option_hard_cutoff",
      label: "Hard Option Cutoff",
      date: cutoffDate,
      days_left: daysToCutoff,
      status: windowIsOpen ? "OPEN NOW" : classifyStandardStatus(daysToCutoff),
      detail: `Final written renewal notice deadline (${lease.option_latest_days} days prior)`,
      owner_name: lease.owner_name,
    });
  }

  const nextStep = computeNextRentStepUp(lease, termMonths, refDate);
  if (nextStep) {
    const stepDays = diffDays(refDate, nextStep.date);
    const escLabel =
      lease.escalation_type === "cpi_u"
        ? `CPI-U ${lease.cpi_estimate_pct}% clamped to ${lease.effective_annual_pct}% (${lease.cpi_floor_pct}%–${lease.cpi_cap_pct}%)`
        : lease.escalation_type === "stepped"
          ? `Stepped schedule increase to $${nextStep.nextRent.toLocaleString("en-US")}/mo`
          : `Fixed ${lease.effective_annual_pct}% annual increase to $${nextStep.nextRent.toLocaleString("en-US")}/mo`;
    milestones.push({
      lease_id: lease.lease_id,
      lease_name: lease.lease_name,
      key: "next_rent_step_up",
      label: "Next Rent Step-Up",
      date: nextStep.date,
      days_left: stepDays,
      status: classifyStandardStatus(stepDays),
      detail: escLabel,
      owner_name: lease.owner_name,
    });
  }

  if (lease.cam_audit_days > 0) {
    const camDate = computeNextCamDeadline(lease, refDate);
    const camDays = diffDays(refDate, camDate);
    milestones.push({
      lease_id: lease.lease_id,
      lease_name: lease.lease_name,
      key: "cam_audit_deadline",
      label: "CAM Audit Deadline",
      date: camDate,
      days_left: camDays,
      status: classifyStandardStatus(camDays),
      detail: `${lease.cam_audit_days} days after year-end reconciliation close`,
      owner_name: lease.owner_name,
    });
  }

  const expDays = diffDays(refDate, lease.end_date);
  milestones.push({
    lease_id: lease.lease_id,
    lease_name: lease.lease_name,
    key: "lease_expiration",
    label: "Lease Expiration",
    date: lease.end_date,
    days_left: expDays,
    status: classifyStandardStatus(expDays),
    detail: `End of ${termMonths}-month primary lease term`,
    owner_name: lease.owner_name,
  });

  // Sort upcoming milestones to identify next critical date
  const upcoming = milestones
    .filter((m) => m.days_left >= 0)
    .sort((a, b) => a.days_left - b.days_left);

  return {
    as_of_date: refDate,
    lease,
    term_months: termMonths,
    term_days: termDays,
    current_monthly_rent: round2(currentMonthlyRent),
    current_annual_rent: round2(currentMonthlyRent * 12),
    total_cash_rent: totalCashRent,
    monthly_straight_line_rent: monthlyStraightLine,
    initial_pv_liability: initialPv,
    initial_rou_asset: initialRou,
    free_rent_savings: freeRentSavings,
    milestones,
    next_critical_milestone: upcoming[0] ?? milestones[milestones.length - 1] ?? null,
    yearly_schedule: yearlySchedule,
    five_year_schedule: yearlySchedule.slice(0, 5),
    disclaimer: NON_CPA_DISCLAIMER,
  };
}

export function analyzePortfolio(
  leasesInput                                     ,
  asOfDate = todayUtcIso()
)                          {
  const refDate = isValidIsoDate(asOfDate) ? asOfDate : todayUtcIso();
  const results = leasesInput.map((item) => calculateLease(item, refDate));

  let activeLeases = 0;
  let totalAnnualBaseRent = 0;
  let totalRemainingCommitment = 0;
  let expiringWithin24m = 0;
  let expiring24mAnnualRent = 0;
  let openOptionWindows = 0;
  let dueWithin90Days = 0;

  const rolloverMap = new Map                                                                ();
  const allDeadlines                      = [];
  const camMatrix                 = [];

  const horizon24m = addMonths(refDate, 24);

  for (const res of results) {
    const expDays = diffDays(refDate, res.lease.end_date);
    const isActive = expDays >= 0;
    if (isActive) {
      activeLeases += 1;
      totalAnnualBaseRent += res.current_annual_rent;
      // Approximate remaining cash commitment from remaining yearly buckets
      for (const row of res.yearly_schedule) {
        if (diffDays(refDate, row.period_end) >= 0) {
          if (diffDays(refDate, row.period_start) >= 0) {
            totalRemainingCommitment += row.annual_cash_rent;
          } else {
            const totalRowDays = Math.max(1, diffDays(row.period_start, row.period_end) + 1);
            const remRowDays = Math.max(0, diffDays(refDate, row.period_end) + 1);
            totalRemainingCommitment += row.annual_cash_rent * (remRowDays / totalRowDays);
          }
        }
      }
      if (diffDays(res.lease.end_date, horizon24m) >= 0) {
        expiringWithin24m += 1;
        expiring24mAnnualRent += res.current_annual_rent;
      }
    }

    const expYear = parseIsoDate(res.lease.end_date) .year;
    const bucket = rolloverMap.get(expYear) ?? { count: 0, annualRent: 0, names: [] };
    bucket.count += 1;
    bucket.annualRent = round2(bucket.annualRent + res.current_annual_rent);
    bucket.names.push(res.lease.lease_name);
    rolloverMap.set(expYear, bucket);

    for (const m of res.milestones) {
      if (m.key === "option_hard_cutoff" && m.status === "OPEN NOW") {
        openOptionWindows += 1;
      }
      if (m.days_left >= 0 && m.days_left <= 90) {
        dueWithin90Days += 1;
      }
      if (m.key === "cam_audit_deadline") {
        camMatrix.push({
          lease_id: res.lease.lease_id,
          lease_name: res.lease.lease_name,
          owner_name: res.lease.owner_name,
          cam_audit_days: res.lease.cam_audit_days,
          annual_cam_estimate: res.lease.annual_cam_estimate,
          next_cam_deadline: m.date,
          days_left: m.days_left,
          status: m.status,
        });
      }
      // Include actionable deadlines (option cutoffs, CAM audits, expirations, next step-ups)
      if (m.days_left >= -30) {
        allDeadlines.push(m);
      }
    }
  }

  totalAnnualBaseRent = round2(totalAnnualBaseRent);
  totalRemainingCommitment = round2(totalRemainingCommitment);
  expiring24mAnnualRent = round2(expiring24mAnnualRent);

  const rolloverTotalRent = Math.max(
    1,
    Array.from(rolloverMap.values()).reduce((sum, b) => sum + b.annualRent, 0)
  );

  const rolloverStacking                       = Array.from(rolloverMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, b]) => {
      const pct = round2((b.annualRent / rolloverTotalRent) * 100);
      return {
        year,
        expiring_leases: b.count,
        expiring_annual_rent: b.annualRent,
        pct_of_portfolio_rent: pct,
        high_concentration: pct >= 25,
        lease_names: b.names,
      };
    });

  // Prioritize OPEN NOW option cutoffs first, then soonest upcoming deadlines
  const statusRank = (s                 )         => {
    if (s === "OPEN NOW") return 0;
    if (s === "DUE < 90D") return 1;
    if (s === "SCHEDULED") return 2;
    return 3;
  };

  allDeadlines.sort((a, b) => {
    const aUpcoming = a.days_left >= 0 ? 0 : 1;
    const bUpcoming = b.days_left >= 0 ? 0 : 1;
    if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
    const sr = statusRank(a.status) - statusRank(b.status);
    if (sr !== 0) return sr;
    return a.days_left - b.days_left;
  });

  // Top 3 urgent deadlines: prefer distinct leases & high-impact events (option cutoff / CAM / expiration)
  const highImpact = allDeadlines.filter(
    (m) => m.days_left >= 0 && (m.key === "option_hard_cutoff" || m.key === "cam_audit_deadline" || m.key === "lease_expiration")
  );
  const topUrgent                      = [];
  const seenLeases = new Set        ();
  for (const m of highImpact) {
    if (topUrgent.length >= 3) break;
    if (seenLeases.has(m.lease_id)) continue;
    seenLeases.add(m.lease_id);
    topUrgent.push(m);
  }
  for (const m of allDeadlines) {
    if (topUrgent.length >= 3) break;
    if (!topUrgent.includes(m)) topUrgent.push(m);
  }

  camMatrix.sort((a, b) => a.days_left - b.days_left);

  return {
    as_of_date: refDate,
    summary: {
      total_leases: results.length,
      active_leases: activeLeases,
      total_annual_base_rent: totalAnnualBaseRent,
      total_remaining_cash_commitment: totalRemainingCommitment,
      expiring_within_24_months: expiringWithin24m,
      expiring_24m_annual_rent: expiring24mAnnualRent,
      open_option_windows: openOptionWindows,
      due_within_90_days: dueWithin90Days,
    },
    rollover_stacking: rolloverStacking,
    all_deadlines: allDeadlines,
    top_urgent_deadlines: topUrgent,
    cam_matrix: camMatrix,
    leases: results,
    disclaimer: NON_CPA_DISCLAIMER,
  };
}
