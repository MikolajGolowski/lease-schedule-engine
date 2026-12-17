const ISO_DATE_RX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

                                
               
                         
                       
                
 

export function isLeapYear(year        )          {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year        , month        )         {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseIsoDate(input        )                       {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  const m = ISO_DATE_RX.exec(trimmed);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1970 || year > 2199) return null;
  if (month < 1 || month > 12) return null;
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  const utcMs = Date.UTC(year, month - 1, day);
  return { year, month, day, utcMs };
}

export function isValidIsoDate(input        )          {
  return parseIsoDate(input) !== null;
}

export function formatIsoDate(year        , month        , day        )         {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayUtcIso(now = new Date())         {
  return formatIsoDate(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
}

export function addDays(iso        , deltaDays        )         {
  const parsed = parseIsoDate(iso);
  if (!parsed) throw new Error(`Invalid ISO date: ${iso}`);
  const d = new Date(parsed.utcMs + Math.trunc(deltaDays) * MS_PER_DAY);
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Adds calendar months in UTC, clamping end-of-month dates (e.g. Jan 31 + 1m -> Feb 28/29).
 */
export function addMonths(iso        , deltaMonths        )         {
  const parsed = parseIsoDate(iso);
  if (!parsed) throw new Error(`Invalid ISO date: ${iso}`);
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + Math.trunc(deltaMonths);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const targetDay = Math.min(parsed.day, daysInMonth(targetYear, targetMonth));
  return formatIsoDate(targetYear, targetMonth, targetDay);
}

/**
 * Signed exact UTC day difference: toIso - fromIso.
 */
export function diffDays(fromIso        , toIso        )         {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) throw new Error(`Invalid ISO date pair: ${fromIso}, ${toIso}`);
  return Math.round((b.utcMs - a.utcMs) / MS_PER_DAY);
}

/**
 * Computes inclusive commercial lease term in whole months.
 * Example: 2024-01-01 to 2028-12-31 => 60 months.
 * Example: 2024-03-15 to 2029-03-14 => 60 months.
 */
export function leaseTermMonths(startIso        , endIso        )         {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (!start || !end) throw new Error(`Invalid lease date range: ${startIso}..${endIso}`);
  if (end.utcMs < start.utcMs) return 0;

  // Add 1 day to end_date so inclusive month boundaries (e.g. Dec 31 -> Jan 1) align cleanly.
  const nextDayAfterEnd = parseIsoDate(addDays(endIso, 1)) ;
  let months =
    (nextDayAfterEnd.year - start.year) * 12 + (nextDayAfterEnd.month - start.month);
  if (nextDayAfterEnd.day < start.day) {
    // Check if endIso is the last day of its month and start.day > end.day (e.g. Jan 31..Feb 28)
    const endIsMonthEnd = end.day === daysInMonth(end.year, end.month);
    if (!endIsMonthEnd) {
      months -= 1;
    }
  }
  // If residual days exist beyond whole months, count the partial month when >= 15 days.
  const projectedEnd = addDays(addMonths(startIso, Math.max(1, months)), -1);
  const residualDays = diffDays(projectedEnd, endIso);
  if (residualDays >= 15) {
    months += 1;
  }
  return Math.max(1, months);
}

/**
 * Converts Excel serial date (1900 system with Lotus 1-2-3 leap-year bug) to YYYY-MM-DD.
 */
export function excelSerialToIso(serial        )                {
  if (!Number.isFinite(serial) || serial < 25569 || serial > 109574) return null; // 1970..2199
  // Excel epoch is 1899-12-30 because serial 60 is the non-existent 1900-02-29.
  const epochMs = Date.UTC(1899, 11, 30);
  const utcMs = epochMs + Math.floor(serial) * MS_PER_DAY;
  const d = new Date(utcMs);
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Accepts YYYY-MM-DD, MM/DD/YYYY, YYYY/MM/DD, or Excel serial number string.
 */
export function coerceFlexibleDate(raw         )                {
  if (typeof raw === "number") {
    return excelSerialToIso(raw);
  }
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;
  if (isValidIsoDate(s)) return s;

  // YYYY/MM/DD
  const ymdSlash = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
  if (ymdSlash) {
    const candidate = formatIsoDate(Number(ymdSlash[1]), Number(ymdSlash[2]), Number(ymdSlash[3]));
    return isValidIsoDate(candidate) ? candidate : null;
  }

  // MM/DD/YYYY (US commercial rent rolls)
  const mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (mdy) {
    const candidate = formatIsoDate(Number(mdy[3]), Number(mdy[1]), Number(mdy[2]));
    return isValidIsoDate(candidate) ? candidate : null;
  }

  // Numeric Excel serial string
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    return excelSerialToIso(Number(s));
  }
  return null;
}
