import { coerceFlexibleDate } from "./dates.js";
import { validateLeaseInput } from "./engine.js";
import { SINGLE_LEASE_FIXTURES } from "./fixtures.js";
import {
  NON_CPA_DISCLAIMER,
                  
                       
                               
                        
                       
} from "./types.js";
import { buildZip, readZipEntries } from "./zip.js";

                            
               
                                                         
 

                                      
              
                            
                            
                        
 

export const TEMPLATE_HEADERS = [
  "lease_name",
  "start_date",
  "end_date",
  "monthly_rent",
  "free_rent_months",
  "escalation_type",
  "annual_escalation_pct",
  "cpi_estimate_pct",
  "cpi_floor_pct",
  "cpi_cap_pct",
  "stepped_schedule",
  "option_earliest_days",
  "option_latest_days",
  "cam_audit_days",
  "annual_cam_estimate",
  "discount_rate_pct",
  "owner_name",
  "landlord",
  "location",
  "notes",
]         ;

function xmlEscape(text        )         {
  // Strip illegal XML 1.0 control chars except tab, LF, CR
  const clean = String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  return clean
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function xmlUnescape(text        )         {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, num) => String.fromCodePoint(Number(num)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function colIndexToLetters(index0        )         {
  let n = index0 + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function colLettersToIndex(letters        )         {
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function sanitizeSheetName(name        , index        )         {
  const cleaned = name.replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 31);
  return cleaned || `Sheet ${index + 1}`;
}

/**
 * Builds a standards-compliant OOXML .xlsx file in memory with zero external dependencies.
 */
export function buildXlsx(sheets             )             {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: "Sheet1", rows: [] }];

  const contentTypesOverrides = safeSheets
    .map(
      (_s, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("");

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    contentTypesOverrides +
    `</Types>`;

  const rootRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookSheets = safeSheets
    .map(
      (s, i) =>
        `<sheet name="${xmlEscape(sanitizeSheetName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join("");

  const workbook =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>${workbookSheets}</sheets>` +
    `</workbook>`;

  const wbRelsList = safeSheets
    .map(
      (_s, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join("");

  const wbRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    wbRelsList +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  // Minimal clean styles: 0 = default, 1 = bold header cell
  const styles =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="10"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF4F4F0"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const files                                        = [
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rootRels },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: wbRels },
    { name: "xl/styles.xml", data: styles },
  ];

  safeSheets.forEach((sheet, sheetIdx) => {
    const rowXmlParts           = [];
    sheet.rows.forEach((row, rIdx) => {
      const rowNum = rIdx + 1;
      const cellParts           = [];
      row.forEach((val, cIdx) => {
        if (val === null || val === undefined || val === "") return;
        const ref = `${colIndexToLetters(cIdx)}${rowNum}`;
        const styleAttr = rIdx === 0 ? ' s="1"' : "";
        if (typeof val === "number" && Number.isFinite(val)) {
          cellParts.push(`<c r="${ref}"${styleAttr}><v>${val}</v></c>`);
        } else {
          cellParts.push(
            `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${xmlEscape(String(val))}</t></is></c>`
          );
        }
      });
      rowXmlParts.push(`<row r="${rowNum}">${cellParts.join("")}</row>`);
    });

    const sheetXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetData>${rowXmlParts.join("")}</sheetData>` +
      `</worksheet>`;
    files.push({ name: `xl/worksheets/sheet${sheetIdx + 1}.xml`, data: sheetXml });
  });

  return buildZip(files);
}

function parseSharedStrings(xml        )           {
  const strings           = [];
  const siRx = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m                        ;
  while ((m = siRx.exec(xml)) !== null) {
    const block = m[1];
    const tRx = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm                        ;
    let combined = "";
    while ((tm = tRx.exec(block)) !== null) {
      combined += xmlUnescape(tm[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function resolveFirstSheetPath(entries                         )         {
  const dec = new TextDecoder("utf-8");
  const wbBytes = entries.get("xl/workbook.xml");
  const relBytes = entries.get("xl/_rels/workbook.xml.rels");
  if (wbBytes && relBytes) {
    const wbXml = dec.decode(wbBytes);
    const relXml = dec.decode(relBytes);
    const firstSheetMatch = /<sheet\b[^>]*r:id="([^"]+)"/i.exec(wbXml);
    if (firstSheetMatch) {
      const rId = firstSheetMatch[1];
      const relRx = new RegExp(`<Relationship\\b[^>]*Id="${rId}"[^>]*Target="([^"]+)"`, "i");
      const relAltRx = new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rId}"`, "i");
      const target = (relRx.exec(relXml) || relAltRx.exec(relXml))?.[1];
      if (target) {
        const cleaned = target.replace(/^\/+/, "");
        const full = cleaned.startsWith("xl/") ? cleaned : `xl/${cleaned}`;
        if (entries.has(full)) return full;
      }
    }
  }
  if (entries.has("xl/worksheets/sheet1.xml")) return "xl/worksheets/sheet1.xml";
  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) return key;
  }
  throw new Error("XLSX file does not contain a readable worksheet.");
}

/**
 * Reads the first worksheet of an OOXML .xlsx file (Store or Deflate compressed) into string rows.
 */
export async function readXlsxRows(bytes            )                      {
  const entries = await readZipEntries(bytes, 120, 8 * 1024 * 1024);
  const dec = new TextDecoder("utf-8");
  const sharedBytes = entries.get("xl/sharedStrings.xml");
  const sharedStrings = sharedBytes ? parseSharedStrings(dec.decode(sharedBytes)) : [];
  const sheetPath = resolveFirstSheetPath(entries);
  const sheetXml = dec.decode(entries.get(sheetPath) );

  const rows             = [];
  const rowRx = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm                        ;
  while ((rm = rowRx.exec(sheetXml)) !== null) {
    const rowContent = rm[1];
    const rowVals           = [];
    const cellRx = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm                        ;
    let nextCol = 0;

    while ((cm = cellRx.exec(rowContent)) !== null) {
      const attrs = cm[1] || "";
      const body = cm[2] || "";
      const refMatch = /\br="([A-Z]+)\d+"/i.exec(attrs);
      const colIdx = refMatch ? colLettersToIndex(refMatch[1].toUpperCase()) : nextCol;
      nextCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : "";
      let value = "";

      if (cellType === "inlineStr") {
        const tRx = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm                        ;
        while ((tm = tRx.exec(body)) !== null) {
          value += xmlUnescape(tm[1]);
        }
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const rawV = vMatch ? xmlUnescape(vMatch[1]) : "";
        if (cellType === "s") {
          const idx = Number(rawV);
          value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : "";
        } else {
          value = rawV;
        }
      }

      while (rowVals.length < colIdx) rowVals.push("");
      rowVals[colIdx] = value.trim();
    }

    if (rowVals.some((cell) => cell !== "")) {
      rows.push(rowVals);
    }
  }

  return rows;
}

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes, embedded newlines, and UTF-8 BOM.
 */
export function parseCsvRows(input        )             {
  const text = input.replace(/^\uFEFF/, "");
  const rows             = [];
  let row           = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export function serializeCsv(
  headers                   ,
  rows                                                  
)         {
  const esc = (val                                    )         => {
    const s = val === null || val === undefined ? "" : String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(esc).join(",")];
  for (const r of rows) {
    lines.push(r.map(esc).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

function normalizeHeaderKey(h        )         {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseMoney(raw        )         {
  const cleaned = raw.replace(/[$,\s]/g, "");
  return Number(cleaned);
}

function parsePercent(raw        )         {
  const cleaned = raw.replace(/[%\s]/g, "");
  return Number(cleaned);
}

/**
 * Parses compact stepped rent syntax like "1:22000;4:24500;7:27200" or "Y1=22000;Y4=24500".
 */
export function parseSteppedSpec(raw        )                     {
  if (!raw || !raw.trim()) return [];
  const entries                     = [];
  const parts = raw.split(/[;|]/);
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const m = /^(?:y|yr|year)?\s*(\d+)\s*[:=]\s*\$?([\d,.]+)$/i.exec(trimmed);
    if (m) {
      entries.push({
        start_year: Number(m[1]),
        monthly_rent: parseMoney(m[2]),
      });
    }
  }
  return entries;
}

export function formatSteppedSpec(entries                                                                                       )         {
  if (!entries || entries.length === 0) return "";
  return entries
    .map((e) => {
      const yr = e.start_year ?? Math.floor(((e.from_month ?? 1) - 1) / 12) + 1;
      return `Y${yr}=${e.monthly_rent}`;
    })
    .join("; ");
}

function getField(record                        , aliases          )         {
  for (const a of aliases) {
    if (record[a] !== undefined && record[a] !== "") return record[a];
  }
  return "";
}

/**
 * Converts parsed table rows (header + data rows) into validated NormalizedLease objects.
 */
export function parseRentRollRows(rows            , maxLeases = 150)                      {
  if (rows.length < 2) {
    return {
      ok: false,
      leases: [],
      issues: [{ field: "file", message: "Rent roll must include a header row and at least 1 lease row." }],
      rowsProcessed: 0,
    };
  }

  const headers = rows[0].map(normalizeHeaderKey);
  const dataRows = rows.slice(1);
  if (dataRows.length > maxLeases) {
    return {
      ok: false,
      leases: [],
      issues: [
        {
          field: "file",
          message: `Rent roll contains ${dataRows.length} rows, exceeding the ${maxLeases}-lease limit.`,
        },
      ],
      rowsProcessed: dataRows.length,
    };
  }

  const leases                    = [];
  const issues                    = [];

  dataRows.forEach((cells, idx) => {
    const rowNumber = idx + 2; // 1-based spreadsheet row
    const rec                         = {};
    headers.forEach((h, cIdx) => {
      if (h) rec[h] = (cells[cIdx] ?? "").trim();
    });

    const leaseName = getField(rec, ["lease_name", "property", "property_name", "site", "location_name", "tenant", "name"]);
    const startRaw = getField(rec, ["start_date", "commencement_date", "lease_start", "start"]);
    const endRaw = getField(rec, ["end_date", "expiration_date", "lease_end", "expiry_date", "end"]);
    const rentRaw = getField(rec, ["monthly_rent", "base_rent", "monthly_base_rent", "rent"]);
    const freeRaw = getField(rec, ["free_rent_months", "free_months", "abatement_months"]);

    let escTypeRaw = getField(rec, ["escalation_type", "escalation_rule", "escalation"]);
    let annualEscRaw = getField(rec, ["annual_escalation_pct", "escalation_pct", "annual_pct", "fixed_pct"]);
    let cpiEstRaw = getField(rec, ["cpi_estimate_pct", "cpi_pct", "cpi_estimate"]);
    let cpiFloorRaw = getField(rec, ["cpi_floor_pct", "cpi_floor"]);
    let cpiCapRaw = getField(rec, ["cpi_cap_pct", "cpi_cap"]);
    let steppedRaw = getField(rec, ["stepped_schedule", "stepped_rent", "rent_steps"]);

    // Support compact Day-0 escalation_rule values like "3%", "CPI 2-5%", or "stepped:Y1=22000;Y4=24500"
    let escType                                    = "fixed_pct";
    const escLower = escTypeRaw.toLowerCase();
    if (escLower.startsWith("cpi")) {
      escType = "cpi_u";
      const band = /(\d+(?:\.\d+)?)\s*[-–/]\s*(\d+(?:\.\d+)?)/.exec(escLower);
      if (band) {
        if (!cpiFloorRaw) cpiFloorRaw = band[1];
        if (!cpiCapRaw) cpiCapRaw = band[2];
      }
    } else if (escLower.startsWith("step")) {
      escType = "stepped";
      const afterColon = escTypeRaw.includes(":") ? escTypeRaw.slice(escTypeRaw.indexOf(":") + 1) : "";
      if (afterColon && !steppedRaw) steppedRaw = afterColon;
    } else if (/^\d+(?:\.\d+)?%?$/.test(escLower)) {
      escType = "fixed_pct";
      if (!annualEscRaw) annualEscRaw = escLower;
    }

    // Support compact option_notice_days like "270-180" or separate earliest/latest
    let optEarliestRaw = getField(rec, ["option_earliest_days", "option_open_days"]);
    let optLatestRaw = getField(rec, ["option_latest_days", "option_cutoff_days"]);
    const optCombo = getField(rec, ["option_notice_days", "option_window_days", "renewal_notice_days"]);
    if (optCombo && !optEarliestRaw && !optLatestRaw) {
      const m = /^(\d+)\s*[-–/]\s*(\d+)$/.exec(optCombo);
      if (m) {
        optEarliestRaw = m[1];
        optLatestRaw = m[2];
      } else if (/^\d+$/.test(optCombo)) {
        const d = Number(optCombo);
        optEarliestRaw = String(d + 90);
        optLatestRaw = String(d);
      }
    }

    const startDate = coerceFlexibleDate(startRaw) ?? startRaw;
    const endDate = coerceFlexibleDate(endRaw) ?? endRaw;

    const candidate             = {
      lease_id: getField(rec, ["lease_id", "id"]) || undefined,
      lease_name: leaseName,
      landlord: getField(rec, ["landlord", "lessor"]) || undefined,
      location: getField(rec, ["location", "city", "market"]) || undefined,
      start_date: startDate,
      end_date: endDate,
      monthly_rent: parseMoney(rentRaw),
      free_rent_months: freeRaw ? Number(freeRaw) : 0,
      escalation_type: escType,
      annual_escalation_pct: annualEscRaw ? parsePercent(annualEscRaw) : 3.0,
      cpi_estimate_pct: cpiEstRaw ? parsePercent(cpiEstRaw) : 3.2,
      cpi_floor_pct: cpiFloorRaw ? parsePercent(cpiFloorRaw) : 2.0,
      cpi_cap_pct: cpiCapRaw ? parsePercent(cpiCapRaw) : 5.0,
      stepped_schedule: steppedRaw ? parseSteppedSpec(steppedRaw) : undefined,
      option_earliest_days: optEarliestRaw ? Number(optEarliestRaw) : 270,
      option_latest_days: optLatestRaw ? Number(optLatestRaw) : 180,
      cam_audit_days: getField(rec, ["cam_audit_days", "cam_days"])
        ? Number(getField(rec, ["cam_audit_days", "cam_days"]))
        : 90,
      annual_cam_estimate: getField(rec, ["annual_cam_estimate", "cam_annual", "annual_cam"])
        ? parseMoney(getField(rec, ["annual_cam_estimate", "cam_annual", "annual_cam"]))
        : 0,
      discount_rate_pct: getField(rec, ["discount_rate_pct", "discount_rate"])
        ? parsePercent(getField(rec, ["discount_rate_pct", "discount_rate"]))
        : 6.0,
      owner_name: getField(rec, ["owner_name", "owner", "lease_owner"]) || "Unassigned Owner",
      notes: getField(rec, ["notes", "comment"]) || undefined,
    };

    const validated = validateLeaseInput(candidate, rowNumber);
    if (validated.ok && validated.lease) {
      leases.push(validated.lease);
    } else {
      issues.push(...validated.issues);
    }
  });

  return {
    ok: issues.length === 0 && leases.length > 0,
    leases,
    issues,
    rowsProcessed: dataRows.length,
  };
}

export function parseRentRollCsv(csvText        , maxLeases = 150)                      {
  const rows = parseCsvRows(csvText);
  return parseRentRollRows(rows, maxLeases);
}

export async function parseRentRollXlsx(bytes            , maxLeases = 150)                               {
  try {
    const rows = await readXlsxRows(bytes);
    return parseRentRollRows(rows, maxLeases);
  } catch (err) {
    return {
      ok: false,
      leases: [],
      issues: [{ field: "file", message: err instanceof Error ? err.message : "Could not read XLSX file." }],
      rowsProcessed: 0,
    };
  }
}

export async function parseRentRollBytes(
  bytes            ,
  filename = "rent-roll.csv",
  maxLeases = 150
)                               {
  const isZipMagic =
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
  if (isZipMagic || filename.toLowerCase().endsWith(".xlsx")) {
    return parseRentRollXlsx(bytes, maxLeases);
  }
  const text = new TextDecoder("utf-8").decode(bytes);
  return parseRentRollCsv(text, maxLeases);
}

function leaseToTemplateRow(lease            )                         {
  return [
    lease.lease_name,
    lease.start_date,
    lease.end_date,
    lease.monthly_rent,
    lease.free_rent_months ?? 0,
    lease.escalation_type,
    lease.annual_escalation_pct ?? "",
    lease.cpi_estimate_pct ?? "",
    lease.cpi_floor_pct ?? "",
    lease.cpi_cap_pct ?? "",
    formatSteppedSpec(lease.stepped_schedule),
    lease.option_earliest_days ?? 270,
    lease.option_latest_days ?? 180,
    lease.cam_audit_days ?? 90,
    lease.annual_cam_estimate ?? 0,
    lease.discount_rate_pct ?? 6.0,
    lease.owner_name ?? "Regional Ops Director",
    lease.landlord ?? "",
    lease.location ?? "",
    lease.notes ?? "",
  ];
}

export function generateRentRollTemplateCsv()         {
  const sampleRows = SINGLE_LEASE_FIXTURES.map((f) => leaseToTemplateRow(f.lease));
  return serializeCsv(TEMPLATE_HEADERS, sampleRows);
}

export function generateRentRollTemplateXlsx()             {
  const sampleRows = SINGLE_LEASE_FIXTURES.map((f) => leaseToTemplateRow(f.lease));
  const instructionsRows                                = [
    ["OptionClock Day-0 Zero-OAuth Commercial Rent-Roll Template"],
    ["How to use:", "Replace the 3 sample rows in the 'Rent Roll' tab with up to 150 commercial leases."],
    ["Upload:", "Import into Google Sheets (File -> Import) or upload directly at https://optionclock.techrelis.com"],
    ["Date Format:", "Use YYYY-MM-DD (e.g. 2027-07-31)."],
    ["Escalation Types:", "fixed_pct (uses annual_escalation_pct), cpi_u (uses cpi_estimate_pct/floor/cap), or stepped (uses stepped_schedule like Y1=22000; Y4=24500)."],
    ["Option Notice Window:", "option_earliest_days (when window opens) and option_latest_days (hard notice cutoff) prior to end_date."],
    ["Operator:", "techrelis Sp. z o.o., ul. Wincentego Pola 10/7, 38-200 Jaslo, Polska | Support: mikolaj@techrelis.com"],
    ["Notice:", NON_CPA_DISCLAIMER],
  ];

  return buildXlsx([
    { name: "Rent Roll", rows: [[...TEMPLATE_HEADERS], ...sampleRows] },
    { name: "Instructions", rows: instructionsRows },
  ]);
}

/**
 * Generates the 4-tab paid Portfolio Audit Pack OOXML workbook:
 * 1. Portfolio Summary
 * 2. Critical Dates
 * 3. 5-Year Cash Flow
 * 4. Straight-Line & ROU
 */
export function generateAuditWorkbookXlsx(portfolio                         )             {
  const summaryRows                                = [
    ["OptionClock Commercial Lease Portfolio Audit Workbook", "", "", ""],
    ["As-Of Date (UTC)", portfolio.as_of_date, "Operator", "techrelis Sp. z o.o. (mikolaj@techrelis.com)"],
    ["Total Leases", portfolio.summary.total_leases, "Active Leases", portfolio.summary.active_leases],
    ["Annual Base Rent (USD)", portfolio.summary.total_annual_base_rent, "Remaining Cash Commitment (USD)", portfolio.summary.total_remaining_cash_commitment],
    ["Expiring <= 24 Months", portfolio.summary.expiring_within_24_months, "Open Option Windows", portfolio.summary.open_option_windows],
    ["Deadlines Due <= 90 Days", portfolio.summary.due_within_90_days, "Notice", "Operational planning schedule — not CPA/GAAP audit sign-off"],
    [],
    ["Expiration Year", "Expiring Leases", "Annual Rent at Risk (USD)", "% of Portfolio Rent", "Concentration Flag"],
    ...portfolio.rollover_stacking.map((b) => [
      b.year,
      b.expiring_leases,
      b.expiring_annual_rent,
      b.pct_of_portfolio_rent,
      b.high_concentration ? "HIGH (>=25%)" : "NORMAL",
    ]),
    [],
    ["Legal & AI Transparency Notice", NON_CPA_DISCLAIMER],
  ];

  const criticalDateRows                                = [
    ["Lease Name", "Milestone", "Due Date", "Days Left", "Status", "Owner", "Detail"],
    ...portfolio.all_deadlines.map((m) => [
      m.lease_name,
      m.label,
      m.date,
      m.days_left,
      m.status,
      m.owner_name,
      m.detail,
    ]),
  ];

  const cashFlowRows                                = [
    [
      "Lease Name",
      "Escalation Type",
      "Effective Rate %",
      "Year 1 Cash (USD)",
      "Year 2 Cash (USD)",
      "Year 3 Cash (USD)",
      "Year 4 Cash (USD)",
      "Year 5 Cash (USD)",
      "5-Year Total Cash (USD)",
      "Full-Term Cash (USD)",
    ],
    ...portfolio.leases.map((c) => {
      const y = (idx        ) => c.five_year_schedule[idx]?.annual_cash_rent ?? 0;
      const fiveYrTotal = Number((y(0) + y(1) + y(2) + y(3) + y(4)).toFixed(2));
      return [
        c.lease.lease_name,
        c.lease.escalation_type,
        c.lease.effective_annual_pct,
        y(0),
        y(1),
        y(2),
        y(3),
        y(4),
        fiveYrTotal,
        c.total_cash_rent,
      ];
    }),
  ];

  const straightLineRows                                = [
    [
      "Lease Name",
      "Lease Year",
      "Period Start",
      "Period End",
      "Monthly Contractual (USD)",
      "Annual Cash Rent (USD)",
      "Operational Straight-Line (USD)",
      "Deferred Rent Delta (USD)",
      "Ending PV Liability (USD)",
      "Ending ROU Asset (USD)",
    ],
  ];
  for (const c of portfolio.leases) {
    for (const row of c.yearly_schedule) {
      straightLineRows.push([
        c.lease.lease_name,
        row.lease_year,
        row.period_start,
        row.period_end,
        row.monthly_cash_rent,
        row.annual_cash_rent,
        row.annual_straight_line_rent,
        row.deferred_rent_delta,
        row.ending_lease_liability,
        row.ending_rou_asset,
      ]);
    }
  }
  straightLineRows.push([]);
  straightLineRows.push(["Note", "Operational planning schedule — not CPA/GAAP audit sign-off or RDG § 2 legal advice."]);

  return buildXlsx([
    { name: "Portfolio Summary", rows: summaryRows },
    { name: "Critical Dates", rows: criticalDateRows },
    { name: "5-Year Cash Flow", rows: cashFlowRows },
    { name: "Straight-Line & ROU", rows: straightLineRows },
  ]);
}
