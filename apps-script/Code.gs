/**
 * Camping trip list — backend for the public site.
 * Lives in a Google Sheet (Extensions → Apps Script). Stores items and members
 * in the sheet and sends the "what you owe" emails from the sheet owner's Gmail.
 *
 * One-time setup: paste this file, run setup() once (approve the permissions),
 * then Deploy → New deployment → Web app, Execute as: Me, Who has access: Anyone.
 * The organiser passcode is printed in the execution log by setup().
 */

const SHEETS = {
  Items: ['id', 'name', 'qty', 'url', 'cat', 'price', 'store', 'got', 'bring', 'by', 'created'],
  Members: ['id', 'name', 'email', 'token', 'joined', 'paid', 'emailed'],
  Settings: ['key', 'value'],
};
const CATS = ['food', 'alc', 'cig'];

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (n) {
    let sh = ss.getSheetByName(n) || ss.insertSheet(n);
    sh.getRange('A:Z').setNumberFormat('@'); // keep everything as plain text
    if (sh.getLastRow() === 0) sh.appendRow(SHEETS[n]);
    sh.setFrozenRows(1);
  });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_KEY')) props.setProperty('ADMIN_KEY', Utilities.getUuid().slice(0, 8));
  MailApp.getRemainingDailyQuota(); // asks for permission to send email now, not later
  Logger.log('Organiser passcode: ' + props.getProperty('ADMIN_KEY'));
}

function doGet() {
  return out({ ok: true, msg: 'Camping list API is running.' });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return out({ error: 'bad_request' }); }
  const lock = LockService.getScriptLock();
  try {
    if (b.action !== 'state') lock.waitLock(20000);
    return out(handle(b));
  } catch (x) {
    return out({ error: String((x && x.message) || x) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- sheet helpers ---------- */
function sheet(n) { return SpreadsheetApp.getActive().getSheetByName(n); }
function all(n) {
  const v = sheet(n).getDataRange().getValues();
  const h = v.shift();
  return v.map(function (r, i) { const o = { _row: i + 2 }; h.forEach(function (k, j) { o[k] = String(r[j]); }); return o; });
}
function safe(s) { s = String(s == null ? '' : s); return /^[=+\-@]/.test(s) ? "'" + s : s; } // never a formula
function insert(n, o) { sheet(n).appendRow(SHEETS[n].map(function (k) { return safe(o[k]); })); }
function patch(n, row, fields) {
  const h = SHEETS[n];
  Object.keys(fields).forEach(function (k) { const j = h.indexOf(k); if (j >= 0) sheet(n).getRange(row, j + 1).setValue(safe(fields[k])); });
}
function str(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function setting(k) { const r = all('Settings').find(function (x) { return x.key === k; }); return r ? r.value : ''; }

/* ---------- auth ---------- */
function isAdmin(b) {
  const k = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  return !!b.key && !!k && String(b.key) === k;
}
function member(b) {
  const m = b.id && b.token ? all('Members').find(function (x) { return x.id === b.id && x.token === b.token; }) : null;
  if (!m) throw new Error('not_signed_in');
  return m;
}
function needAdmin(b) { if (!isAdmin(b)) throw new Error('not_organiser'); }
function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }

/* ---------- items ---------- */
function toItem(r) {
  return {
    id: r.id, name: r.name, qty: r.qty, url: r.url, cat: CATS.indexOf(r.cat) >= 0 ? r.cat : 'food',
    price: r.price === '' || isNaN(Number(r.price)) ? null : Number(r.price), store: r.store,
    got: r.got === 'true', bring: r.bring, by: r.by, created: Number(r.created) || 0,
  };
}
function cleanFields(i) {
  const o = {};
  if ('name' in i) { o.name = str(i.name, 100); if (!o.name) throw new Error('name_required'); }
  if ('qty' in i) o.qty = str(i.qty, 30) || '1';
  if ('url' in i) o.url = /^https?:\/\//i.test(String(i.url || '')) ? str(i.url, 500) : '';
  if ('cat' in i) o.cat = CATS.indexOf(i.cat) >= 0 ? i.cat : 'food';
  if ('price' in i) { const p = parseFloat(i.price); o.price = isFinite(p) && p >= 0 && p < 100000 ? String(Math.round(p * 100) / 100) : ''; }
  if ('store' in i) o.store = str(i.store, 40);
  if ('got' in i) o.got = i.got ? 'true' : 'false';
  return o;
}
function findItem(id) {
  const r = all('Items').find(function (x) { return x.id === id; });
  if (!r) throw new Error('item_not_found');
  return r;
}

/* ---------- actions ---------- */
function handle(b) {
  switch (b.action) {
    case 'state': {
      const admin = isAdmin(b);
      const ms = all('Members');
      const res = {
        items: all('Items').map(toItem),
        members: ms.map(function (m) { return { id: m.id, name: m.name, paid: m.paid === 'true', emailed: Number(m.emailed) || 0, joined: Number(m.joined) || 0 }; }),
        payTo: setting('payTo'),
        signedIn: !!(b.id && b.token && ms.some(function (m) { return m.id === b.id && m.token === b.token; })),
        admin: admin,
      };
      const mine = ms.find(function (m) { return m.id === b.id && m.token === b.token; });
      if (mine) res.myEmail = mine.email;
      if (admin) { res.emails = {}; ms.forEach(function (m) { res.emails[m.id] = m.email; }); }
      return res;
    }
    case 'join': {
      const name = str(b.name, 60), email = str(b.email, 120).toLowerCase();
      if (!name || !validEmail(email)) throw new Error('name_and_email_required');
      const ex = all('Members').find(function (m) { return m.email.toLowerCase() === email; });
      if (ex) { patch('Members', ex._row, { name: name }); return { id: ex.id, token: ex.token }; }
      const m = { id: Utilities.getUuid(), name: name, email: email, token: Utilities.getUuid(), joined: Date.now(), paid: 'false', emailed: '' };
      insert('Members', m);
      return { id: m.id, token: m.token };
    }
    case 'updateMe': {
      const m = member(b);
      const name = str(b.name, 60), email = str(b.email, 120).toLowerCase();
      if (!name || !validEmail(email)) throw new Error('name_and_email_required');
      if (all('Members').some(function (x) { return x.id !== m.id && x.email.toLowerCase() === email; })) throw new Error('email_taken');
      patch('Members', m._row, { name: name, email: email });
      return { ok: true };
    }
    case 'addItem': {
      const m = member(b);
      const f = cleanFields(Object.assign({ name: '', qty: '1', url: '', cat: 'food', price: '', store: '', got: false }, b.item || {}));
      f.id = Utilities.getUuid(); f.by = m.id; f.created = Date.now(); f.bring = b.item && b.item.mine ? m.id : '';
      insert('Items', f);
      return { ok: true, id: f.id };
    }
    case 'updateItem': {
      const m = member(b);
      const r = findItem(b.itemId);
      const f = cleanFields(b.fields || {});
      if (b.fields && 'bring' in b.fields) {
        const v = String(b.fields.bring || '');
        if (v && v !== m.id) throw new Error('bad_request');
        if (!v && r.bring && r.bring !== m.id && !isAdmin(b)) throw new Error('only_organiser_can_change');
        f.bring = v;
      }
      patch('Items', r._row, f);
      return { ok: true };
    }
    case 'deleteItem': {
      member(b);
      const r = findItem(b.itemId);
      sheet('Items').deleteRow(r._row);
      return { ok: true, item: toItem(r) };
    }
    case 'restoreItem': {
      member(b);
      const i = b.item || {};
      if (!i.id || all('Items').some(function (x) { return x.id === i.id; })) return { ok: true };
      const f = cleanFields(i);
      f.id = str(i.id, 60); f.by = str(i.by, 60); f.bring = str(i.bring, 60); f.created = Number(i.created) || Date.now();
      insert('Items', f);
      return { ok: true };
    }
    case 'checkAdmin':
      return { ok: isAdmin(b) };
    case 'setPaid': {
      needAdmin(b);
      const m = all('Members').find(function (x) { return x.id === b.memberId; });
      if (!m) throw new Error('member_not_found');
      patch('Members', m._row, { paid: b.paid ? 'true' : 'false' });
      return { ok: true };
    }
    case 'removeMember': {
      needAdmin(b);
      const m = all('Members').find(function (x) { return x.id === b.memberId; });
      if (m) sheet('Members').deleteRow(m._row);
      return { ok: true };
    }
    case 'setPayTo': {
      needAdmin(b);
      const v = str(b.payTo, 200);
      const r = all('Settings').find(function (x) { return x.key === 'payTo'; });
      if (r) patch('Settings', r._row, { value: v }); else insert('Settings', { key: 'payTo', value: v });
      return { ok: true };
    }
    case 'setPrices': { // used by Claude to fill in store links and prices
      needAdmin(b);
      (b.prices || []).forEach(function (p) {
        const r = all('Items').find(function (x) { return x.id === p.id; });
        if (r) patch('Items', r._row, cleanFields({ price: p.price, url: p.url || r.url, store: p.store || '' }));
      });
      return { ok: true };
    }
    case 'send': {
      needAdmin(b);
      const subject = str(b.subject, 150) || 'Camping trip: what you owe';
      const ms = all('Members');
      const results = {};
      (b.messages || []).slice(0, 50).forEach(function (msg) {
        const m = ms.find(function (x) { return x.id === msg.id; });
        if (!m || !validEmail(m.email)) { results[msg.id] = 'no_email'; return; }
        try {
          MailApp.sendEmail({ to: m.email, subject: subject, body: String(msg.body || '').slice(0, 5000), name: 'Camping trip' });
          patch('Members', m._row, { emailed: Date.now() });
          results[msg.id] = 'sent';
        } catch (x) {
          results[msg.id] = 'failed: ' + String((x && x.message) || x);
        }
      });
      return { ok: true, results: results };
    }
  }
  throw new Error('unknown_action');
}
