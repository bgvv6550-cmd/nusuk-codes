/**
 * Google Apps Script Backend اختياري لتطبيق «أكواد نسك»
 * يتيح مشاركة الأكواد الجديدة وعداد "اتفتح كام مرة" الحقيقي بين كل المستخدمين مجانًا.
 *
 * طريقة التركيب (3 دقائق):
 * 1) افتح Google Sheets جديد (sheets.new) وأنشئ ورقتين باسم: Codes و Meta
 *    - في الورقة Codes اكتب في الصف الأول: code | at | opens
 *    - في الورقة Meta اكتب في الصف الأول: key | value (وصف: views | 0)
 * 2) من القائمة: Extensions → Apps Script، الصق الكود ده كله واحفظ.
 * 3) اضغط Deploy → New deployment → Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4) انسخ رابط Web App وضعه داخل www/config.js في الخانة BACKEND_URL.
 */

const FOUNDER_CODE = 'NG-dVqx5BVl';
const CODES_SHEET = 'Codes';
const META_SHEET = 'Meta';

function getOrCreateSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let cs = ss.getSheetByName(CODES_SHEET);
  if (!cs) {
    const first = ss.getSheets()[0];
    if (first && first.getLastRow() >= 1 && String(first.getRange(1, 1).getValue() || '').trim().toLowerCase() === 'code') {
      cs = first;
      cs.setName(CODES_SHEET);
    } else {
      cs = ss.insertSheet(CODES_SHEET);
      cs.appendRow(['code', 'at', 'opens']);
      cs.appendRow([FOUNDER_CODE, Date.now(), 0]);
    }
  }
  let ms = ss.getSheetByName(META_SHEET);
  if (!ms) {
    ms = ss.insertSheet(META_SHEET);
    ms.appendRow(['key', 'value']);
    ms.appendRow(['views', 0]);
  }
  return { cs, ms };
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function readCodes(cs) {
  const rows = cs.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const code = String(rows[i][0] || '').trim();
    if (!code) continue;
    out.push({ code: code, at: Number(rows[i][1]) || 0, o: Number(rows[i][2]) || 0 });
  }
  return out;
}

function bumpViews(ms, inc) {
  const rows = ms.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === 'views') {
      const next = (Number(rows[i][1]) || 0) + (inc ? 1 : 0);
      if (inc) ms.getRange(i + 1, 2).setValue(next);
      return next;
    }
  }
  const v = inc ? 1 : 0;
  ms.appendRow(['views', v]);
  return v;
}

function updateOnline(sid) {
  const cache = CacheService.getScriptCache();
  const key = 'online_sids';
  const now = Date.now();
  let map = {};
  try { map = JSON.parse(cache.get(key) || '{}'); } catch (e) {}
  if (sid) map[sid] = now;
  const fresh = {};
  Object.keys(map).forEach(k => {
    if (now - map[k] < 180000) fresh[k] = map[k];
  });
  cache.put(key, JSON.stringify(fresh), 210);
  return Math.max(1, Object.keys(fresh).length);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const { cs, ms } = getOrCreateSheets();
  const sid = String(p.sid || '').slice(0, 64);
  const isFirst = p.first === '1';
  const mine = String(p.mine || '').split(',').map(s => s.trim()).filter(Boolean);

  const codes = readCodes(cs);
  codes.sort((a, b) => (b.at || 0) - (a.at || 0));

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const today = codes.filter(c => c.at >= todayStart.getTime()).length;

  const views = bumpViews(ms, isFirst);
  const online = updateOnline(sid);

  const byCode = {};
  codes.forEach(c => { byCode[c.code] = c.o; });
  const mineOpens = {};
  mine.forEach(m => { if (byCode[m] !== undefined) mineOpens[m] = byCode[m]; });

  return jsonOut({
    pinned: FOUNDER_CODE,
    codes: codes.slice(0, 500),
    stats: { total: codes.length, today: today, online: online, views: views },
    mineOpens: mineOpens,
  });
}

function extractCodes(text) {
  const out = [], seen = {};
  const re = /NG-((?:(?!NG-)[A-Za-z0-9]){1,60})/g;
  const s = String(text || '');
  let m;
  while ((m = re.exec(s))) {
    let body = m[1].replace(/https?$/i, '');
    while (body.length > 8 && body.slice(-2) === 'NG') body = body.slice(0, -2);
    const c = body.length >= 4 && body.length <= 20 ? 'NG-' + body : '';
    if (c && !seen[c]) { seen[c] = true; out.push(c); }
  }
  return out;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action;
    const { cs } = getOrCreateSheets();

    if (action === 'markUsed') {
      const code = String(body.code || '').trim();
      if (!code) return jsonOut({ ok: false });
      const rows = cs.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === code) {
          const next = (Number(rows[i][2]) || 0) + 1;
          cs.getRange(i + 1, 3).setValue(next);
          return jsonOut({ ok: true, opens: next });
        }
      }
      return jsonOut({ ok: false });
    }

    if (action === 'addCodes') {
      const found = extractCodes(body.text || '');
      const existing = {};
      const rows = cs.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        existing[String(rows[i][0]).trim()] = true;
      }
      const fresh = found.filter(c => !existing[c]);
      const now = Date.now();
      fresh.forEach(c => cs.appendRow([c, now, 0]));
      return jsonOut({ ok: true, added: fresh.length, dupes: found.length - fresh.length });
    }

    return jsonOut({ ok: false, error: 'unknown_action' });
  } finally {
    lock.releaseLock();
  }
}
