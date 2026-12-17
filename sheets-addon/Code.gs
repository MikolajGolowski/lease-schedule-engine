/**
 * OptionClock Google Sheets Add-on (Zero-CASA Scope Architecture)
 * Scopes: spreadsheets.currentonly + script.external_request ONLY.
 * Operator: techrelis Sp. z o.o. (mikolaj@techrelis.com)
 */

var OPTIONCLOCK_SYNC_URL = "https://optionclock.techrelis.com/v1/sheets/sync";
var PROP_API_KEY = "OPTIONCLOCK_API_KEY";
var PROP_LAST_SYNC = "OPTIONCLOCK_LAST_SYNC";

var RENT_ROLL_HEADERS = [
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
  "notes"
];

function onInstall(e) {
  onOpen(e);
}

function onOpen(e) {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem("Open Watchdog Sidebar", "showOptionClockSidebar")
    .addItem("Insert Sample Rent-Roll Headers", "insertSampleHeaders")
    .addToUi();
}

function showOptionClockSidebar() {
  var html = HtmlService.createHtmlOutputFromFile("Sidebar")
    .setTitle("OptionClock Sync")
    .setWidth(300);
  SpreadsheetApp.getUi().showSidebar(html);
}

function getSavedStatus() {
  var props = PropertiesService.getDocumentProperties();
  var key = props.getProperty(PROP_API_KEY) || "";
  var lastSync = props.getProperty(PROP_LAST_SYNC) || "Not synced yet.";
  var masked = key
    ? key.slice(0, 8) + "..." + key.slice(-4)
    : "";
  return {
    connected: Boolean(key),
    maskedKey: masked,
    lastSync: lastSync
  };
}

function saveApiKey(rawKey) {
  var key = String(rawKey || "").trim();
  if (!key || key.length < 16 || key.length > 160) {
    throw new Error("Enter a valid OptionClock Watchdog API Key (OC_API_KEY).");
  }
  var props = PropertiesService.getDocumentProperties();
  props.setProperty(PROP_API_KEY, key);
  return getSavedStatus();
}

function formatCellValue_(val) {
  if (val === null || val === undefined) return "";
  if (val instanceof Date && !isNaN(val.getTime())) {
    var y = val.getUTCFullYear();
    var m = ("0" + (val.getUTCMonth() + 1)).slice(-2);
    var d = ("0" + val.getUTCDate()).slice(-2);
    return y + "-" + m + "-" + d;
  }
  return String(val).trim();
}

function normalizeHeader_(h) {
  return String(h || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function insertSampleHeaders() {
  var sheet = SpreadsheetApp.getActiveSheet();
  var samples = [
    RENT_ROLL_HEADERS,
    [
      "Main St. Retail Suite", "2022-08-01", "2027-07-31", 8500, 0,
      "fixed_pct", 3.0, "", "", "", "", 270, 180, 90, 14400, 6.0,
      "Regional Ops Director", "Oakridge Retail Holdings LLC", "Austin, TX",
      "Single 5-year renewal option"
    ],
    [
      "Westside Dental Clinic", "2024-04-01", "2031-03-31", 12400, 3,
      "cpi_u", "", 3.4, 2.0, 5.0, "", 365, 180, 90, 26800, 6.25,
      "Clinic Group Controller", "Mercer Medical Plaza LP", "Denver, CO",
      "3 months free rent; 90-day CAM audit window"
    ],
    [
      "Northside Distribution Warehouse", "2021-01-01", "2030-12-31", 22000, 2,
      "stepped", "", "", "", "", "Y1=22000; Y4=24500; Y7=27200; Y9=29000",
      365, 270, 120, 42000, 5.75,
      "VP Supply Chain", "Keystone Industrial Partners", "Columbus, OH",
      "Two 5-year renewal options"
    ]
  ];
  sheet.getRange(1, 1, samples.length, RENT_ROLL_HEADERS.length).setValues(samples);
  sheet.getRange(1, 1, 1, RENT_ROLL_HEADERS.length).setFontWeight("bold");
  sheet.setFrozenRows(1);
  return { ok: true, message: "Inserted 20 headers and 3 sample leases into the active sheet." };
}

function pushActiveSheetToWatchdog() {
  var props = PropertiesService.getDocumentProperties();
  var apiKey = props.getProperty(PROP_API_KEY);
  if (!apiKey) {
    throw new Error("Save your Watchdog API Key (OC_API_KEY) first.");
  }

  var sheet = SpreadsheetApp.getActiveSheet();
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    throw new Error("Active sheet needs a header row and at least 1 lease row.");
  }
  if (values.length - 1 > 100) {
    throw new Error("Live Watchdog supports up to 100 active leases per workspace.");
  }

  var headers = values[0].map(normalizeHeader_);
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var obj = {};
    var hasAny = false;
    for (var c = 0; c < headers.length; c++) {
      var h = headers[c];
      if (!h) continue;
      var v = formatCellValue_(row[c]);
      if (v !== "") hasAny = true;
      obj[h] = v;
    }
    if (hasAny) rows.push(obj);
  }

  if (rows.length === 0) {
    throw new Error("No lease rows found in the active sheet.");
  }

  var res = UrlFetchApp.fetch(OPTIONCLOCK_SYNC_URL, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + apiKey,
      "X-OptionClock-Client": "sheets-addon/1.0"
    },
    payload: JSON.stringify({ action: "push", rows: rows }),
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  var body = JSON.parse(res.getContentText() || "{}");
  if (code < 200 || code >= 300 || !body.ok) {
    throw new Error(body.error || ("Sync failed with HTTP " + code));
  }

  var stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  var summary = "Pushed " + body.synced_count + " leases (" + stamp + ")";
  props.setProperty(PROP_LAST_SYNC, summary);
  return {
    ok: true,
    syncedCount: body.synced_count,
    openWindows: body.open_option_windows || 0,
    feedUrl: body.feed_url || "",
    lastSync: summary
  };
}

function pullWatchdogDatesToSheet() {
  var props = PropertiesService.getDocumentProperties();
  var apiKey = props.getProperty(PROP_API_KEY);
  if (!apiKey) {
    throw new Error("Save your Watchdog API Key (OC_API_KEY) first.");
  }

  var res = UrlFetchApp.fetch(OPTIONCLOCK_SYNC_URL, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + apiKey,
      "X-OptionClock-Client": "sheets-addon/1.0"
    },
    payload: JSON.stringify({ action: "pull" }),
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  var body = JSON.parse(res.getContentText() || "{}");
  if (code < 200 || code >= 300 || !body.ok) {
    throw new Error(body.error || ("Pull failed with HTTP " + code));
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tabName = "OptionClock Deadlines";
  var target = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
  target.clearContents();

  var outHeaders = [
    "Lease Name",
    "Milestone",
    "Due Date",
    "Days Left",
    "Status",
    "Owner",
    "Detail"
  ];
  var deadlines = body.deadlines || [];
  var outRows = [outHeaders];
  for (var i = 0; i < deadlines.length; i++) {
    var d = deadlines[i];
    outRows.push([
      d.lease_name || "",
      d.label || "",
      d.date || "",
      d.days_left,
      d.status || "",
      d.owner_name || "",
      d.detail || ""
    ]);
  }

  target.getRange(1, 1, outRows.length, outHeaders.length).setValues(outRows);
  target.getRange(1, 1, 1, outHeaders.length).setFontWeight("bold");
  target.setFrozenRows(1);

  var stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  var summary = "Pulled " + deadlines.length + " deadlines (" + stamp + ")";
  props.setProperty(PROP_LAST_SYNC, summary);
  return {
    ok: true,
    deadlineCount: deadlines.length,
    lastSync: summary
  };
}
