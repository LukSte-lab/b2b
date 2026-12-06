/**
 * B2B Plan -> Google Sheet write-back (Apps Script web app bound to the training sheet).
 *
 * The app's Cloudflare Worker POSTs JSON:
 *   { secret, tracker: [{ date, cToJ[8], kToR[8], doneVsPlan, check }], food: [{ date, time, meal, foods, kcal, proteinG, carbsG, fatG, confidence, note }] }
 *
 * Rules:
 *  - Shared secret must match Script Property SHEET_WEBHOOK_SECRET.
 *  - Daily Tracker: finds the row by date (column A). Writes C..J and K..R only when the sheet cell is EMPTY,
 *    so hand-written entries are never overwritten. S (Done vs plan) is written when empty or when it was
 *    written by the app before. T (Coach note) gets the app's plan-check line appended under any existing note.
 *    Columns B, U, V, W are formulas and are never touched.
 *  - Food Log: appends new meals; if the same date + time + meal already exists, updates
 *    foods, kcal, protein, carbs, fat, confidence and note on that row.
 */

var TRACKER_SHEET = 'Daily Tracker';
var FOOD_SHEET = 'Food Log';
var CHECK_MARK = 'Plan check:';

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var expected = PropertiesService.getScriptProperties().getProperty('SHEET_WEBHOOK_SECRET');
    if (!expected || body.secret !== expected) return json({ ok: false, error: 'Bad secret' });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var trackerUpdated = updateTracker(ss.getSheetByName(TRACKER_SHEET), body.tracker || []);
    var food = upsertFood(ss.getSheetByName(FOOD_SHEET), body.food || []);
    return json({ ok: true, trackerUpdated: trackerUpdated, foodAdded: food.added, foodUpdated: food.updated });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function doGet() {
  return json({ ok: true, service: 'B2B Plan sheet write-back' });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function tz(ss) { return ss.getSpreadsheetTimeZone(); }

/** Turn a sheet date cell (Date or serial or text) into 'YYYY-MM-DD'. */
function isoOf(value, zone) {
  if (value instanceof Date) return Utilities.formatDate(value, zone, 'yyyy-MM-dd');
  if (typeof value === 'number') {
    var ms = Math.round((value - 25569) * 86400000);
    return Utilities.formatDate(new Date(ms), 'UTC', 'yyyy-MM-dd');
  }
  var s = String(value || '').trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  var d = new Date(s);
  return isNaN(d.getTime()) ? '' : Utilities.formatDate(d, zone, 'yyyy-MM-dd');
}

function timeOf(value, zone) {
  if (value instanceof Date) return Utilities.formatDate(value, zone, 'HH:mm');
  if (typeof value === 'number') {
    var mins = Math.round(value * 1440);
    return ('0' + Math.floor(mins / 60) % 24).slice(-2) + ':' + ('0' + mins % 60).slice(-2);
  }
  return String(value || '').trim().slice(0, 5);
}

/** Real Date objects so the Food Daily formulas (COUNTIF/SUMIF on dates) match. */
function dateValue(iso) {
  var p = String(iso).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
}

function timeValue(hhmm) {
  var p = String(hhmm || '0:0').split(':').map(Number);
  return ((p[0] || 0) * 60 + (p[1] || 0)) / 1440;
}

function isEmpty(v) { return v === '' || v === null || v === undefined; }

function updateTracker(sheet, rows) {
  if (!sheet || !rows.length) return 0;
  var zone = sheet.getParent().getSpreadsheetTimeZone();
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, 1, last - 1, 20).getValues(); // A..T
  var rowOf = {};
  for (var i = 0; i < values.length; i++) {
    var iso = isoOf(values[i][0], zone);
    if (iso && !(iso in rowOf)) rowOf[iso] = i + 2;
  }
  var updated = 0;
  rows.forEach(function (r) {
    var row = rowOf[r.date];
    if (!row) return;
    var current = values[row - 2];
    var changed = false;
    // C..J = columns 3..10
    (r.cToJ || []).forEach(function (v, k) {
      if (isEmpty(v)) return;
      if (!isEmpty(current[2 + k])) return;
      sheet.getRange(row, 3 + k).setValue(v);
      changed = true;
    });
    // K..R = columns 11..18
    (r.kToR || []).forEach(function (v, k) {
      if (isEmpty(v)) return;
      if (!isEmpty(current[10 + k])) return;
      sheet.getRange(row, 11 + k).setValue(v);
      changed = true;
    });
    // S = column 19, Done vs plan
    if (r.doneVsPlan && isEmpty(current[18])) {
      sheet.getRange(row, 19).setValue(r.doneVsPlan);
      changed = true;
    }
    // T = column 20, Coach note: append/replace the app's plan-check line only
    if (r.check) {
      var note = String(current[19] || '');
      var idx = note.indexOf(CHECK_MARK);
      var next;
      if (idx >= 0) {
        next = (note.slice(0, idx).replace(/\s+$/, '') + (idx > 0 ? '\n' : '') + r.check);
      } else {
        next = note ? note + '\n' + r.check : r.check;
      }
      if (next !== note) {
        sheet.getRange(row, 20).setValue(next);
        changed = true;
      }
    }
    if (changed) updated++;
  });
  return updated;
}

function upsertFood(sheet, rows) {
  if (!sheet || !rows.length) return { added: 0, updated: 0 };
  var zone = sheet.getParent().getSpreadsheetTimeZone();
  var last = sheet.getLastRow();
  var rowOf = {};
  if (last >= 2) {
    var values = sheet.getRange(2, 1, last - 1, 10).getValues();
    values.forEach(function (v, i) {
      var key = isoOf(v[0], zone) + '|' + timeOf(v[1], zone) + '|' + String(v[2] || '').trim().toLowerCase();
      if (!(key in rowOf)) rowOf[key] = i + 2;
    });
  }
  var add = [];
  var updated = 0;
  rows.forEach(function (f) {
    var key = f.date + '|' + String(f.time || '').slice(0, 5) + '|' + String(f.meal || '').trim().toLowerCase();
    var foodsToNote = [f.foods, f.kcal, f.proteinG, f.carbsG, f.fatG, f.confidence, f.note || ''];
    if (rowOf[key]) {
      sheet.getRange(rowOf[key], 4, 1, 7).setValues([foodsToNote]);
      updated++;
      return;
    }
    rowOf[key] = -1;
    add.push([dateValue(f.date), timeValue(f.time), f.meal].concat(foodsToNote));
  });
  var added = 0;
  if (add.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, add.length, 10).setValues(add);
    added = add.length;
  }
  return { added: added, updated: updated };
}
