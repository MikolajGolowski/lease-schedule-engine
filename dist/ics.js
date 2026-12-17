import { addDays } from "./dates.js";
import { NON_CPA_DISCLAIMER,                                                     } from "./types.js";

                             
                        
                                 
                          
                                       
 

const DEFAULT_THRESHOLDS = [180, 120, 90, 60, 30];

export function escapeIcsText(input        )         {
  return String(input)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/**
 * RFC 5545 Section 3.1 line folding: max 75 octets per line, continuation starts with single space.
 */
export function foldIcsLine(line        )         {
  const enc = new TextEncoder();
  if (enc.encode(line).byteLength <= 75) return line;
  const parts           = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = enc.encode(ch).byteLength;
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = " " + ch;
      currentBytes = 1 + chBytes;
      limit = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) parts.push(current);
  return parts.join("\r\n");
}

function isoToIcsDate(iso        )         {
  return iso.replace(/-/g, "");
}

function formatUtcStamp(date = new Date())         {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function sanitizeUidPart(value        )         {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "lease";
}

function milestoneEventLines(
  m                   ,
  dtStamp        ,
  thresholds          ,
  isAcked         
)           {
  const uid = `${sanitizeUidPart(m.lease_id)}-${m.key}-${isoToIcsDate(m.date)}@optionclock.techrelis.com`;
  const startDate = isoToIcsDate(m.date);
  const endDate = isoToIcsDate(addDays(m.date, 1));
  const prefix = isAcked ? "[ACKED] " : m.status === "OPEN NOW" ? "[OPEN NOW] " : "";
  const summary = `${prefix}${m.lease_name} — ${m.label}`;
  const description = [
    `Property: ${m.lease_name}`,
    `Milestone: ${m.label}`,
    `Due Date: ${m.date}`,
    `Owner: ${m.owner_name}`,
    `Detail: ${m.detail}`,
    `Status: ${isAcked ? "ACKED" : m.status}`,
    `Support: mikolaj@techrelis.com`,
    `Notice: ${NON_CPA_DISCLAIMER}`,
  ].join("\n");

  const lines           = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;VALUE=DATE:${startDate}`,
    `DTEND;VALUE=DATE:${endDate}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "TRANSP:TRANSPARENT",
    "STATUS:CONFIRMED",
    "CATEGORIES:COMMERCIAL-LEASE,OPTIONCLOCK",
  ];

  // Attach VALARMs for unacknowledged actionable deadlines
  if (!isAcked) {
    const activeThresholds =
      m.key === "option_hard_cutoff" || m.key === "lease_expiration"
        ? thresholds
        : [90, 60, 30];
    for (const days of activeThresholds) {
      if (days <= 0) continue;
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `TRIGGER:-P${days}D`,
        `DESCRIPTION:${escapeIcsText(`${days} days until ${m.lease_name}: ${m.label} (${m.date})`)}`,
        "END:VALARM"
      );
    }
  }

  lines.push("END:VEVENT");
  return lines;
}

export function buildIcsCalendar(
  calculations                          ,
  options             = {}
)         {
  const calName = options.calendarName || "OptionClock Commercial Lease Deadlines";
  const thresholds = options.alarmThresholdsDays || DEFAULT_THRESHOLDS;
  const ackedKeys = options.ackedKeys || new Set        ();
  const dtStamp = options.dtStamp || formatUtcStamp();

  const lines           = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//techrelis Sp. z o.o.//OptionClock 1.0//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    "X-WR-CALDESC:Commercial lease option windows, rent step-ups, and CAM audit deadlines by OptionClock (mikolaj@techrelis.com)",
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H",
  ];

  for (const calc of calculations) {
    for (const m of calc.milestones) {
      const ackKey = `${m.lease_id}|${m.key}|${m.date}`;
      const isAcked = ackedKeys.has(ackKey) || m.status === "ACKED";
      lines.push(...milestoneEventLines(m, dtStamp, thresholds, isAcked));
    }
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

export function buildSingleLeaseIcs(calc                        , options             = {})         {
  return buildIcsCalendar([calc], {
    ...options,
    calendarName: options.calendarName || `OptionClock — ${calc.lease.lease_name}`,
  });
}
