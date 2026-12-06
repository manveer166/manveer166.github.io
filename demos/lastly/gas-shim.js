// Lastly demo: just enough of Google Apps Script, in the browser, to run Lastly's real server code
// (code.js is Code.gs, unchanged). Drive, Docs, properties and mail are pretend and live in this
// browser's storage, so the page behaves exactly like the real one without a Google account.
(function () {
  'use strict';
  const KEY = 'lastly.demo.gas.v1';
  const EMAIL = 'you@example.com';
  let DB;
  try { DB = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { DB = null; }
  if (!DB || !DB.files) DB = { user: {}, script: {}, cache: {}, files: {}, seq: 1, triggers: [], outbox: [], seeded: false };
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(DB)); }
    catch (e) {            // out of room: drop the biggest pictures first, keep the data
      const big = Object.values(DB.files).filter(f => f.b64 && f.b64.length > 20000).sort((a, b) => b.b64.length - a.b64.length);
      for (const f of big) { f.b64 = ''; f.dropped = true; try { localStorage.setItem(KEY, JSON.stringify(DB)); return; } catch (err) { /* keep going */ } }
    }
  }
  window.LastlyDemo = { save, reset() { localStorage.removeItem(KEY); location.reload(); }, outbox: () => DB.outbox, get db() { return DB; } };

  /* ---------- bytes ---------- */
  const enc = new TextEncoder(), dec = new TextDecoder();
  const toBytes = x => typeof x === 'string' ? Array.from(enc.encode(x)) : Array.from(x || [], v => v & 255);
  const b64 = bytes => { let s = ''; const a = toBytes(bytes); for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.slice(i, i + 8192)); return btoa(s); };
  const unb64 = s => Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

  // A small, synchronous SHA-256 for Utilities.computeDigest.
  function sha256(bytes) {
    const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    const m = toBytes(bytes), l = m.length * 8; m.push(0x80); while (m.length % 64 !== 56) m.push(0);
    for (let i = 7; i >= 0; i--) m.push(Math.floor(l / Math.pow(2, i * 8)) & 255);
    let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const r = (x, n) => (x >>> n) | (x << (32 - n)), w = new Array(64);
    for (let i = 0; i < m.length; i += 64) {
      for (let t = 0; t < 16; t++) w[t] = (m[i + t * 4] << 24) | (m[i + t * 4 + 1] << 16) | (m[i + t * 4 + 2] << 8) | m[i + t * 4 + 3];
      for (let t = 16; t < 64; t++) { const s0 = r(w[t - 15], 7) ^ r(w[t - 15], 18) ^ (w[t - 15] >>> 3), s1 = r(w[t - 2], 17) ^ r(w[t - 2], 19) ^ (w[t - 2] >>> 10); w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0; }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let t = 0; t < 64; t++) {
        const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h = h.map((v, k) => (v + [a, b, c, d, e, f, g, hh][k]) | 0);
    }
    const out = []; h.forEach(v => out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255));
    return out.map(v => v > 127 ? v - 256 : v);        // Apps Script hands back signed bytes
  }

  /* ---------- Blob ---------- */
  function Blob(bytesB64, type, name) { this._b = bytesB64 || ''; this._t = type || 'application/octet-stream'; this._n = name || ''; }
  Blob.prototype = {
    getBytes() { return unb64(this._b); }, getDataAsString() { return dec.decode(new Uint8Array(unb64(this._b))); },
    getContentType() { return this._t; }, setContentType(t) { this._t = t; return this; },
    getName() { return this._n; }, setName(n) { this._n = n; return this; }, copyBlob() { return new Blob(this._b, this._t, this._n); }, getBlob() { return this; }
  };

  /* ---------- Drive ---------- */
  const FOLDER = 'application/vnd.google-apps.folder', DOC = 'application/vnd.google-apps.document';
  const newId = p => (p || '1d') + (DB.seq++).toString(36).padStart(5, '0') + Math.random().toString(36).slice(2, 12);
  const it = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  function make(name, mime, parent, b64data) {
    const f = { id: newId(mime === FOLDER ? '1f' : '1d'), name: String(name), mime, parent: parent || 'root', b64: b64data || '', created: Date.now(), updated: Date.now(), trashed: false, description: '' };
    DB.files[f.id] = f; return f;
  }
  function wrap(f) {
    const touch = () => { f.updated = Date.now(); };
    const common = {
      getId: () => f.id, getName: () => f.name, setName(n) { f.name = String(n); touch(); return this; },
      getDescription: () => f.description, setDescription(d) { f.description = String(d); return this; },
      getLastUpdated: () => new Date(f.updated), getDateCreated: () => new Date(f.created),
      setTrashed(t) { f.trashed = !!t; touch(); return this; }, isTrashed: () => f.trashed,
      moveTo(folder) { f.parent = folder.getId(); touch(); return this; },
      getParents: () => it(f.parent && DB.files[f.parent] ? [wrap(DB.files[f.parent])] : []),
      addEditor() { return this; }, addEditors() { return this; }, addViewer() { return this; }, addViewers() { return this; },
      removeEditor() { return this; }, removeViewer() { return this; }, getEditors: () => [], getViewers: () => [],
      setSharing() { return this; }, getOwner: () => ({ getEmail: () => EMAIL }), getSharingAccess: () => 'PRIVATE',
    };
    if (f.mime === FOLDER) return Object.assign(common, {
      getUrl: () => 'https://drive.google.com/drive/folders/' + f.id, getMimeType: () => FOLDER, getSize: () => 0,
      createFolder: n => wrap(make(n, FOLDER, f.id)),
      createFile(a, content, mime) {
        if (a instanceof Blob) return wrap(make(a.getName() || 'Untitled', a.getContentType(), f.id, a._b));
        return wrap(make(a, mime || 'text/plain', f.id, b64(String(content || ''))));
      },
      addFile(file) { DB.files[file.getId()].parent = f.id; return this; }, removeFile() { return this; },
      getFiles: () => it(Object.values(DB.files).filter(x => x.parent === f.id && !x.trashed && x.mime !== FOLDER).sort((a, b) => b.updated - a.updated).map(wrap)),
      getFolders: () => it(Object.values(DB.files).filter(x => x.parent === f.id && !x.trashed && x.mime === FOLDER).map(wrap)),
      searchFiles: () => it([]), searchFolders: () => it([]),
    });
    return Object.assign(common, {
      getUrl: () => f.mime === DOC ? 'https://docs.google.com/document/d/' + f.id + '/edit' : 'https://drive.google.com/file/d/' + f.id + '/view',
      getMimeType: () => f.mime, getSize: () => f.b64 ? Math.floor(f.b64.length * 3 / 4) : (f.text || '').length,
      getBlob: () => new Blob(f.b64, f.mime, f.name), getAs: () => new Blob(f.b64, f.mime, f.name),
      setContent(s) { f.b64 = b64(String(s)); touch(); return this; },
      getThumbnail: () => /^image\//.test(f.mime) && f.b64 ? new Blob(f.b64, f.mime, f.name) : null,
      makeCopy(name, folder) { return wrap(make(name || f.name, f.mime, folder ? folder.getId() : f.parent, f.b64)); },
    });
  }
  const get = (id, folder) => {
    const f = DB.files[String(id)];
    if (!f || (folder ? f.mime !== FOLDER : f.mime === FOLDER)) throw new Error('No item with the given ID could be found, or you do not have permission to access it.');
    return wrap(f);
  };
  window.DriveApp = {
    createFolder: n => wrap(make(n, FOLDER, 'root')),
    createFile(a, content, mime) { return a instanceof Blob ? wrap(make(a.getName(), a.getContentType(), 'root', a._b)) : wrap(make(a, mime || 'text/plain', 'root', b64(String(content || '')))); },
    getFolderById: id => get(id, true), getFileById: id => get(id, false),
    getRootFolder: () => ({ getId: () => 'root', getFiles: () => it([]), getFolders: () => it([]) }),
    searchFiles: () => it([]), searchFolders: () => it([]), getFiles: () => it([]), getFolders: () => it([]),
    Access: new Proxy({}, { get: (_, k) => k }), Permission: new Proxy({}, { get: (_, k) => k }),
  };

  /* ---------- Docs: a document that keeps its text and ignores the formatting ---------- */
  const chain = (store, text) => new Proxy({}, {
    get(_, k) {
      if (k === 'getWidth' || k === 'getHeight') return () => 400;
      if (k === 'getText') return () => text || '';
      if (k === 'getParagraphs') return () => [chain(store, '')];
      if (k === 'getNumChildren') return () => 0;
      if (k === 'clear') return () => { store.text = ''; return chain(store); };
      if (k === 'appendParagraph' || k === 'setText') return t => { store.text = (store.text ? store.text + '\n' : '') + String(t); return chain(store, String(t)); };
      if (typeof k === 'symbol') return undefined;
      return () => chain(store, text);
    }
  });
  window.DocumentApp = {
    create(title) {
      const f = make(title, DOC, 'root', ''); const store = { text: '' };
      return { getId: () => f.id, getUrl: () => 'https://docs.google.com/document/d/' + f.id + '/edit', getName: () => f.name, setName(n) { f.name = n; return this; },
        getBody: () => chain(store), saveAndClose() { f.b64 = b64(store.text); f.updated = Date.now(); } };
    },
    openById(id) {
      const f = DB.files[id]; if (!f) throw new Error('Document is missing');
      const store = { text: '' };
      return { getId: () => f.id, getUrl: () => 'https://docs.google.com/document/d/' + f.id + '/edit', getName: () => f.name, setName(n) { f.name = n; return this; },
        getBody: () => chain(store), saveAndClose() { f.b64 = b64(store.text); f.updated = Date.now(); } };
    },
    Attribute: new Proxy({}, { get: (_, k) => k }), HorizontalAlignment: new Proxy({}, { get: (_, k) => k }), ParagraphHeading: new Proxy({}, { get: (_, k) => k }),
  };

  /* ---------- properties, locks, cache ---------- */
  const props = bag => ({
    getProperty: k => (k in DB[bag] ? DB[bag][k] : null), setProperty(k, v) { DB[bag][k] = String(v); return this; },
    deleteProperty(k) { delete DB[bag][k]; return this; }, getProperties: () => Object.assign({}, DB[bag]), getKeys: () => Object.keys(DB[bag]),
    setProperties(o, wipe) { if (wipe) DB[bag] = {}; for (const k in o) DB[bag][k] = String(o[k]); return this; }, deleteAllProperties() { DB[bag] = {}; return this; },
  });
  window.PropertiesService = { getUserProperties: () => props('user'), getScriptProperties: () => props('script'), getDocumentProperties: () => props('user') };
  const lock = { tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true };
  window.LockService = { getUserLock: () => lock, getScriptLock: () => lock, getDocumentLock: () => lock };
  const cache = { get: k => DB.cache[k] || null, put(k, v) { DB.cache[k] = String(v); }, remove(k) { delete DB.cache[k]; }, getAll: ks => { const o = {}; ks.forEach(k => { if (DB.cache[k]) o[k] = DB.cache[k]; }); return o; }, putAll(o) { Object.assign(DB.cache, o); }, removeAll(ks) { ks.forEach(k => delete DB.cache[k]); } };
  window.CacheService = { getUserCache: () => cache, getScriptCache: () => cache, getDocumentCache: () => cache };

  /* ---------- who you are, time, triggers, mail ---------- */
  window.Session = { getActiveUser: () => ({ getEmail: () => EMAIL }), getEffectiveUser: () => ({ getEmail: () => EMAIL }), getScriptTimeZone: () => 'Europe/London', getTemporaryActiveUserKey: () => 'demo' };
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function formatDate(date, tz, fmt) {
    const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', weekday: 'long' })
      .formatToParts(date).forEach(x => { p[x.type] = x.value; });
    const pad = n => String(n).padStart(2, '0'), H = +p.hour, M = +p.month;
    const T = { yyyy: p.year, yy: String(p.year).slice(2), MMMM: MONTHS[M - 1], MMM: MONTHS[M - 1].slice(0, 3), MM: pad(M), M: String(M), dd: pad(p.day), d: String(+p.day),
      EEEE: p.weekday, EEE: p.weekday.slice(0, 3), HH: pad(H), H: String(H), hh: pad(H % 12 || 12), h: String(H % 12 || 12), mm: pad(p.minute), ss: pad(p.second), a: H < 12 ? 'AM' : 'PM', z: 'GMT', Z: '+0000', XXX: 'Z' };
    return String(fmt).replace(/'([^']*)'|yyyy|yy|MMMM|MMM|MM|M|dd|d|EEEE|EEE|HH|H|hh|h|mm|ss|a|XXX|z|Z/g, (m, lit) => lit !== undefined ? lit : T[m]);
  }
  window.Utilities = {
    formatDate, getUuid: () => (crypto.randomUUID ? crypto.randomUUID() : newId('u')), sleep() {},
    newBlob: (data, type, name) => new Blob(b64(data == null ? '' : data), type, name),
    base64Encode: b64, base64EncodeWebSafe: x => b64(x).replace(/\+/g, '-').replace(/\//g, '_'), base64Decode: unb64, base64DecodeWebSafe: unb64,
    computeDigest: (alg, x) => sha256(x), computeHmacSha256Signature: (x) => sha256(x), DigestAlgorithm: { SHA_256: 'SHA_256', MD5: 'MD5', SHA_1: 'SHA_1' },
    Charset: { UTF_8: 'UTF_8' }, jsonStringify: JSON.stringify, jsonParse: JSON.parse,
  };
  window.ScriptApp = {
    getProjectTriggers: () => DB.triggers.map(t => ({ getHandlerFunction: () => t.fn, getUniqueId: () => t.id })),
    newTrigger: fn => { const b = { timeBased: () => b, everyHours: () => b, everyMinutes: () => b, atHour: () => b, everyDays: () => b, create() { DB.triggers.push({ fn, id: newId('t') }); return b; } }; return b; },
    deleteTrigger: t => { DB.triggers = DB.triggers.filter(x => x.id !== t.getUniqueId()); },
    getOAuthToken: () => 'demo', getService: () => ({ getUrl: () => location.href }), AuthMode: {},
  };
  const mail = o => { DB.outbox.unshift({ at: Date.now(), to: o.to || '', subject: o.subject || '' }); DB.outbox.length = Math.min(DB.outbox.length, 30); };
  window.MailApp = { getRemainingDailyQuota: () => 100, sendEmail(o, subject) { if (typeof o === 'string') mail({ to: o, subject }); else mail(o); } };
  window.GmailApp = { search: () => [], getMessagesForThreads: () => [], sendEmail(to, subject) { mail({ to, subject }); }, getAliases: () => [] };
  const noNet = () => { throw new Error('That part talks to Google directly. Open the real Lastly to try it.'); };
  window.UrlFetchApp = { fetch: noNet, fetchAll: noNet };
  window.People = { People: { get: () => ({ photos: [] }), Connections: { list: () => ({ connections: [] }) }, searchContacts: () => ({ results: [] }) } };
  window.HtmlService = new Proxy({}, { get: () => noNet }); window.ContentService = new Proxy({}, { get: () => noNet });
  window.Logger = { log() {} };

  /* ---------- google.script.run: the page's way in ---------- */
  function runner(ok, fail) {
    return new Proxy({}, {
      get(_, k) {
        if (k === 'withSuccessHandler') return f => runner(f, fail);
        if (k === 'withFailureHandler') return f => runner(ok, f);
        if (k === 'withUserObject') return () => runner(ok, fail);
        return (...args) => setTimeout(() => {
          let r;
          try { r = window.GAS[k](...args); save(); } catch (e) { if (fail) fail(e); return; }
          if (ok) ok(r === undefined ? null : JSON.parse(JSON.stringify(r)));
        }, 160 + Math.random() * 140);
      }
    });
  }
  window.google = { script: { run: runner(null, null), host: { close() {}, origin: location.origin, setHeight() {}, setWidth() {} }, url: { getLocation(cb) { cb({ hash: '', parameter: {}, parameters: {} }); } } } };
})();
