// Lastly's server code (Code.gs), unchanged, run by gas-shim.js for the demo.
// Wrapped so its names don't clash with the page's; the functions the page calls are handed out at the end.
(function () {
/**
 * DEADBOX
 * A dead man's switch that anyone can use with their Google account.
 *
 * One web app, published once. Each person who opens it signs in with Google and
 * the web app runs as them: their Lastly lives in their own Drive, its emails go
 * from their own Gmail, and its hourly timer runs under their own account.
 *
 * Two deployments of this same project:
 *   App   — Execute as: User accessing the web app. Who has access: Anyone with a Google account.
 *   Links — Execute as: Me. Who has access: Anyone.
 *           Handles check-in, pause and report links, Home Assistant and the Android app.
 *           It only records events; each owner's own timer acts on them.
 */

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const FREE = { people: 3, messages: 3, groups: 1 };
const EVERYONE = '*';
const ANDROID_PACKAGE = 'com.msahota.deadbox';
const CHUNK = 4 * 1024 * 1024;          // upload chunk; Drive wants multiples of 256 KB
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024;
const LETTER_FONT = 'EB Garamond';
const OLD_NAME = 'Dead' + 'box';
const OLD_HANDOVER = 'You are one of the people I chose to take over my affairs. You now have edit access to my ' + OLD_NAME + ' vault in Google Drive, which holds everything I set aside. Each person I named has also been sent their own message and the folders meant for them.';

/** The starting point for the letter everyone reads. */
function letterTemplate_(name) {
  return 'Hi everyone,\n\n' +
    'I set this up so that if anything happened to me, you would hear it from me, and nobody would have to go hunting for anything.\n\n' +
    'I\'ve left something personal for each of you in here: photos, files and a few words, sorted so that each of you gets what was meant for you.\n\n' +
    'Thank you. For your time, your patience, the laughs and everything in between. I was lucky to have every one of you.\n\n' +
    'Look after each other.\n\n' + (name || '');
}

const DEFAULT_SETTINGS = {
  firstNudgeDays: 7,
  nudgeEveryDays: 2,
  trustedAlertDays: 14,
  triggerDays: 28,
  reportGraceHours: 72,
  holdDays: 30,
  snoozeUntil: '',
  quietHours: '21-9',
  timeZone: 'Europe/London',
  monthlyStatus: true,
  testMode: true,
  confirmRelease: false,
  confirmFallbackDays: 60,
  findable: true,
  footer: 'This was sent automatically by a system I set up in advance. Anything shared here lives in my Google account, which will be closed at some point, so please download or copy anything you want to keep.',
  filesNote: 'I set aside some files for you in Google Drive. The links below open them.',
  handover: 'You are one of the people I chose to take over my affairs. You now have edit access to everything I set aside in Google Drive, and my instructions for you are in Lastly. Each person I named has also been sent their own letter and the boxes meant for them.',
};

// ─────────────────────────── Entry points ───────────────────────────

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.u) return linkPage_(p);
  if (!isSelf_()) {
    return page_('Lastly', '<p>Open Lastly from its main address and sign in with your Google account.</p>');
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Lastly')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Home Assistant, the Android app and scripts: POST {u, a, k} as JSON or query string. */
function doPost(e) {
  const p = Object.assign({}, (e && e.parameter) || {});
  try {
    if (e && e.postData && e.postData.contents) Object.assign(p, JSON.parse(e.postData.contents));
  } catch (err) { /* query string only */ }
  const res = handleLink_(String(p.u || ''), String(p.a || p.action || ''), String(p.k || p.key || ''));
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

/** The Android app draws this same page, fetched through the Apps Script API as the signed-in user. */
function appPage() {
  if (!isSelf_()) throw new Error('Sign in to Lastly with your Google account.');
  return HtmlService.createHtmlOutputFromFile('Index').getContent();
}

/** Button on a link page. */
function linkAction(uid, action, key) {
  const res = handleLink_(String(uid), String(action), String(key));
  if (!res.ok) throw new Error(res.message);
  return res.message;
}

/** Everything the web app does for the signed-in owner. */
function api(action, payload) {
  if (!isSelf_()) return { ok: false, error: 'Please open Lastly while signed in to your Google account.' };
  try {
    if (action === 'uploadChunk') return Object.assign({ ok: true }, uploadChunk_(payload || {}));
    if (action === 'thumbs') return { ok: true, thumbs: thumbs_(((payload || {}).ids || []).map(String)) };
    if (action === 'photosPoll') return Object.assign({ ok: true }, photosPoll_(String((payload || {}).session || '')));
  } catch (e) {
    return { ok: false, error: e.message };
  }
  const lock = LockService.getUserLock();
  if (!lock.tryLock(25000)) return { ok: false, error: 'Lastly is busy. Try again in a moment.' };
  try {
    return apiInner_(String(action), payload || {});
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    lock.releaseLock();
  }
}

/** Hourly, per user. Safe to call any time: it only does what is already due. */
function tick() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(20000)) return;
  try {
    const ctx = loadCtx_();
    if (!ctx) return;
    applyEvents_(ctx);
    tickCtx_(ctx);
    saveCtx_(ctx);
    publish_(ctx);
  } finally {
    lock.releaseLock();
  }
}

/** Run once from the script editor by whoever publishes Lastly. */
function claimAdmin() {
  const c = config_();
  const me = effective_();
  if (c.adminEmails.length && c.adminEmails.indexOf(me) < 0) throw new Error('An admin is already set.');
  if (c.adminEmails.indexOf(me) < 0) c.adminEmails.push(me);
  saveConfig_(c);
  return 'Admin: ' + me;
}

function adminApi(action, payload) {
  if (!isAdmin_()) return { ok: false, error: 'Not allowed.' };
  const c = config_();
  if (action === 'save') {
    const p = payload || {};
    ['appUrl', 'linksUrl', 'licenceProvider', 'productId', 'checkoutUrl', 'priceText', 'supportEmail'].forEach(k => {
      if (k in p) c[k] = String(p[k] || '').trim();
    });
    if ('paywall' in p) c.paywall = p.paywall === true;
    if ('compEmails' in p) c.compEmails = String(p.compEmails || '').split(/[\s,;]+/).map(lc_).filter(x => /@/.test(x));
    c.appUrl = c.appUrl.replace(/[?#].*$/, '');
    c.linksUrl = c.linksUrl.replace(/[?#].*$/, '');
    saveConfig_(c);
  }
  return { ok: true, config: c, users: Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(k => k.indexOf('U_') === 0).length };
}

// ─────────────────────────── Owner API ───────────────────────────

function apiInner_(action, p) {
  if (action === 'setup') {
    setupUser_(String(p.name || '').trim(), String(p.timeZone || '').trim());
  } else if (!uprops_().getProperty('DATA_ID')) {
    return { ok: true, setup: true, email: me_(), plan: plan_(), isAdmin: isAdmin_() };
  }
  const ctx = loadCtx_();
  if (!ctx) return { ok: true, setup: true, email: me_(), plan: plan_(), isAdmin: isAdmin_() };
  applyEvents_(ctx);
  let message = '';
  const extra = {};
  const d = ctx.data;

  switch (action) {
    case 'setup':
    case 'boot':
      maybeRecheckLicence_();
      migrate_(ctx);
      if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'tick')) installTrigger_();
      googlePhoto_(ctx, false);
      break;
    case 'googlePhoto':
      googlePhoto_(ctx, true);
      message = 'Using your Google account photo.';
      break;
    case 'saveWishes':
      message = saveWishes_(ctx, p.wishes || {});
      break;
    case 'saveInstructions':
      message = saveInstructions_(ctx, p.instructions || {});
      break;
    case 'peerAct':
      message = peerAct_(ctx, String(p.uid || ''), String(p.a || ''));
      break;
    case 'peerRead':
      extra.read = peerRead_(String(p.uid || ''), String(p.kind || ''));
      break;
    case 'suggestPeople':
      extra.suggestions = suggestPeople_(ctx, !!p.fresh);
      break;
    case 'suggestFiles':
      extra.files = suggestFiles_(ctx, String(p.box || ''));
      break;
    case 'copyIn':
      message = copyIn_(ctx, String(p.box || ''), (p.ids || []).map(String));
      extra.boxes = boxList_(ctx);
      break;
    case 'photosStart':
      Object.assign(extra, photosStart_(ctx, String(p.box || '')));
      break;
    case 'photosImport':
      Object.assign(extra, photosImport_(ctx, p));
      if (!extra.next) extra.boxes = boxList_(ctx);
      break;
    case 'checkin':
      message = checkIn_(ctx, ctx.now, 'web app');
      break;
    case 'saveProfile':
      d.profile.name = clean_(p.name, 80) || d.profile.name;
      d.profile.altEmail = validEmailOrBlank_(p.altEmail, 'Second email');
      d.profile.pushUrl = clean_(p.pushUrl, 300);
      message = 'Saved.';
      break;
    case 'saveSettings':
      saveSettings_(ctx, p.settings || {});
      message = 'Settings saved.';
      break;
    case 'savePerson':
      message = savePerson_(ctx, p.person || {});
      break;
    case 'deletePerson':
      message = deletePerson_(ctx, String(p.id));
      break;
    case 'saveGroup':
      message = saveGroup_(ctx, p.group || {});
      break;
    case 'deleteGroup':
      message = deleteGroup_(ctx, String(p.id));
      break;
    case 'saveMessage':
      message = saveMessage_(ctx, p.message || {});
      break;
    case 'deleteMessage':
      d.messages = d.messages.filter(m => m.id !== String(p.id));
      message = 'Email removed.';
      break;
    case 'preview':
      message = preview_(ctx, p.id ? String(p.id) : '');
      break;
    case 'testRelease':
      if (!d.settings.testMode) throw new Error('Turn on test mode first. A test release only runs in test mode.');
      fire_(ctx, 'test release from the web app');
      processReleases_(ctx);
      message = 'Test release started. Anything due now is in your inbox. Delayed emails follow on schedule until you reset.';
      break;
    case 'reset':
      saveState_(ctx, { STATE: 'ARMED', LAST_CHECKIN: ctx.now, HOLD_UNTIL: 0, PENDING_SINCE: 0, RELEASED_AT: 0, LAST_NUDGE_AT: 0, TRUSTED_ALERTED_AT: 0, CONFIRM_ASKED_AT: 0 });
      d.run.sent = {};
      log_(ctx, 'Reset', 'Clock restarted and release history cleared.');
      message = 'Reset. The clock starts again from now.';
      break;
    case 'undoSharing':
      message = undoSharing_(ctx);
      break;
    case 'activateLicence':
      message = activateLicence_(String(p.key || '').trim());
      break;
    case 'removeLicence':
      uprops_().deleteProperty('LICENCE');
      message = 'Licence removed from this account.';
      break;
    case 'rotateTrusted':
      ctx.keys.trusted = newKey_();
      uprops_().setProperty('KEYS', JSON.stringify(ctx.keys));
      registryKeys_(ctx);
      message = 'New pause and report links made. The old ones no longer work, so send the new ones to the people who check on you.';
      break;
    case 'rotatePhone':
      ctx.keys.app = newKey_();
      uprops_().setProperty('KEYS', JSON.stringify(ctx.keys));
      registryKeys_(ctx);
      message = 'Phone unpaired. Pair it again with the new code.';
      break;
    case 'repair':
      installTrigger_();
      message = 'Hourly timer reinstalled.';
      break;
    case 'saveLetter':
      message = saveLetter_(ctx, p.letter || {});
      break;
    case 'setPhoto':
      message = setPhoto_(ctx, p);
      break;
    case 'boxes':
      extra.boxes = boxList_(ctx);
      break;
    case 'uploadStart':
      Object.assign(extra, uploadStart_(ctx, p));
      break;
    case 'moveItems':
      message = moveItems_(ctx, p.items || [], String(p.to || ''));
      extra.boxes = boxList_(ctx);
      break;
    case 'trashItems':
      message = trashItems_(ctx, p.items || []);
      extra.boxes = boxList_(ctx);
      break;
    case 'addFromDrive':
      message = addFromDrive_(ctx, String(p.box || ''), String(p.url || ''));
      extra.boxes = boxList_(ctx);
      break;
    case 'deleteDeadbox':
      return deleteDeadbox_(ctx);
    default:
      throw new Error('Unknown action: ' + action);
  }
  saveCtx_(ctx);
  publish_(ctx);
  if (action === 'boot' || action === 'setup' || action === 'setPhoto' || action === 'googlePhoto') extra.photo = photoData_(d);
  return Object.assign({ ok: true, message: message, view: view_(ctx) }, extra);
}

function setupUser_(name, timeZone) {
  const p = uprops_();
  if (p.getProperty('DATA_ID')) return;
  const now = nowMs_();
  const root = DriveApp.createFolder('Lastly');
  root.setDescription('Lastly. If you stop checking in, each person gets the boxes inside Vault that you chose for them.');
  const vault = root.createFolder('Vault');
  const everyone = vault.createFolder('Everyone');
  const people = vault.createFolder('People');
  const settings = Object.assign({}, DEFAULT_SETTINGS);
  if (timeZone && /^[A-Za-z_]+\/[A-Za-z0-9_\/+-]+$/.test(timeZone)) settings.timeZone = timeZone;
  const data = {
    v: 4,
    profile: { name: name || me_().split('@')[0], altEmail: '', pushUrl: '', photoId: '', photoTried: false },
    settings: settings,
    letter: { on: false, subject: '', title: '', body: letterTemplate_(name || ''), docId: '', savedAt: 0 },
    wishes: { body: WISHES_TEMPLATE, to: [], docId: '', savedAt: 0 },
    instructions: { body: INSTRUCTIONS_TEMPLATE, docId: '', savedAt: 0 },
    counts: {},
    people: [],
    groups: [],
    messages: [],
    vault: { rootId: root.getId(), vaultId: vault.getId(), everyoneId: everyone.getId(), peopleId: people.getId() },
    run: { sent: {}, shares: [], early: [] },
    log: [{ at: now, ev: 'Set up', detail: 'Lastly created. Test mode is on.' }],
  };
  const file = root.createFile('deadbox-data.json', JSON.stringify(data, null, 1), 'application/json');
  const keys = { owner: newKey_(), trusted: newKey_(), app: newKey_() };
  const uid = newKey_().slice(0, 16);
  p.setProperties({
    UID: uid, DATA_ID: file.getId(), KEYS: JSON.stringify(keys),
    STATE: 'ARMED', LAST_CHECKIN: String(now), LAST_STATUS_MONTH: monthKey_(now, settings.timeZone),
  });
  regUpdate_(uid, r => {
    r.k = { o: hash_(keys.owner), t: hash_(keys.trusted), a: hash_(keys.app) };
    r.ev = [];
  });
  installTrigger_();
}

function deleteDeadbox_(ctx) {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t); });
  const reg = regGet_(ctx.uid);
  indexPeers_(ctx.uid, reg && reg.p ? reg.p.map(x => x.h) : [], [], ownerEmail_(), false);
  PropertiesService.getScriptProperties().deleteProperty('U_' + ctx.uid);
  uprops_().deleteAllProperties();
  return { ok: true, setup: true, email: me_(), plan: plan_(), isAdmin: isAdmin_(), message: 'Lastly switched off. Your Lastly folder is still in your Drive; delete it there if you want.' };
}

function installTrigger_() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('tick').timeBased().everyHours(1).create();
}

// ─────────────────────────── People, groups, emails ───────────────────────────

function savePerson_(ctx, x) {
  const d = ctx.data;
  const email = String(x.email || '').trim();
  if (!isEmail_(email)) throw new Error('Enter a valid email address.');
  const name = clean_(x.name, 80) || email;
  const roles = (x.roles || []).filter(r => r === 'checker' || r === 'executor');
  const groups = (x.groups || []).map(String).filter(g => d.groups.some(gr => gr.id === g));
  let person = d.people.filter(q => q.id === x.id)[0];
  const dupe = d.people.filter(q => q.email.toLowerCase() === email.toLowerCase() && q.id !== (person && person.id))[0];
  if (dupe) throw new Error(dupe.name + ' already has that email.');
  if (!person) {
    if (!isPro_() && d.people.length >= FREE.people) throw new Error('The free plan covers ' + FREE.people + ' people. Upgrade to Pro for more.');
    person = { id: newId_('p'), folderId: '' };
    d.people.push(person);
  }
  const renamed = person.name && person.name !== name;
  person.letter = Object.assign({ mode: 'shared', body: '', docId: '' }, person.letter || {});
  Object.assign(person, { name: name, email: email, roles: roles, groups: groups, ownFolder: !!x.ownFolder });
  if (person.ownFolder && !person.folderId) {
    person.folderId = DriveApp.getFolderById(d.vault.peopleId).createFolder(name).getId();
  } else if (renamed && person.folderId) {
    tryRename_(person.folderId, name);
  }
  if (x.letter) {
    const mode = x.letter.mode === 'own' ? 'own' : 'shared';
    const body = String(x.letter.body || '').slice(0, 30000);
    if (mode === 'own' && !body.trim()) throw new Error('Write ' + firstName_(name) + '\'s letter, or let them read the one for everyone.');
    person.letter.mode = mode;
    if (mode === 'own') {
      person.letter.body = body;
      person.letter.docId = writeLetterDoc_(ctx, person.letter.docId, personBox_(ctx, person), personalTitle_(d, person), body);
    } else if (person.letter.docId) {
      try { DriveApp.getFileById(person.letter.docId).setTrashed(true); } catch (e) { /* already gone */ }
      person.letter.docId = '';
    }
  } else if (renamed && person.letter.mode === 'own' && person.letter.docId) {
    person.letter.docId = writeLetterDoc_(ctx, person.letter.docId, personBox_(ctx, person), personalTitle_(d, person), person.letter.body);
  }
  log_(ctx, 'Person saved', name);
  return 'Saved ' + name + '.';
}

function deletePerson_(ctx, id) {
  const d = ctx.data;
  const person = d.people.filter(q => q.id === id)[0];
  if (!person) throw new Error('That person no longer exists. Refresh and try again.');
  d.people = d.people.filter(q => q.id !== id);
  d.messages.forEach(m => { m.to.people = m.to.people.filter(pid => pid !== id); });
  log_(ctx, 'Person removed', person.name);
  return 'Removed ' + person.name + (person.folderId ? '. Their private folder is still in your Vault; delete it in Drive if you want.' : '.');
}

function saveGroup_(ctx, x) {
  const d = ctx.data;
  const name = clean_(x.name, 60);
  if (!name) throw new Error('Give the group a name.');
  if (/^everyone$/i.test(name)) throw new Error('"Everyone" is built in. Pick another name.');
  let group = d.groups.filter(g => g.id === x.id)[0];
  if (!group) {
    if (!isPro_() && d.groups.length >= FREE.groups) throw new Error('The free plan covers ' + FREE.groups + ' group. Upgrade to Pro for more.');
    group = { id: newId_('g'), name: name, folderId: DriveApp.getFolderById(d.vault.vaultId).createFolder(name).getId() };
    d.groups.push(group);
  } else if (group.name !== name) {
    group.name = name;
    tryRename_(group.folderId, name);
  }
  if (Array.isArray(x.members)) {
    d.people.forEach(q => {
      const has = q.groups.indexOf(group.id) >= 0;
      const want = x.members.indexOf(q.id) >= 0;
      if (want && !has) q.groups.push(group.id);
      if (!want && has) q.groups = q.groups.filter(g => g !== group.id);
    });
  }
  log_(ctx, 'Group saved', name);
  return 'Saved ' + name + '.';
}

function deleteGroup_(ctx, id) {
  const d = ctx.data;
  const group = d.groups.filter(g => g.id === id)[0];
  if (!group) throw new Error('That group no longer exists. Refresh and try again.');
  d.groups = d.groups.filter(g => g.id !== id);
  d.people.forEach(q => { q.groups = q.groups.filter(g => g !== id); });
  d.messages.forEach(m => { m.to.groups = m.to.groups.filter(g => g !== id); });
  log_(ctx, 'Group removed', group.name);
  return 'Removed ' + group.name + '. Its folder is still in your Vault; move or delete it in Drive.';
}

function saveMessage_(ctx, x) {
  const d = ctx.data;
  const subject = clean_(x.subject, 200);
  if (!subject) throw new Error('Add a subject.');
  const delay = Number(x.delayDays);
  if (!isFinite(delay) || delay < 0 || delay > 3650) throw new Error('"Send after" must be between 0 and 3650 days.');
  const to = {
    people: (x.to && x.to.people || []).map(String).filter(id => d.people.some(q => q.id === id)),
    groups: (x.to && x.to.groups || []).map(String).filter(id => id === EVERYONE || d.groups.some(g => g.id === id)),
  };
  if (!to.people.length && !to.groups.length) throw new Error('Choose at least one person or group.');
  let msg = d.messages.filter(m => m.id === x.id)[0];
  if (!msg) {
    if (!isPro_() && d.messages.length >= FREE.messages) throw new Error('The free plan covers ' + FREE.messages + ' emails. Upgrade to Pro for more.');
    msg = { id: newId_('m') };
    d.messages.push(msg);
  }
  Object.assign(msg, {
    active: x.active !== false,
    to: to,
    subject: subject,
    body: String(x.body || '').slice(0, 20000),
    delayDays: delay,
    includeFolders: x.includeFolders !== false,
    links: String(x.links || '').slice(0, 4000),
  });
  log_(ctx, 'Email saved', subject);
  return 'Saved "' + subject + '".';
}

/** Every person an email reaches, once each. */
function recipients_(d, m) {
  const out = [];
  const seen = {};
  const add = q => {
    const k = q.email.toLowerCase();
    if (!seen[k]) { seen[k] = 1; out.push(q); }
  };
  m.to.people.forEach(id => d.people.filter(q => q.id === id).forEach(add));
  m.to.groups.forEach(g => d.people.filter(q => g === EVERYONE || q.groups.indexOf(g) >= 0).forEach(add));
  return out;
}

/** The Vault folders a person is allowed to see. Whoever takes over gets the whole Vault. */
function foldersFor_(d, q) {
  if (q.roles.indexOf('executor') >= 0) return [{ id: d.vault.vaultId, name: 'Whole vault', role: 'Editor' }];
  const out = [{ id: d.vault.everyoneId, name: 'Everyone', role: 'Viewer' }];
  q.groups.forEach(gid => d.groups.filter(g => g.id === gid && g.folderId).forEach(g => out.push({ id: g.folderId, name: g.name, role: 'Viewer' })));
  if (q.ownFolder && q.folderId) out.push({ id: q.folderId, name: 'Just for ' + q.name, role: 'Viewer' });
  return out;
}

// ─────────────────────────── The letter ───────────────────────────

function defaultSubject_(d) { return 'A letter from ' + (d.profile.name || 'me'); }
function defaultTitle_(d) { return 'A letter from ' + (d.profile.name || 'me'); }
function personalTitle_(d, q) { return 'For ' + firstName_(q.name) + ', from ' + (d.profile.name || 'me'); }
function docUrl_(id) { return 'https://docs.google.com/document/d/' + id + '/edit'; }
function letterReady_(d) { return !!(d.letter.on && String(d.letter.body || '').trim()); }

function saveLetter_(ctx, x) {
  const d = ctx.data;
  const body = String(x.body || '').replace(/\r/g, '').slice(0, 30000);
  if (!body.trim()) throw new Error('The letter is empty. Write something, or start from the template.');
  d.letter.body = body;
  d.letter.subject = clean_(x.subject, 200);
  d.letter.title = clean_(x.title, 150);
  if ('on' in x) d.letter.on = x.on !== false;
  d.letter.savedAt = ctx.now;
  d.letter.docId = writeLetterDoc_(ctx, d.letter.docId, d.vault.everyoneId, d.letter.title || defaultTitle_(d), body);
  log_(ctx, 'Letter saved', d.letter.on ? 'Ready to send.' : 'Saved as a draft.');
  return d.letter.on ? 'Letter saved. Everyone can read it in your Everyone box once Lastly releases.' : 'Saved as a draft. Nobody gets it until you mark it ready.';
}

/** Writes the letter as a Google Doc in the given box: photo, title, then the words. */
function writeLetterDoc_(ctx, docId, folderId, title, body) {
  const d = ctx.data;
  let doc = null;
  if (docId) {
    try { doc = DriveApp.getFileById(docId).isTrashed() ? null : DocumentApp.openById(docId); } catch (e) { doc = null; }
  }
  if (!doc) {
    doc = DocumentApp.create(title);
    try { DriveApp.getFileById(doc.getId()).moveTo(DriveApp.getFolderById(folderId)); }
    catch (e) { log_(ctx, 'Letter', 'Could not put the letter in its box: ' + e.message); }
  } else if (doc.getName() !== title) {
    doc.setName(title);
  }
  const A = DocumentApp.Attribute;
  const C = DocumentApp.HorizontalAlignment.CENTER;
  const b = doc.getBody();
  b.clear();
  b.setMarginTop(64).setMarginBottom(64).setMarginLeft(78).setMarginRight(78);
  let lead = b.getParagraphs()[0];
  let used = false;
  const blob = photoBlob_(d);
  if (blob) {
    try {
      const img = lead.appendInlineImage(blob);
      const w = 150;
      img.setHeight(Math.round(w * img.getHeight() / img.getWidth())).setWidth(w);
      lead.setAlignment(C).setSpacingAfter(18);
      used = true;
    } catch (e) { /* the letter still works without the photo */ }
  }
  const head = used ? b.appendParagraph(title) : lead.setText(title);
  head.setHeading(DocumentApp.ParagraphHeading.TITLE).setAlignment(C).setSpacingAfter(4);
  head.setAttributes(attrs_(A, { FONT_FAMILY: LETTER_FONT, FONT_SIZE: 28, FOREGROUND_COLOR: '#1f2a2c', BOLD: false }));
  const when = b.appendParagraph('Last updated ' + Utilities.formatDate(new Date(ctx.now), d.settings.timeZone || 'Europe/London', 'd MMMM yyyy'));
  when.setAlignment(C).setSpacingAfter(30);
  when.setAttributes(attrs_(A, { FONT_FAMILY: LETTER_FONT, FONT_SIZE: 11, FOREGROUND_COLOR: '#7a7d86', ITALIC: true }));
  String(body || '').split('\n').forEach(line => {
    const par = b.appendParagraph(line);
    par.setHeading(DocumentApp.ParagraphHeading.NORMAL).setLineSpacing(1.35).setSpacingAfter(0);
    par.setAttributes(attrs_(A, { FONT_FAMILY: LETTER_FONT, FONT_SIZE: 13, FOREGROUND_COLOR: '#22242c', ITALIC: false, BOLD: false }));
  });
  doc.saveAndClose();
  return doc.getId();
}

function attrs_(A, o) { const out = {}; Object.keys(o).forEach(k => { out[A[k]] = o[k]; }); return out; }

/** What one person gets: their own letter if you wrote one, otherwise the letter for everyone. */
function letterMsg_(d, q) {
  const own = q.letter && q.letter.mode === 'own' && String(q.letter.body || '').trim();
  const docId = own ? q.letter.docId : d.letter.docId;
  return {
    id: 'letter',
    subject: d.letter.subject || defaultSubject_(d),
    body: own ? q.letter.body : d.letter.body,
    includeFolders: true, links: '', delayDays: 0, photo: true,
    extraLinks: docId ? [{ label: own ? 'Your letter' : 'The letter', url: docUrl_(docId) }] : [],
  };
}

// ─────────────────────────── Your photo ───────────────────────────

function setPhoto_(ctx, p) {
  const d = ctx.data;
  if (p.remove) {
    if (d.profile.photoId) { try { DriveApp.getFileById(d.profile.photoId).setTrashed(true); } catch (e) { /* gone */ } }
    d.profile.photoId = '';
    refreshLetterDocs_(ctx);
    return 'Photo removed.';
  }
  const data = String(p.data || '');
  if (!data) throw new Error('Choose a photo.');
  if (data.length > 8 * 1024 * 1024) throw new Error('That photo is too big. Pick one under 6 MB.');
  const type = /^image\/(jpeg|png|webp)$/.test(String(p.type)) ? String(p.type) : 'image/jpeg';
  savePhotoBlob_(ctx, Utilities.newBlob(Utilities.base64Decode(data), type, 'Lastly photo.' + type.split('/')[1].replace('jpeg', 'jpg')));
  log_(ctx, 'Photo', 'New photo set.');
  return 'Photo saved.';
}

function savePhotoBlob_(ctx, blob) {
  const d = ctx.data;
  const file = DriveApp.getFolderById(d.vault.rootId).createFile(blob);
  if (d.profile.photoId) { try { DriveApp.getFileById(d.profile.photoId).setTrashed(true); } catch (e) { /* gone */ } }
  d.profile.photoId = file.getId();
  d.profile.photoTried = true;
  refreshLetterDocs_(ctx);
}

function refreshLetterDocs_(ctx) {
  const d = ctx.data;
  try {
    if (d.letter.docId) d.letter.docId = writeLetterDoc_(ctx, d.letter.docId, d.vault.everyoneId, d.letter.title || defaultTitle_(d), d.letter.body);
    if (d.wishes.docId) d.wishes.docId = writeLetterDoc_(ctx, d.wishes.docId, d.vault.rootId, (d.profile.name || 'My') + '\'s wishes', d.wishes.body);
    if (d.instructions.docId) d.instructions.docId = writeLetterDoc_(ctx, d.instructions.docId, d.vault.rootId, 'Instructions from ' + (d.profile.name || 'me'), d.instructions.body);
    d.people.filter(q => q.letter.mode === 'own' && q.letter.docId).forEach(q => {
      q.letter.docId = writeLetterDoc_(ctx, q.letter.docId, personBox_(ctx, q), personalTitle_(d, q), q.letter.body);
    });
  } catch (e) {
    log_(ctx, 'Letter', 'Could not update the letter documents: ' + e.message);
  }
}

function photoBlob_(d) {
  if (!d.profile.photoId) return null;
  try { return DriveApp.getFileById(d.profile.photoId).getBlob(); } catch (e) { return null; }
}

function photoData_(d) {
  const b = photoBlob_(d);
  return b ? 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes()) : '';
}

// ─────────────────────────── Boxes ───────────────────────────

function boxLabel_(f) { return f.name === 'Whole vault' ? 'Everything I left' : f.name; }

function personBox_(ctx, q) {
  if (!q.folderId) q.folderId = DriveApp.getFolderById(ctx.data.vault.peopleId).createFolder(q.name).getId();
  q.ownFolder = true;
  return q.folderId;
}

/** The Drive folder behind a box: "everyone", "g:<group id>" or "p:<person id>". */
function boxFolder_(ctx, key, create) {
  const d = ctx.data;
  if (key === 'everyone') return d.vault.everyoneId;
  if (key.indexOf('g:') === 0) {
    const g = d.groups.filter(x => x.id === key.slice(2))[0];
    if (!g) throw new Error('That box no longer exists. Refresh and try again.');
    return g.folderId;
  }
  if (key.indexOf('p:') === 0) {
    const q = d.people.filter(x => x.id === key.slice(2))[0];
    if (!q) throw new Error('That person no longer exists. Refresh and try again.');
    if (create) return personBox_(ctx, q);
    return q.ownFolder ? q.folderId : '';
  }
  throw new Error('Choose a box.');
}

function boxList_(ctx) {
  const d = ctx.data;
  const letters = {};
  if (d.letter.docId) letters[d.letter.docId] = 'everyone';
  d.people.forEach(q => { if (q.letter.docId) letters[q.letter.docId] = q.id; });
  const box = (key, kind, name, folderId, who, extra) => {
    const b = Object.assign({ key: key, kind: kind, name: name, who: who, url: folderId ? folderUrl_(folderId) : '', exists: !!folderId, items: [] }, extra || {});
    if (folderId) {
      try { b.items = listFolder_(folderId, letters); } catch (e) { b.error = 'Could not read this box in Drive: ' + e.message; }
    }
    return b;
  };
  const list = [box('everyone', 'everyone', 'Everyone', d.vault.everyoneId, d.people.map(q => q.name))]
    .concat(d.groups.map(g => box('g:' + g.id, 'group', g.name, g.folderId, d.people.filter(q => q.groups.indexOf(g.id) >= 0).map(q => q.name), { groupId: g.id })))
    .concat(d.people.map(q => box('p:' + q.id, 'person', q.name, q.ownFolder ? q.folderId : '', [q.name], { personId: q.id })));
  d.counts = {};
  list.forEach(b => { if (!b.error) d.counts[b.key] = b.items.filter(it => !it.letter).length; });
  return list;
}

function listFolder_(folderId, letters) {
  const f = DriveApp.getFolderById(folderId);
  const items = [];
  const folders = f.getFolders();
  while (folders.hasNext() && items.length < 400) {
    const x = folders.next();
    items.push({ id: x.getId(), kind: 'folder', name: x.getName(), url: folderUrl_(x.getId()), updated: x.getLastUpdated().getTime() });
  }
  const files = f.getFiles();
  while (files.hasNext() && items.length < 400) items.push(fileItem_(files.next(), letters));
  return items;
}

function fileItem_(x, letters) {
  const id = x.getId();
  return { id: id, kind: 'file', name: x.getName(), mime: x.getMimeType(), size: x.getSize(), url: x.getUrl(),
    updated: x.getLastUpdated().getTime(), letter: !!(letters && letters[id]) };
}

function driveItem_(it) {
  return it.kind === 'folder' ? DriveApp.getFolderById(String(it.id)) : DriveApp.getFileById(String(it.id));
}

function moveItems_(ctx, items, to) {
  const folder = DriveApp.getFolderById(boxFolder_(ctx, to, true));
  let n = 0;
  const failed = [];
  items.slice(0, 200).forEach(it => {
    try { driveItem_(it).moveTo(folder); n++; } catch (e) { failed.push(it.name || it.id); }
  });
  log_(ctx, 'Moved', n + ' item(s) to ' + boxName_(ctx, to));
  if (!n) throw new Error('Nothing could be moved. ' + (failed.length ? 'Drive refused: ' + failed.slice(0, 3).join(', ') + '.' : ''));
  return 'Moved ' + n + ' to ' + boxName_(ctx, to) + '.' + (failed.length ? ' ' + failed.length + ' could not be moved.' : '');
}

function trashItems_(ctx, items) {
  let n = 0;
  items.slice(0, 200).forEach(it => { try { driveItem_(it).setTrashed(true); n++; } catch (e) { /* skip */ } });
  log_(ctx, 'Removed', n + ' item(s) moved to the Drive bin');
  return n ? 'Moved ' + n + ' to your Drive bin. You can restore from there for 30 days.' : 'Nothing was removed.';
}

function addFromDrive_(ctx, box, url) {
  const id = driveId_(url.trim());
  if (!id) throw new Error('Paste a Google Drive link to a file or folder.');
  const folder = DriveApp.getFolderById(boxFolder_(ctx, box, true));
  if (/\/folders\//.test(url)) {
    const src = DriveApp.getFolderById(id);
    src.moveTo(folder);
    log_(ctx, 'Added', 'Folder "' + src.getName() + '" moved into ' + boxName_(ctx, box));
    return 'Moved the folder "' + src.getName() + '" into ' + boxName_(ctx, box) + '.';
  }
  const src = DriveApp.getFileById(id);
  src.makeCopy(src.getName(), folder);
  log_(ctx, 'Added', 'Copied "' + src.getName() + '" into ' + boxName_(ctx, box));
  return 'Copied "' + src.getName() + '" into ' + boxName_(ctx, box) + '. The original stays where it was.';
}

function boxName_(ctx, key) {
  const d = ctx.data;
  if (key === 'everyone') return 'Everyone';
  if (key.indexOf('g:') === 0) return (d.groups.filter(g => g.id === key.slice(2))[0] || {}).name || 'that box';
  if (key.indexOf('p:') === 0) return 'Just for ' + ((d.people.filter(q => q.id === key.slice(2))[0] || {}).name || 'them');
  return 'that box';
}

// ─────────────────────────── Uploads ───────────────────────────

/** Small files arrive whole; bigger ones open a resumable Drive upload that the page fills chunk by chunk. */
function uploadStart_(ctx, p) {
  const folderId = boxFolder_(ctx, String(p.box || ''), true);
  const name = clean_(p.name, 200) || 'Untitled';
  const type = String(p.type || '').slice(0, 150) || 'application/octet-stream';
  const size = Number(p.size) || 0;
  if (size > MAX_UPLOAD) throw new Error(name + ' is over 2 GB. Put it in the box from Drive instead.');
  if (p.data != null) {
    const file = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(Utilities.base64Decode(String(p.data)), type, name));
    return { done: true, item: fileItem_(file) };
  }
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size) },
    payload: JSON.stringify({ name: name, parents: [folderId], mimeType: type }),
  });
  if (res.getResponseCode() !== 200) throw new Error('Drive would not start the upload (' + res.getResponseCode() + '). Try again.');
  const h = res.getAllHeaders();
  const session = h.Location || h.location;
  if (!session) throw new Error('Drive did not return an upload address. Try again.');
  return { done: false, session: session, chunk: CHUNK };
}

function uploadChunk_(p) {
  const session = String(p.session || '');
  if (session.indexOf('https://www.googleapis.com/upload/drive/v3/files?') !== 0) throw new Error('Upload not recognised. Start it again.');
  const bytes = Utilities.base64Decode(String(p.data || ''));
  const start = Number(p.start) || 0;
  const total = Number(p.total) || 0;
  const res = UrlFetchApp.fetch(session, {
    method: 'put', contentType: String(p.type || 'application/octet-stream'), payload: bytes,
    headers: { 'Content-Range': 'bytes ' + start + '-' + (start + bytes.length - 1) + '/' + total },
    muteHttpExceptions: true, followRedirects: false,
  });
  const code = res.getResponseCode();
  if (code === 308) return { done: false };
  if (code === 200 || code === 201) return { done: true, item: fileItem_(DriveApp.getFileById(JSON.parse(res.getContentText()).id)) };
  throw new Error('Upload stopped (' + code + '). Try that file again.');
}

function thumbs_(ids) {
  const cache = CacheService.getUserCache();
  const list = ids.slice(0, 24);
  const hit = cache.getAll(list.map(id => 'th_' + id)) || {};
  const out = {};
  list.forEach(id => {
    if (hit['th_' + id]) { out[id] = hit['th_' + id]; return; }
    try {
      const b = DriveApp.getFileById(id).getThumbnail();
      if (!b) { out[id] = ''; return; }
      const url = 'data:' + (b.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(b.getBytes());
      out[id] = url;
      if (url.length < 95000) cache.put('th_' + id, url, 21600);
    } catch (e) { out[id] = ''; }
  });
  return out;
}

// ─────────────────────────── Wishes and instructions ───────────────────────────

const WISHES_TEMPLATE = 'Funeral:\n\nBurial or cremation:\n\nOrgan donation:\n\nMusic or readings:\n\nWho to tell first:\n\nAnything else:\n';
const INSTRUCTIONS_TEMPLATE = 'Where things are:\n\nAccounts to close or hand over:\n\nBills and subscriptions to cancel:\n\nPets, and anyone who depends on me:\n\nPeople to contact (solicitor, accountant, employer):\n\nAnything else:\n';

function saveWishes_(ctx, x) {
  const d = ctx.data;
  const body = String(x.body || '').replace(/\r/g, '').slice(0, 30000);
  d.wishes.body = body;
  if (Array.isArray(x.to)) d.wishes.to = x.to.map(String).filter(id => d.people.some(q => q.id === id));
  d.wishes.savedAt = ctx.now;
  if (body.trim()) d.wishes.docId = writeLetterDoc_(ctx, d.wishes.docId, d.vault.rootId, (d.profile.name || 'My') + '\'s wishes', body);
  const who = d.people.filter(q => d.wishes.to.indexOf(q.id) >= 0).map(q => firstName_(q.name));
  log_(ctx, 'Wishes saved', who.length ? 'For ' + who.join(', ') : 'Nobody chosen yet');
  return who.length ? 'Saved. ' + joinNames_(who) + ' can read them as soon as a death is reported.' : 'Saved. Choose who can read them.';
}

function saveInstructions_(ctx, x) {
  const d = ctx.data;
  const body = String(x.body || '').replace(/\r/g, '').slice(0, 30000);
  d.instructions.body = body;
  d.instructions.savedAt = ctx.now;
  if (body.trim()) d.instructions.docId = writeLetterDoc_(ctx, d.instructions.docId, d.vault.rootId, 'Instructions from ' + (d.profile.name || 'me'), body);
  const ex = d.people.filter(q => q.roles.indexOf('executor') >= 0).map(q => firstName_(q.name));
  log_(ctx, 'Instructions saved', ex.length ? 'For ' + ex.join(', ') : 'Nobody takes over yet');
  return ex.length ? 'Saved. ' + joinNames_(ex) + ' can read them in Lastly as soon as a death is reported.' : 'Saved. Choose who takes over on the People page.';
}

function joinNames_(list) { return list.length <= 2 ? list.join(' and ') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]; }

/** Wishes and instructions open when a death is reported (or at release), not 60 days later. */
function openEarly_(ctx) {
  const d = ctx.data;
  const test = d.settings.testMode;
  const sent = d.run.sent;
  const n = d.profile.name;
  const pending = ctx.st.state === 'PENDING';
  const app = config_().appUrl;
  const jobs = [];
  if (d.wishes.docId && d.wishes.body.trim()) {
    d.people.filter(q => d.wishes.to.indexOf(q.id) >= 0).forEach(q => jobs.push({ kind: 'wishes', q: q, id: d.wishes.docId }));
  }
  if (d.instructions.docId && d.instructions.body.trim()) {
    d.people.filter(q => q.roles.indexOf('executor') >= 0).forEach(q => jobs.push({ kind: 'instructions', q: q, id: d.instructions.docId }));
  }
  jobs.forEach(j => {
    const key = j.kind + '|' + j.q.email.toLowerCase();
    if (sent[key] || MailApp.getRemainingDailyQuota() < 1) return;
    const why = pending ? 'Someone who checks on ' + n + ' has told Lastly that ' + n + ' has died. If that turns out to be a mistake, ' + n + ' can still cancel it.\n\n' : '';
    const body = j.kind === 'wishes'
      ? 'Hi ' + firstName_(j.q.name) + ',\n\n' + why + n + ' chose you to read their last wishes, so you have them when they are needed.\n\nRead them here: ' + docUrl_(j.id) + '\n' + (app ? 'Or in Lastly: ' + app + '\n' : '')
      : 'Hi ' + firstName_(j.q.name) + ',\n\n' + why + n + ' chose you to take care of things, and left you instructions. Read them in Lastly, signed in with this email address:\n' + (app || docUrl_(j.id)) + '\n\nThey are also here as a Google Doc: ' + docUrl_(j.id) + '\n';
    sendTo_(ctx, j.q.email, j.kind === 'wishes' ? n + '\'s wishes' : 'Instructions from ' + n, body, n + ' (via Lastly)');
    if (!test) {
      try {
        const f = DriveApp.getFileById(j.id);
        if (!f.getViewers().concat(f.getEditors()).some(u => lc_(u.getEmail()) === lc_(j.q.email))) {
          f.addViewer(j.q.email);
          d.run.shares.push({ i: j.id, f: 0, m: 'Viewer', e: j.q.email });
          d.run.early.push({ i: j.id, e: j.q.email });
        }
      } catch (e) {
        log_(ctx, 'Share error', 'Could not share ' + j.kind + ' with ' + j.q.email + ': ' + e.message);
      }
    }
    sent[key] = ctx.now;
    log_(ctx, j.kind === 'wishes' ? 'Wishes opened' : 'Instructions opened', 'to ' + j.q.name + (test ? ' (test, to you)' : ''));
  });
}

/** A mistaken report: take the wishes and instructions back and tell the people who got them. */
function closeEarly_(ctx) {
  const d = ctx.data;
  const told = {};
  d.run.early.forEach(s => {
    try { DriveApp.getFileById(s.i).removeViewer(s.e); } catch (e) { /* already gone */ }
    d.run.shares = d.run.shares.filter(x => !(x.i === s.i && x.e === s.e));
    told[lc_(s.e)] = 1;
  });
  d.run.early = [];
  Object.keys(d.run.sent).filter(k => /^(wishes|instructions)\|/.test(k)).forEach(k => {
    const email = k.split('|')[1];
    delete d.run.sent[k];
    if (told[email] === 2 || checkers_(d).some(q => lc_(q.email) === email)) return;
    told[email] = 2;
    sendTo_(ctx, email, d.profile.name + ' has checked in', 'Good news: ' + d.profile.name + ' has checked in, so the report was a mistake. There is nothing you need to do.', d.profile.name + ' (via Lastly)');
  });
}

// ─────────────────────────── People who also use Lastly ───────────────────────────

function emailHash_(e) { return hash_('lastly:' + lc_(e)).slice(0, 32); }
function onLastly_(email) { return !!PropertiesService.getScriptProperties().getProperty('D_' + emailHash_(email)); }

/** Whether this person will get anything: a letter, a box with something in it, wishes or instructions. */
function waiting_(d, q) {
  const c = d.counts || {};
  if (letterReady_(d) || (q.letter.mode === 'own' && String(q.letter.body || '').trim())) return true;
  if (c.everyone > 0 || (q.ownFolder && c['p:' + q.id] > 0) || q.groups.some(g => c['g:' + g] > 0)) return true;
  if (d.wishes.docId && d.wishes.body.trim() && d.wishes.to.indexOf(q.id) >= 0) return true;
  return q.roles.indexOf('executor') >= 0 && !!((d.instructions.docId && d.instructions.body.trim()) || Object.keys(c).some(k => c[k] > 0));
}

function peerList_(ctx) {
  const d = ctx.data;
  const test = d.settings.testMode;
  return d.people.map(q => {
    const k = q.email.toLowerCase();
    return {
      h: emailHash_(q.email),
      c: q.roles.indexOf('checker') >= 0 ? 1 : 0,
      x: q.roles.indexOf('executor') >= 0 ? 1 : 0,
      w: waiting_(d, q) ? 1 : 0,
      wd: !test && d.run.sent['wishes|' + k] ? d.wishes.docId : '',
      id: !test && d.run.sent['instructions|' + k] ? d.instructions.docId : '',
    };
  });
}

/** Keeps the lookup tables in step: who is findable, and whose Lastly lists whom. */
function indexPeers_(uid, before, after, email, findable) {
  const sp = PropertiesService.getScriptProperties();
  const add = after.filter(h => before.indexOf(h) < 0);
  const rem = before.filter(h => after.indexOf(h) < 0);
  const dk = 'D_' + emailHash_(email);
  const cur = sp.getProperty(dk);
  if (!add.length && !rem.length && (findable ? cur === uid : cur !== uid)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    add.concat(rem).forEach(h => {
      const k = 'I_' + h;
      let list = JSON.parse(sp.getProperty(k) || '[]').filter(u => u !== uid);
      if (add.indexOf(h) >= 0) list.push(uid);
      if (list.length) sp.setProperty(k, JSON.stringify(list)); else sp.deleteProperty(k);
    });
    if (findable && cur !== uid) sp.setProperty(dk, uid);
    if (!findable && cur === uid) sp.deleteProperty(dk);
  } finally {
    lock.releaseLock();
  }
}

/** The people who added you to their Lastly: their status, and whether something is waiting for you. */
function peers_(ctx) {
  const me = emailHash_(ownerEmail_());
  const uids = JSON.parse(PropertiesService.getScriptProperties().getProperty('I_' + me) || '[]').filter(u => u !== ctx.uid);
  return uids.map(uid => {
    const r = regGet_(uid);
    const e = r && (r.p || []).filter(x => x.h === me)[0];
    if (!e) return null;
    const s = r.s || {};
    return {
      uid: uid, name: s.name || 'Someone', state: s.state || 'ARMED', lastCheckin: s.lastCheckin || 0, releaseAt: s.releaseAt || 0,
      holdUntil: s.holdUntil || 0, testMode: !!s.testMode, checker: !!e.c, executor: !!e.x, waiting: !!e.w,
      wishes: !!e.wd, instructions: !!e.id,
    };
  }).filter(Boolean);
}

function peerEntry_(uid) {
  if (!/^[a-f0-9]{16}$/.test(uid)) throw new Error('Not found.');
  const r = regGet_(uid);
  const e = r && (r.p || []).filter(x => x.h === emailHash_(ownerEmail_()))[0];
  if (!e) throw new Error('They haven\'t added you to their Lastly.');
  return { r: r, e: e };
}

function peerAct_(ctx, uid, a) {
  if (a !== 'hold' && a !== 'report') throw new Error('Unknown action.');
  const p = peerEntry_(String(uid));
  if (!p.e.c) throw new Error('Only people who check on ' + ((p.r.s || {}).name || 'them') + ' can do that.');
  return linkEvent_(String(uid), a, 'person', ctx.data.profile.name).message;
}

function peerRead_(uid, kind) {
  const p = peerEntry_(String(uid));
  const id = kind === 'wishes' ? p.e.wd : kind === 'instructions' ? p.e.id : '';
  if (!id) throw new Error('That isn\'t open to you yet.');
  const doc = DocumentApp.openById(id);
  return { title: doc.getName(), text: doc.getBody().getText(), url: docUrl_(id), name: (p.r.s || {}).name || '' };
}

// ─────────────────────────── Suggestions ───────────────────────────

/** People you might add: your contacts, ranked by how often you email them. */
function suggestPeople_(ctx, fresh) {
  const cache = CacheService.getUserCache();
  const me = ownerEmail_();
  const myName = /\s/.test(ctx.data.profile.name || '') ? lc_(ctx.data.profile.name) : '';
  let list = fresh ? null : JSON.parse(cache.get('sugg_people3') || 'null');
  if (!list) {
    const by = {};
    const add = (email, name, w, contact) => {
      email = lc_(email);
      if (!isEmail_(email) || email === me) return;
      const x = by[email] || (by[email] = { email: email, name: '', score: 0, contact: false, sent: 0 });
      if (name && !x.name) x.name = clean_(name, 80);
      x.score += w;
      if (contact) x.contact = true; else x.sent++;
    };
    try {
      let token = '';
      do {
        const res = People.People.Connections.list('people/me', { personFields: 'names,emailAddresses', pageSize: 1000, pageToken: token || undefined });
        (res.connections || []).forEach(p => {
          const nm = p.names && p.names[0] ? p.names[0].displayName : '';
          (p.emailAddresses || []).forEach((em, i) => add(em.value, nm, i === 0 ? 1 : 0.4, true));
        });
        token = res.nextPageToken;
      } while (token && Object.keys(by).length < 4000);
    } catch (e) { /* no contacts, or no permission */ }
    try {
      const threads = GmailApp.search('in:sent newer_than:2y', 0, 150);
      GmailApp.getMessagesForThreads(threads).forEach(msgs => msgs.forEach(m => {
        if (lc_(m.getFrom()).indexOf(me) < 0) return;
        parseAddrs_(m.getTo() + ',' + m.getCc()).forEach(a => add(a.email, a.name, 3, false));
      }));
    } catch (e) { /* no Gmail permission */ }
    list = Object.keys(by).map(k => by[k])
      .filter(x => !isRoleAddress_(x.email, x.name) && !(myName && lc_(personName_(x.name)) === myName))
      .map(x => {
        x.name = personName_(x.name);
        const local = x.email.split('@')[0];
        const human = x.name && /\s/.test(x.name) && lc_(x.name).replace(/\s+/g, '.') !== local;
        if (PERSONAL_MAIL_RE.test(x.email)) x.score *= 1.5;
        if (!human && !x.contact) x.score *= 0.4;
        return x;
      })
      .sort((a, b) => b.score - a.score).slice(0, 80);
    try { cache.put('sugg_people3', JSON.stringify(list), 21600); } catch (e) { /* too big to cache */ }
  }
  const have = {};
  ctx.data.people.forEach(q => { have[lc_(q.email)] = 1; });
  return list.filter(x => !have[x.email]).slice(0, 16).map(x => ({
    email: x.email, name: x.name || x.email.split('@')[0], contact: x.contact, sent: x.sent, onLastly: onLastly_(x.email),
  }));
}

// Shops, help desks and robots: never suggested as people.
const ROLE_LOCAL_RE = /(no-?reply|do-?not-?reply|notification|mailer-?daemon|bounce|customer|support|helpdesk|enquir|inquir|service|newsletter|marketing|feedback|complaint|booking|reservation|connections|warrant|refund|billing|recruit|careers)/i;
const ROLE_TOKENS = { info: 1, hello: 1, hi: 1, team: 1, help: 1, care: 1, contact: 1, contactus: 1, sales: 1, accounts: 1, account: 1,
  admin: 1, orders: 1, order: 1, returns: 1, office: 1, press: 1, legal: 1, privacy: 1, jobs: 1, hr: 1, mail: 1, post: 1, reception: 1,
  shop: 1, store: 1, webmaster: 1, postmaster: 1, security: 1, alerts: 1, updates: 1, news: 1, claims: 1, repairs: 1 };
const ROLE_NAME_RE = /\b(customer|support|services?|care|team|help ?desk|ltd|limited|inc|llc|plc|gmbh|notifications?|no-?reply)\b/i;
const PERSONAL_MAIL_RE = /@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|btinternet|sky|virginmedia|talktalk|ntlworld|blueyonder|gmx|zoho|fastmail)\./i;

function isRoleAddress_(email, name) {
  const local = String(email).split('@')[0];
  if (ROLE_LOCAL_RE.test(local)) return true;
  if (/@(reply|replies|bounces?|notify|notifications?|mailer|email|news)\./i.test(email)) return true;
  if (local.split(/[._+-]/).some(t => ROLE_TOKENS[t.toLowerCase()])) return true;
  return !!(name && ROLE_NAME_RE.test(name));
}

/** "Clee Justine (RYG) C&W PARTNERSHIP TRUST" → "Clee Justine". */
function personName_(name) {
  let s = String(name || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const words = s.split(' ');
  let cut = words.length;
  while (cut > 1 && /^[A-Z0-9&'.-]{2,}$/.test(words[cut - 1]) && /[A-Z]/.test(words[cut - 1])) cut--;
  if (words.length - cut >= 2 && cut >= 2) s = words.slice(0, cut).join(' ');
  return s;
}

function parseAddrs_(s) {
  const out = [];
  String(s || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).forEach(part => {
    const m = part.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    if (m) out.push({ name: m[1].trim(), email: m[2].trim() });
    else if (/@/.test(part)) out.push({ name: '', email: part.trim() });
  });
  return out;
}

/** Files in your Drive that look like they belong in this box: shared with these people, or named after them. */
function suggestFiles_(ctx, key) {
  const d = ctx.data;
  const who = key.indexOf('p:') === 0 ? d.people.filter(q => q.id === key.slice(2))
    : key.indexOf('g:') === 0 ? d.people.filter(q => q.groups.indexOf(key.slice(2)) >= 0) : [];
  const mine = {};
  [d.vault.rootId, d.vault.vaultId, d.vault.everyoneId, d.vault.peopleId].concat(d.groups.map(g => g.folderId)).concat(d.people.map(q => q.folderId))
    .filter(Boolean).forEach(id => { mine[id] = 1; });
  const seen = {};
  const out = [];
  const safe = s => String(s).replace(/['\\]/g, '');
  const take = (query, why) => {
    try {
      const it = DriveApp.searchFiles(query);
      let n = 0;
      while (it.hasNext() && n < 40 && out.length < 24) {
        const f = it.next();
        n++;
        if (seen[f.getId()]) continue;
        seen[f.getId()] = 1;
        const parents = f.getParents();
        let ours = false;
        while (parents.hasNext()) if (mine[parents.next().getId()]) ours = true;
        if (ours) continue;
        out.push(Object.assign(fileItem_(f), { why: why }));
      }
    } catch (e) { /* search failed; skip */ }
  };
  who.slice(0, 6).forEach(q => {
    const em = safe(q.email);
    const first = safe(firstName_(q.name));
    take("('" + em + "' in readers or '" + em + "' in writers) and trashed = false and mimeType != 'application/vnd.google-apps.folder'", 'Shared with ' + firstName_(q.name));
    if (first.length >= 3) take("title contains '" + first + "' and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')", 'Named after ' + firstName_(q.name));
  });
  return out;
}

function copyIn_(ctx, box, ids) {
  const folder = DriveApp.getFolderById(boxFolder_(ctx, box, true));
  let n = 0;
  ids.slice(0, 50).forEach(id => {
    try { const f = DriveApp.getFileById(String(id)); f.makeCopy(f.getName(), folder); n++; } catch (e) { /* skip */ }
  });
  log_(ctx, 'Added', n + ' suggested file(s) copied into ' + boxName_(ctx, box));
  return n ? 'Copied ' + n + ' into ' + boxName_(ctx, box) + '. The originals stay where they were.' : 'Nothing could be copied.';
}

// ─────────────────────────── Google account photo and Google Photos ───────────────────────────

function googlePhoto_(ctx, force) {
  const d = ctx.data;
  if (!force && (d.profile.photoId || d.profile.photoTried)) return false;
  d.profile.photoTried = true;
  try {
    const me = People.People.get('people/me', { personFields: 'photos' });
    const ph = (me.photos || []).filter(x => x.url && !x.default)[0];
    if (!ph) {
      if (force) throw new Error('Your Google account has no photo yet.');
      return false;
    }
    const url = /=s\d+[^/]*$/.test(ph.url) ? ph.url.replace(/=s\d+[^/]*$/, '=s1200') : ph.url + '=s1200';
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Google didn\'t send the photo (' + res.getResponseCode() + ').');
    savePhotoBlob_(ctx, res.getBlob().setName('Lastly photo.jpg'));
    log_(ctx, 'Photo', 'Using your Google account photo.');
    return true;
  } catch (e) {
    if (force) throw e;
    return false;
  }
}

const PICKER = 'https://photospicker.googleapis.com/v1/';

function pickerFetch_(path, method) {
  const opts = { method: method || 'get', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (method === 'post') { opts.contentType = 'application/json'; opts.payload = '{}'; }
  const res = UrlFetchApp.fetch(PICKER + path, opts);
  const code = res.getResponseCode();
  if (code >= 300) {
    let msg = '';
    try { msg = JSON.parse(res.getContentText()).error.message; } catch (e) { msg = ''; }
    throw new Error('Google Photos said no (' + code + ')' + (msg ? ': ' + msg : '.'));
  }
  const t = res.getContentText();
  return t ? JSON.parse(t) : {};
}

function photosStart_(ctx, box) {
  boxFolder_(ctx, box, true);
  const s = pickerFetch_('sessions', 'post');
  return { session: s.id, pickerUri: s.pickerUri };
}

function photosPoll_(session) {
  if (!/^[\w-]{6,}$/.test(session)) throw new Error('Picker not recognised.');
  return { ready: !!pickerFetch_('sessions/' + session).mediaItemsSet };
}

/** Copies the picked photos into the box, a batch at a time; the page calls again with `next` until it's null. */
function photosImport_(ctx, p) {
  const session = String(p.session || '');
  if (!/^[\w-]{6,}$/.test(session)) throw new Error('Picker not recognised.');
  const folder = DriveApp.getFolderById(boxFolder_(ctx, String(p.box || ''), true));
  const page = pickerFetch_('mediaItems?sessionId=' + session + '&pageSize=100' + (p.pageToken ? '&pageToken=' + encodeURIComponent(p.pageToken) : ''));
  const items = page.mediaItems || [];
  const started = Date.now();
  let i = Number(p.from) || 0;
  let added = 0;
  const skipped = [];
  while (i < items.length && added < 20 && Date.now() - started < 200000) {
    const m = items[i++];
    const f = m.mediaFile || {};
    try {
      const r = UrlFetchApp.fetch(f.baseUrl + (m.type === 'VIDEO' ? '=dv' : '=d'), { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) throw new Error(String(r.getResponseCode()));
      folder.createFile(r.getBlob().setName(f.filename || ('Photo ' + i)));
      added++;
    } catch (e) {
      skipped.push(f.filename || 'a photo');
    }
  }
  let next = null;
  if (i < items.length) next = { pageToken: p.pageToken || '', from: i };
  else if (page.nextPageToken) next = { pageToken: page.nextPageToken, from: 0 };
  if (!next) { try { pickerFetch_('sessions/' + session, 'delete'); } catch (e) { /* expires anyway */ } }
  if (added) log_(ctx, 'Added', added + ' photo(s) from Google Photos into ' + boxName_(ctx, String(p.box)));
  return { added: added, skipped: skipped, next: next };
}

// ─────────────────────────── Settings ───────────────────────────

function saveSettings_(ctx, x) {
  const s = ctx.data.settings;
  const num = (k, min, max) => {
    if (!(k in x)) return;
    const v = String(x[k]).trim();
    if (v === '' && k === 'trustedAlertDays') { s[k] = 0; return; }
    const n = Number(v);
    if (!isFinite(n) || n < min || n > max) throw new Error(label_(k) + ' must be between ' + min + ' and ' + max + '.');
    s[k] = n;
  };
  num('firstNudgeDays', 1, 365);
  num('nudgeEveryDays', 1, 60);
  num('trustedAlertDays', 0, 730);
  num('triggerDays', 7, 730);
  num('reportGraceHours', 1, 720);
  num('holdDays', 1, 365);
  num('confirmFallbackDays', 0, 3650);
  if ('confirmRelease' in x) s.confirmRelease = x.confirmRelease === true;
  if (s.triggerDays < s.firstNudgeDays + 2) throw new Error('Release must come at least 2 days after the first nudge.');
  if ('snoozeUntil' in x) {
    const v = String(x.snoozeUntil || '').trim();
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Snooze date must look like 2027-03-31, or be blank.');
    s.snoozeUntil = v;
  }
  if ('quietHours' in x) {
    const v = String(x.quietHours || '').trim();
    if (v && !parseQuiet_(v)) throw new Error('Quiet hours must look like 21-9, or be blank.');
    s.quietHours = v;
  }
  if ('timeZone' in x && /^[A-Za-z_]+\/[A-Za-z0-9_\/+-]+$/.test(String(x.timeZone))) s.timeZone = String(x.timeZone);
  if ('monthlyStatus' in x) s.monthlyStatus = x.monthlyStatus === true;
  if ('findable' in x) s.findable = x.findable === true;
  if ('testMode' in x) {
    const was = s.testMode;
    s.testMode = x.testMode === true;
    if (was !== s.testMode) log_(ctx, s.testMode ? 'Test mode on' : 'LIVE', s.testMode ? 'Everything comes to you.' : 'Real people will get their emails if Lastly releases.');
  }
  if ('footer' in x) s.footer = String(x.footer || '').slice(0, 2000);
  if ('handover' in x) s.handover = String(x.handover || '').slice(0, 4000);
  if ('filesNote' in x) s.filesNote = String(x.filesNote || '').slice(0, 4000);
}

function label_(k) {
  return {
    firstNudgeDays: 'First nudge', nudgeEveryDays: 'Nudge interval', trustedAlertDays: 'Asking your checkers',
    triggerDays: 'Release', reportGraceHours: 'Wait after a report', holdDays: 'Pause length', confirmFallbackDays: 'Fallback',
  }[k] || k;
}

// ─────────────────────────── Timer logic ───────────────────────────

function tickCtx_(ctx) {
  const s = ctx.data.settings;
  const st = ctx.st;
  const now = ctx.now;
  const quiet = isQuiet_(s, now);
  saveState_(ctx, { LAST_TICK: now });

  if (!st.lastCheckin) {
    saveState_(ctx, { STATE: 'ARMED', LAST_CHECKIN: now });
    log_(ctx, 'Clock started', 'No previous check-in was recorded, so the clock starts now.');
    return;
  }
  if (st.state === 'RELEASED') {
    if (!quiet) processReleases_(ctx);
    return;
  }
  if (st.state === 'PENDING') {
    const at = st.pendingSince + s.reportGraceHours * HOUR;
    if (!quiet) openEarly_(ctx);
    if (now >= at) {
      if (!quiet) {
        fire_(ctx, 'death reported by someone who checks on you, on ' + fmt_(ctx, st.pendingSince));
        processReleases_(ctx);
      }
    } else if (!quiet && now - st.lastNudgeAt >= 12 * HOUR) {
      notifyOwner_(ctx, 'URGENT: Lastly release starts ' + fmt_(ctx, at),
        'Someone who checks on you reported your death on ' + fmt_(ctx, st.pendingSince) + '. Release starts ' + fmt_(ctx, at) +
        ' unless you check in:\n' + checkinHint_(ctx), link_(ctx, 'checkin'));
      saveState_(ctx, { LAST_NUDGE_AT: now });
    }
    return;
  }
  if (quiet) return;
  maybeMonthlyStatus_(ctx);
  const start = effectiveStart_(ctx);
  const days = (now - start) / DAY;
  if (days < s.firstNudgeDays) return;
  if (days >= s.triggerDays && s.confirmRelease && checkers_(ctx.data).length) {
    // Strict mode: wait for someone who checks on you to confirm, unless the fallback has passed.
    const fallback = s.confirmFallbackDays > 0 && days >= s.triggerDays + s.confirmFallbackDays;
    if (ctx.st.confirmAskedAt < start) return askToConfirm_(ctx, days, start);
    if (!fallback) {
      if (now - ctx.st.lastNudgeAt >= s.nudgeEveryDays * DAY - HOUR) nudge_(ctx, days, start);
      return;
    }
  }
  if (days >= s.triggerDays) {
    // Only fire after at least one nudge this cycle, and a full day after the latest.
    if (ctx.st.lastNudgeAt < start) return nudge_(ctx, days, start);
    if (now - ctx.st.lastNudgeAt < DAY) return;
    fire_(ctx, 'no check-in for ' + Math.floor(days) + ' days');
    processReleases_(ctx);
    return;
  }
  if (s.trustedAlertDays > 0 && days >= s.trustedAlertDays && ctx.st.trustedAlertedAt < start) alertCheckers_(ctx, days, start);
  if (now - ctx.st.lastNudgeAt >= s.nudgeEveryDays * DAY - HOUR) nudge_(ctx, days, start);
}

function nudge_(ctx, days, start) {
  const s = ctx.data.settings;
  const now = ctx.now;
  const releaseAt = start + s.triggerDays * DAY;
  const final = now + s.nudgeEveryDays * DAY >= releaseAt;
  const d = Math.floor(days);
  const checkersAt = start + s.trustedAlertDays * DAY;
  const line = s.trustedAlertDays > 0 && checkers_(ctx.data).length && ctx.st.trustedAlertedAt < start && checkersAt > now
    ? 'The people who check on you will be asked to on ' + fmt_(ctx, checkersAt) + '.\n' : '';
  const strict = s.confirmRelease && checkers_(ctx.data).length;
  const when = strict
    ? (days >= s.triggerDays ? 'Lastly is waiting for someone who checks on you to confirm your death.' : 'After ' + s.triggerDays + ' days, Lastly will ask someone who checks on you to confirm your death before releasing.')
    : 'Release starts ' + fmt_(ctx, Math.max(releaseAt, now + DAY)) + ' unless you check in.';
  notifyOwner_(ctx, 'Lastly: ' + (final && !strict ? 'FINAL WARNING, ' : '') + 'please check in (' + d + ' days)',
    'You have not checked in for ' + d + ' days. ' + when + '\n' + line + '\n' + checkinHint_(ctx) +
    '\n\nGoing somewhere without signal? Set a snooze date in Lastly settings.', link_(ctx, 'checkin'));
  saveState_(ctx, { LAST_NUDGE_AT: now });
  log_(ctx, 'Nudge sent', d + ' days since check-in' + (final ? ' (final warning)' : ''));
}

function alertCheckers_(ctx, days, start) {
  const d = ctx.data;
  const n = d.profile.name;
  const releaseAt = start + d.settings.triggerDays * DAY;
  const list = checkers_(d);
  list.forEach(q => {
    sendTo_(ctx, q.email, 'Could you check on ' + n + '?',
      'Hi ' + firstName_(q.name) + ',\n\n' +
      n + ' set up Lastly, which sends some messages and files to people if ' + n + ' stops checking in. ' +
      'It has been ' + Math.floor(days) + ' days since the last check-in, so it is asking you to check on ' + n + '.\n\n' +
      'If ' + n + ' is fine, there is nothing for you to do.\n\n' +
      'If ' + n + ' is alive but can\'t check in (in hospital, out of signal), this pauses it for ' + d.settings.holdDays + ' days:\n' +
      (link_(ctx, 'hold') || '(link not available yet)') + '\n\n' +
      'If ' + n + ' has died, this starts the release ' + d.settings.reportGraceHours + ' hours after you use it, rather than on ' + fmt_(ctx, releaseAt) + ':\n' +
      (link_(ctx, 'report') || '(link not available yet)') + '\n' +
      (config_().appUrl ? '\nIf you use Lastly too, you can do this in the app: ' + config_().appUrl + '\n' : ''), n + ' (via Lastly)');
  });
  saveState_(ctx, { TRUSTED_ALERTED_AT: ctx.now });
  if (list.length) {
    log_(ctx, 'Checkers asked', list.map(q => q.name).join(', '));
    notifyOwner_(ctx, 'Lastly: the people who check on you have been asked to',
      'It has been ' + Math.floor(days) + ' days since you checked in, so ' + list.map(q => q.name).join(', ') + ' have been emailed.\n\n' + checkinHint_(ctx),
      link_(ctx, 'checkin'));
  }
}

function askToConfirm_(ctx, days, start) {
  const d = ctx.data;
  const n = d.profile.name;
  const s = d.settings;
  checkers_(d).forEach(q => {
    sendTo_(ctx, q.email, 'Please confirm: has ' + n + ' died?',
      'Hi ' + firstName_(q.name) + ',\n\n' +
      'It has been ' + Math.floor(days) + ' days since ' + n + ' last checked in with Lastly. ' + n + ' set it to send nothing until someone they trust confirms they have died.\n\n' +
      'If ' + n + ' has died, please confirm here. Release starts ' + s.reportGraceHours + ' hours later:\n' + (link_(ctx, 'report') || '(link not available yet)') + '\n\n' +
      'If ' + n + ' is alive but can\'t check in, this pauses it for ' + s.holdDays + ' days:\n' + (link_(ctx, 'hold') || '(link not available yet)') + '\n\n' +
      (s.confirmFallbackDays > 0 ? 'If nobody responds, Lastly will release anyway on ' + fmt_(ctx, start + (s.triggerDays + s.confirmFallbackDays) * DAY) + '.\n' : 'If nobody responds, nothing will be sent.\n'),
      n + ' (via Lastly)');
  });
  saveState_(ctx, { CONFIRM_ASKED_AT: ctx.now, LAST_NUDGE_AT: ctx.now });
  log_(ctx, 'Asked to confirm', checkers_(d).map(q => q.name).join(', '));
  notifyOwner_(ctx, 'Lastly: asking the people who check on you to confirm',
    'It has been ' + Math.floor(days) + ' days since you checked in, so Lastly has asked ' + checkers_(d).map(q => q.name).join(', ') +
    ' to confirm whether you have died. Nothing is sent until one of them does.\n\n' + checkinHint_(ctx), link_(ctx, 'checkin'));
}

function maybeMonthlyStatus_(ctx) {
  const m = monthKey_(ctx.now, ctx.data.settings.timeZone);
  if (ctx.st.lastStatusMonth === m) return;
  const had = ctx.st.lastStatusMonth;
  saveState_(ctx, { LAST_STATUS_MONTH: m });
  if (!ctx.data.settings.monthlyStatus || !had) return;
  const d = ctx.data;
  try {
    MailApp.sendEmail({
      to: ownerEmail_(), name: 'Lastly',
      subject: 'Lastly is running (' + (d.settings.testMode ? 'test mode' : 'live') + ')',
      body: 'Last check-in: ' + fmt_(ctx, ctx.st.lastCheckin) + ' (' + daysAgo_(ctx.now, ctx.st.lastCheckin) + ').\n' +
        d.people.length + ' people, ' + d.messages.filter(x => x.active).length + ' active emails.\n' +
        (d.settings.testMode ? 'Test mode is on, so nothing would reach anyone else.\n' : '') +
        '\nThis link also checks you in:\n' + checkinHint_(ctx),
    });
  } catch (e) {
    log_(ctx, 'Monthly status failed', e.message);
  }
}

// ─────────────────────────── Check-in, pause, report ───────────────────────────

function checkIn_(ctx, at, via) {
  const prev = ctx.st;
  const prevStart = effectiveStart_(ctx);
  saveState_(ctx, { STATE: 'ARMED', LAST_CHECKIN: Math.max(at, prev.lastCheckin), HOLD_UNTIL: 0, PENDING_SINCE: 0 });
  log_(ctx, 'Check-in', via);
  const d = ctx.data;
  let extra = '';
  if (prev.state === 'RELEASED') {
    const sent = Object.keys(d.run.sent);
    notifyOwner_(ctx, 'Lastly: release cancelled',
      'You checked in after Lastly started releasing on ' + fmt_(ctx, prev.releasedAt) + '. Everything not yet sent is cancelled.\n\n' +
      'Already sent' + (d.settings.testMode ? ' (test mode, so only to you)' : '') + ':\n' +
      (sent.map(k => '- ' + describeSent_(d, k)).join('\n') || '(nothing yet)') +
      '\n\nTo take back the Drive access it gave out, open Lastly → Settings → Undo sharing.', '');
    extra = ' Release stopped: ' + sent.length + ' email(s) had already gone out. The list is in your inbox.';
  } else if (prev.state === 'PENDING') {
    closeEarly_(ctx);
    checkers_(d).forEach(q => sendTo_(ctx, q.email, d.profile.name + ' has checked in',
      d.profile.name + ' has checked in, so the report is cancelled and nothing will be sent.', d.profile.name + ' (via Lastly)'));
    extra = ' The death report is cancelled and the people who check on you have been told.';
  } else if ((prev.trustedAlertedAt && prev.trustedAlertedAt >= prevStart) || (prev.confirmAskedAt && prev.confirmAskedAt >= prevStart)) {
    checkers_(d).forEach(q => sendTo_(ctx, q.email, d.profile.name + ' has checked in',
      'Good news: ' + d.profile.name + ' has checked in. There is nothing you need to do.', d.profile.name + ' (via Lastly)'));
    extra = ' The people who check on you have been told you are fine.';
  }
  return 'Checked in.' + extra + ' Next nudge ' + fmt_(ctx, effectiveStart_(ctx) + d.settings.firstNudgeDays * DAY) + ' if you don\'t check in before then.';
}

function hold_(ctx, at, by) {
  const prev = ctx.st.state;
  const until = at + ctx.data.settings.holdDays * DAY;
  saveState_(ctx, { STATE: 'ARMED', HOLD_UNTIL: until, PENDING_SINCE: 0 });
  const was = prev === 'RELEASED' ? ' Release had already started; anything not yet sent is now cancelled.'
    : prev === 'PENDING' ? ' This also cancels the death report.' : '';
  log_(ctx, 'Paused', (by ? 'by ' + by + ' ' : '') + 'until ' + fmt_(ctx, until) + '.' + was);
  notifyOwner_(ctx, 'Lastly paused by ' + (by || 'someone who checks on you'),
    'Lastly is paused until ' + fmt_(ctx, until) + '.' + was + '\n\nCheck in when you can:\n' + checkinHint_(ctx), link_(ctx, 'checkin'));
}

function report_(ctx, at, by) {
  if (ctx.st.state !== 'ARMED') return;
  const s = ctx.data.settings;
  saveState_(ctx, { STATE: 'PENDING', PENDING_SINCE: at, LAST_NUDGE_AT: ctx.now });
  const releaseAt = at + s.reportGraceHours * HOUR;
  log_(ctx, 'Death reported', (by ? 'by ' + by + '. ' : '') + 'Release at ' + fmt_(ctx, releaseAt) + ' unless you check in');
  notifyOwner_(ctx, 'URGENT: your death was reported to Lastly',
    (by || 'Someone who checks on you') + ' reported your death. Release starts ' + fmt_(ctx, releaseAt) + '.\n\n' +
    'If you are alive, check in now to cancel it:\n' + checkinHint_(ctx), link_(ctx, 'checkin'));
}

/** Pulls events left by the Links deployment (check-ins, pauses, reports) and applies them in order. */
function applyEvents_(ctx) {
  let events = [];
  regUpdate_(ctx.uid, r => { events = r.ev || []; r.ev = []; });
  events.sort((a, b) => a.at - b.at).forEach(ev => {
    if (ev.t === 'checkin') checkIn_(ctx, ev.at, ev.via === 'app' ? 'phone app' : 'check-in link');
    else if (ev.t === 'hold') hold_(ctx, ev.at, ev.by);
    else if (ev.t === 'report') report_(ctx, ev.at, ev.by);
  });
}

// ─────────────────────────── Release ───────────────────────────

function fire_(ctx, reason) {
  const d = ctx.data;
  saveState_(ctx, { STATE: 'RELEASED', RELEASED_AT: ctx.now, PENDING_SINCE: 0 });
  d.run.sent = {};
  log_(ctx, 'RELEASE STARTED', reason + (d.settings.testMode ? ' (test mode)' : ''));
  notifyOwner_(ctx, 'Lastly has started releasing',
    'Lastly started releasing on ' + fmt_(ctx, ctx.now) + ' (' + reason + ').\n\n' +
    'If you are alive, check in now. Anything not yet sent will be cancelled:\n' + checkinHint_(ctx), link_(ctx, 'checkin'));
}

function processReleases_(ctx) {
  if (ctx.st.state !== 'RELEASED') return;
  const d = ctx.data;
  const sent = d.run.sent;
  openEarly_(ctx);
  // Whoever takes over goes first: edit access to the whole vault, with the handover note.
  d.people.filter(q => q.roles.indexOf('executor') >= 0).forEach(q => {
    const key = 'handover|' + q.email.toLowerCase();
    if (sent[key] || MailApp.getRemainingDailyQuota() < 1) return;
    try {
      sendRelease_(ctx, { id: 'handover', subject: d.profile.name + ': over to you', body: 'Hi {{first}},\n\n' + d.settings.handover, includeFolders: true, links: '', delayDays: 0 }, q, false);
      sent[key] = ctx.now;
    } catch (e) {
      log_(ctx, 'Handover error', q.name + ': ' + e.message);
    }
  });
  // The letter: everyone gets theirs (their own version, or the one for everyone), with their boxes.
  const reached = {};
  if (letterReady_(d)) {
    d.people.forEach(q => {
      reached[q.email.toLowerCase()] = 1;
      const key = 'letter|' + q.email.toLowerCase();
      if (sent[key] || MailApp.getRemainingDailyQuota() < 1) return;
      try {
        sendRelease_(ctx, letterMsg_(d, q), q, false);
        sent[key] = ctx.now;
        log_(ctx, 'Sent', 'Letter to ' + q.name + (d.settings.testMode ? ' (test, to you)' : ''));
      } catch (e) {
        log_(ctx, 'Send error', 'Letter to ' + q.name + ': ' + e.message + ' (will retry)');
      }
    });
  }
  // Anyone not in an active email still gets the folders meant for them, with a short note.
  d.messages.filter(m => m.active).forEach(m => recipients_(d, m).forEach(q => { reached[q.email.toLowerCase()] = 1; }));
  d.people.filter(q => q.roles.indexOf('executor') < 0 && !reached[q.email.toLowerCase()]).forEach(q => {
    const key = 'files|' + q.email.toLowerCase();
    if (sent[key] || MailApp.getRemainingDailyQuota() < 1) return;
    try {
      sendRelease_(ctx, { id: 'files', subject: d.profile.name + ' left some files for you', body: 'Hi {{first}},\n\n' + d.settings.filesNote, includeFolders: true, links: '', delayDays: 0 }, q, false);
      sent[key] = ctx.now;
    } catch (e) {
      log_(ctx, 'Send error', q.name + ': ' + e.message);
    }
  });
  d.messages.filter(m => m.active).forEach(m => {
    if (ctx.now < ctx.st.releasedAt + m.delayDays * DAY) return;
    recipients_(d, m).forEach(q => {
      const key = m.id + '|' + q.email.toLowerCase();
      if (sent[key] || MailApp.getRemainingDailyQuota() < 1) return;
      try {
        sendRelease_(ctx, m, q, false);
        sent[key] = ctx.now;
        log_(ctx, 'Sent', '"' + m.subject + '" to ' + q.name + (d.settings.testMode ? ' (test, to you)' : ''));
      } catch (e) {
        log_(ctx, 'Send error', q.name + ': ' + e.message + ' (will retry)');
      }
    });
  });
}

function sendRelease_(ctx, m, q, preview) {
  const d = ctx.data;
  const test = preview || d.settings.testMode;
  // Folder access goes with a person's first email, whatever it is; links appear only if the email asks for them.
  const folders = foldersFor_(d, q);
  const shown = m.includeFolders ? folders : [];
  const links = parseLinks_(m.links);
  const body = String(m.body || '').replace(/\{\{\s*name\s*\}\}/gi, q.name).replace(/\{\{\s*first\s*\}\}/gi, firstName_(q.name));
  const folderLines = shown.map(f => ({ label: boxLabel_(f), url: folderUrl_(f.id) }));
  const all = (m.extraLinks || []).concat(folderLines).concat(links);
  const text = body.trim() + (all.length ? '\n\n' + all.map(l => (l.label ? l.label + ': ' : '') + l.url).join('\n') : '') +
    (d.settings.footer ? '\n\n--\n' + d.settings.footer : '');
  const photo = m.photo ? photoBlob_(d) : null;
  let html = '<div style="font:17px/1.6 Georgia,\'Times New Roman\',serif;color:#22242c;max-width:560px;margin:0 auto">' +
    (photo ? '<p style="margin:8px 0 22px"><img src="cid:me" alt="' + esc_(d.profile.name) + '" width="112" height="112" style="width:112px;height:112px;border-radius:56px;object-fit:cover;display:block"></p>' : '') +
    para_(body.trim()) +
    (all.length ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 8px;border-collapse:collapse">' + all.map(l =>
      '<tr><td style="padding:0 0 10px"><a href="' + esc_(l.url) + '" style="display:inline-block;font:600 15px Arial,sans-serif;color:#ffffff;background:#1f3a3d;text-decoration:none;padding:11px 18px;border-radius:999px">' + esc_(l.label || 'Open') + '</a></td></tr>').join('') + '</table>' : '') +
    (d.settings.footer ? '<p style="color:#6d6f78;font:13px/1.5 Arial,sans-serif;margin-top:26px">' + esc_(d.settings.footer) + '</p>' : '') + '</div>';
  let to = q.email;
  let subject = m.subject;
  let plain = text;
  if (test) {
    const banner = (preview ? 'PREVIEW' : 'TEST MODE') + ': in live mode this goes to ' + q.name + ' <' + q.email + '>' +
      (m.delayDays ? ', ' + m.delayDays + ' day(s) after release starts' : ', as soon as release starts') + '.' +
      (folders.length ? '\nThey would get ' + (folders[0].role === 'Editor' ? 'edit' : 'view') + ' access to: ' + folders.map(f => f.name).join(', ') + '.' : '');
    to = ownerEmail_();
    subject = '[' + (preview ? 'PREVIEW' : 'TEST') + ' → ' + q.name + '] ' + subject;
    plain = banner + '\n\n' + text;
    html = '<div style="background:#fff3cd;padding:10px 12px;margin-bottom:16px;font:13px Arial,sans-serif">' + para_(banner) + '</div>' + html;
  }
  const mail = { to: to, subject: subject, body: plain, htmlBody: html, name: d.profile.name };
  if (photo) mail.inlineImages = { me: photo };
  MailApp.sendEmail(mail);
  if (test) return;
  // Share after the email so the personal message lands before Google's own notice.
  folders.forEach(f => shareFolder_(ctx, f.id, q.email, f.role));
  links.forEach(l => {
    const id = driveId_(l.url);
    if (id) {
      try { shareItem_(ctx, l.url, id, q.email); } catch (e) { log_(ctx, 'Share error', l.url + ': ' + e.message); }
    }
  });
}

function preview_(ctx, id) {
  const d = ctx.data;
  let n = 0;
  if (id === 'letter' || !id) {
    if (id === 'letter' && !d.letter.body.trim()) throw new Error('Write your letter first.');
    if (id === 'letter' && !d.people.length) throw new Error('Add people first. Each person gets their own copy of the letter.');
    if (id === 'letter' || letterReady_(d)) {
      d.people.forEach(q => {
        if (MailApp.getRemainingDailyQuota() < 1) return;
        sendRelease_(ctx, letterMsg_(d, q), q, true);
        n++;
      });
    }
    if (id === 'letter') return n + ' letter preview' + (n === 1 ? '' : 's') + ' sent to ' + ownerEmail_() + '.';
  }
  const msgs = d.messages.filter(m => !id || m.id === id);
  msgs.forEach(m => recipients_(d, m).forEach(q => {
    if (MailApp.getRemainingDailyQuota() < 1) return;
    sendRelease_(ctx, m, q, true);
    n++;
  }));
  if (!id) {
    d.people.filter(q => q.roles.indexOf('executor') >= 0).forEach(q => {
      if (MailApp.getRemainingDailyQuota() < 1) return;
      sendRelease_(ctx, { subject: d.profile.name + ': over to you', body: 'Hi {{first}},\n\n' + d.settings.handover, includeFolders: true, links: '', delayDays: 0 }, q, true);
      n++;
    });
  }
  if (!n) throw new Error('Nothing to preview yet. Write your letter or an email first.');
  return n + ' preview(s) sent to ' + ownerEmail_() + '.';
}

function describeSent_(d, key) {
  const parts = key.split('|');
  const m = d.messages.filter(x => x.id === parts[0])[0];
  return (parts[0] === 'handover' ? 'Handover' : parts[0] === 'files' ? 'Files note' : parts[0] === 'letter' ? 'Letter' : m ? '"' + m.subject + '"' : 'An email') + ' to ' + parts[1];
}

// ─────────────────────────── Drive sharing ───────────────────────────

function folderUrl_(id) { return 'https://drive.google.com/drive/folders/' + id; }

function shareFolder_(ctx, id, email, role) {
  try {
    const f = DriveApp.getFolderById(id);
    const who = email.toLowerCase();
    const has = f.getEditors().concat(role === 'Editor' ? [] : f.getViewers()).some(u => String(u.getEmail()).toLowerCase() === who);
    if (has) return;
    if (role === 'Editor') f.addEditor(email); else f.addViewer(email);
    ctx.data.run.shares.push({ i: id, f: 1, m: role, e: email });
  } catch (e) {
    log_(ctx, 'Share error', 'Could not share a folder with ' + email + ': ' + e.message + '. They may need a Google account on that address.');
  }
}

function shareItem_(ctx, url, id, email) {
  let item;
  let folder = false;
  if (/\/folders\//.test(url)) { item = DriveApp.getFolderById(id); folder = true; }
  else {
    try { item = DriveApp.getFileById(id); } catch (e) { item = DriveApp.getFolderById(id); folder = true; }
  }
  const who = email.toLowerCase();
  if (item.getEditors().concat(item.getViewers()).some(u => String(u.getEmail()).toLowerCase() === who)) return;
  item.addViewer(email);
  ctx.data.run.shares.push({ i: id, f: folder ? 1 : 0, m: 'Viewer', e: email });
}

function undoSharing_(ctx) {
  const shares = ctx.data.run.shares;
  let failed = 0;
  shares.slice().reverse().forEach(s => {
    try {
      const item = s.f ? DriveApp.getFolderById(s.i) : DriveApp.getFileById(s.i);
      if (s.m === 'Editor') item.removeEditor(s.e); else item.removeViewer(s.e);
    } catch (e) { failed++; }
  });
  ctx.data.run.shares = [];
  log_(ctx, 'Undo sharing', (shares.length - failed) + ' undone' + (failed ? ', ' + failed + ' failed' : ''));
  return (shares.length - failed) + ' share(s) taken back' + (failed ? '; ' + failed + ' could not be (already removed?).' : '.');
}

function driveId_(url) {
  if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(url)) return null;
  const m = url.match(/\/folders\/([\w-]{10,})/) || url.match(/\/d\/([\w-]{10,})/) || url.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : null;
}

function parseLinks_(cell) {
  const out = [];
  String(cell || '').split(/\n+/).forEach(line => {
    const urls = line.match(/https?:\/\/\S+/g) || [];
    if (urls.length === 1) out.push({ url: urls[0], label: line.replace(urls[0], '').replace(/^[\s|:\-–]+|[\s|:\-–]+$/g, '') });
    else urls.forEach(u => out.push({ url: u, label: '' }));
  });
  return out;
}

function tryRename_(id, name) {
  try { DriveApp.getFolderById(id).setName(name); } catch (e) { /* folder moved or deleted */ }
}

// ─────────────────────────── Links deployment ───────────────────────────

function handleLink_(uid, action, key) {
  const invalid = { ok: false, message: 'That link is not valid.' };
  if (!/^[a-f0-9]{16}$/.test(uid) || !key) return invalid;
  const reg = regGet_(uid);
  if (!reg || !reg.k) return invalid;
  const h = hash_(key);
  const role = h === reg.k.o ? 'owner' : h === reg.k.t ? 'trusted' : h === reg.k.a ? 'app' : null;
  const allowed = { owner: ['checkin', 'status'], trusted: ['hold', 'report', 'status'], app: ['app.status', 'app.checkin'] };
  if (!role || allowed[role].indexOf(action) < 0) return invalid;
  const now = nowMs_();
  if (action === 'status' || action === 'app.status') {
    return { ok: true, message: statusLine_(reg.s || {}, role, now), status: publicStatus_(reg.s || {}, now) };
  }
  const t = action === 'app.checkin' ? 'checkin' : action;
  const res = linkEvent_(uid, t, role, '');
  return { ok: true, message: res.message, status: publicStatus_(res.r.s, now) };
}

/** Records a check-in, pause or report for the owner's own timer to apply, and updates the public status now. */
function linkEvent_(uid, t, role, by) {
  const now = nowMs_();
  let message = '';
  const r = regUpdate_(uid, x => {
    const s = x.s || (x.s = {});
    x.ev = x.ev || [];
    if (t === 'report' && (s.state === 'RELEASED')) { message = 'Lastly has already started sending. There is nothing more you need to do.'; return; }
    if (t === 'report' && (s.state === 'PENDING' || x.ev.some(e => e.t === 'report'))) {
      message = 'This has already been reported. Release starts ' + fmtTz_(s.releaseAt, s.tz) + '.'; return;
    }
    x.ev.push({ t: t, at: now, via: role, by: by || '' });
    if (t === 'checkin') {
      s.state = 'ARMED'; s.lastCheckin = now; s.holdUntil = 0;
      s.releaseAt = now + (s.triggerDays || 28) * DAY;
      s.nudgeAt = now + (s.firstNudgeDays || 7) * DAY;
      message = 'Checked in. Thank you.';
    } else if (t === 'hold') {
      s.state = 'ARMED'; s.holdUntil = now + (s.holdDays || 30) * DAY;
      s.releaseAt = s.holdUntil + (s.triggerDays || 28) * DAY;
      s.nudgeAt = s.holdUntil + (s.firstNudgeDays || 7) * DAY;
      message = 'Done. Lastly is paused until ' + fmtTz_(s.holdUntil, s.tz) + ' and ' + (s.name || 'the owner') + ' will be told.';
    } else {
      s.state = 'PENDING'; s.releaseAt = now + (s.grace || 72) * HOUR;
      message = 'Thank you. Release will start ' + fmtTz_(s.releaseAt, s.tz) + '. ' + (s.name || 'The owner') +
        ' will be alerted too, so if this is a mistake it can be cancelled before then.';
    }
  });
  return { message: message, r: r };
}

function linkPage_(p) {
  const uid = String(p.u || '');
  const action = String(p.a || 'status');
  const key = String(p.k || '');
  const reg = /^[a-f0-9]{16}$/.test(uid) ? regGet_(uid) : null;
  const h = key ? hash_(key) : '';
  const role = reg && reg.k ? (h === reg.k.o ? 'owner' : h === reg.k.t ? 'trusted' : null) : null;
  const ok = { owner: ['checkin', 'status'], trusted: ['hold', 'report', 'status'] };
  if (!role || ok[role].indexOf(action) < 0) {
    return page_('Link not recognised', '<p>This link is not valid. If someone sent it to you, check you copied all of it.</p>');
  }
  const s = reg.s || {};
  const n = esc_(s.name || 'They');
  let title;
  let text;
  let button = '';
  let danger = false;
  if (action === 'checkin') {
    title = 'Check in';
    text = 'Tap to confirm you are alive. This resets the clock.';
    button = 'I\'m alive';
  } else if (action === 'hold') {
    title = 'Pause Lastly for ' + n;
    text = 'Use this if ' + n + ' is alive but can\'t check in, for example in hospital or out of signal. It pauses everything for ' + (s.holdDays || 30) + ' days and lets ' + n + ' know you did it.';
    button = 'Pause for ' + (s.holdDays || 30) + ' days';
  } else if (action === 'report') {
    title = 'Report that ' + n + ' has died';
    text = 'This starts sending the messages and files ' + n + ' left, ' + (s.grace || 72) + ' hours from now, rather than waiting. ' + n + ' is alerted too, so a mistake can be cancelled.';
    button = 'Confirm';
    danger = true;
  } else {
    title = 'Lastly';
    text = esc_(statusLine_(s, role, nowMs_()));
  }
  const script = button
    ? '<script>function go(){var b=document.getElementById("go"),o=document.getElementById("out");b.disabled=true;b.textContent="Working…";' +
      'google.script.run.withSuccessHandler(function(m){o.textContent=m;b.style.display="none";})' +
      '.withFailureHandler(function(e){o.textContent="That didn\'t work: "+e.message;b.disabled=false;b.textContent="Try again";})' +
      '.linkAction(' + JSON.stringify(uid) + ',' + JSON.stringify(action) + ',' + JSON.stringify(key) + ');}</script>'
    : '';
  return page_(title, '<p>' + text + '</p>' +
    (button ? '<button id="go" class="' + (danger ? 'danger' : '') + '" onclick="go()">' + esc_(button) + '</button>' : '') +
    '<p id="out" class="out"></p>' + script);
}

function page_(title, body) {
  const css = ':root{color-scheme:light dark}body{font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:0;background:#f5f3ef;color:#1d2327}' +
    '.card{max-width:440px;margin:48px auto;padding:28px;background:#fff;border-radius:18px;box-shadow:0 1px 2px rgba(0,0,0,.06),0 8px 30px rgba(0,0,0,.06)}' +
    '.mark{font:600 13px/1 -apple-system,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#2f6f62;margin-bottom:18px}' +
    'h1{font-size:23px;margin:0 0 10px;font-weight:650}p{margin:0 0 16px}' +
    'button{font:600 17px -apple-system,sans-serif;padding:15px;border:0;border-radius:12px;background:#2f6f62;color:#fff;width:100%;cursor:pointer}' +
    'button.danger{background:#a33a2b}button:disabled{opacity:.6}.out{font-weight:600;margin-top:18px}' +
    '@media (prefers-color-scheme:dark){body{background:#121514;color:#e6e8e6}.card{background:#1b1f1e;box-shadow:none}}';
  return HtmlService.createHtmlOutput('<!DOCTYPE html><html><head><base target="_top"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css +
    '</style></head><body><div class="card"><div class="mark">Lastly</div><h1>' + esc_(title) + '</h1>' + body + '</div></body></html>')
    .setTitle('Lastly')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function statusLine_(s, role, now) {
  if (!s.state) return 'No status yet.';
  const who = role === 'trusted' ? (s.name || 'They') : 'You';
  if (s.state === 'RELEASED') return 'Lastly has started releasing.';
  if (s.state === 'PENDING') return 'A death report was made. Release starts ' + fmtTz_(s.releaseAt, s.tz) + ' unless ' + (role === 'trusted' ? (s.name || 'the owner') : 'you') + ' check' + (role === 'trusted' ? 's' : '') + ' in.';
  if (s.holdUntil > now) return 'Paused until ' + fmtTz_(s.holdUntil, s.tz) + '.';
  return who + ' last checked in ' + daysAgo_(now, s.lastCheckin) + '.';
}

function publicStatus_(s, now) {
  return {
    state: s.state || 'ARMED', name: s.name || '', lastCheckin: s.lastCheckin || 0, releaseAt: s.releaseAt || 0,
    holdUntil: s.holdUntil || 0, nudgeAt: s.nudgeAt || 0, testMode: !!s.testMode, people: s.people || 0, messages: s.messages || 0,
    text: statusLine_(s, 'owner', now), appUrl: config_().appUrl,
  };
}

// ─────────────────────────── Context, state, registry ───────────────────────────

function loadCtx_() {
  const p = uprops_();
  const id = p.getProperty('DATA_ID');
  if (!id) return null;
  let data;
  try {
    data = JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString());
  } catch (e) {
    throw new Error('Lastly could not read its data file in your Drive (' + e.message + '). If you deleted the Lastly folder, restore it from Drive\'s bin.');
  }
  const ctx = { uid: p.getProperty('UID'), dataId: id, data: normalise_(data), keys: JSON.parse(p.getProperty('KEYS') || '{}'), now: nowMs_() };
  ctx.st = readState_();
  return ctx;
}

/** One-off updates for accounts made before the app was renamed Lastly. */
function migrate_(ctx) {
  const d = ctx.data;
  if ((d.v || 0) >= 4) return;
  if (!d.letter.savedAt) d.letter.body = letterTemplate_(d.profile.name);
  if (d.settings.handover === OLD_HANDOVER) d.settings.handover = DEFAULT_SETTINGS.handover;
  try {
    const root = DriveApp.getFolderById(d.vault.rootId);
    if (root.getName() === OLD_NAME) root.setName('Lastly');
  } catch (e) { /* folder moved or renamed by hand */ }
  d.v = 4;
}

function normalise_(d) {
  d.profile = Object.assign({ name: '', altEmail: '', pushUrl: '', photoId: '', photoTried: false }, d.profile || {});
  d.wishes = Object.assign({ body: WISHES_TEMPLATE, to: [], docId: '', savedAt: 0 }, d.wishes || {});
  d.instructions = Object.assign({ body: INSTRUCTIONS_TEMPLATE, docId: '', savedAt: 0 }, d.instructions || {});
  d.counts = d.counts || {};
  d.letter = Object.assign({ on: false, subject: '', title: '', body: letterTemplate_(d.profile.name), docId: '', savedAt: 0 }, d.letter || {});
  d.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {});
  d.people = (d.people || []).map(q => Object.assign({ roles: [], groups: [], ownFolder: false, folderId: '' }, q));
  d.people.forEach(q => { q.letter = Object.assign({ mode: 'shared', body: '', docId: '' }, q.letter || {}); });
  d.groups = d.groups || [];
  d.messages = (d.messages || []).map(m => Object.assign({ active: true, to: { people: [], groups: [] }, delayDays: 0, includeFolders: true, links: '', body: '' }, m));
  d.messages.forEach(m => { m.to = Object.assign({ people: [], groups: [] }, m.to); });
  d.vault = d.vault || {};
  d.run = Object.assign({ sent: {}, shares: [], early: [] }, d.run || {});
  d.log = d.log || [];
  return d;
}

function saveCtx_(ctx) {
  const json = JSON.stringify(ctx.data, null, 1);
  if (json === ctx.savedJson) return;
  DriveApp.getFileById(ctx.dataId).setContent(json);
  ctx.savedJson = json;
}

function uprops_() { return PropertiesService.getUserProperties(); }

function readState_() {
  const p = uprops_().getProperties();
  const n = k => Number(p[k] || 0);
  return {
    state: p.STATE || 'ARMED',
    lastCheckin: n('LAST_CHECKIN'),
    holdUntil: n('HOLD_UNTIL'),
    pendingSince: n('PENDING_SINCE'),
    releasedAt: n('RELEASED_AT'),
    lastNudgeAt: n('LAST_NUDGE_AT'),
    trustedAlertedAt: n('TRUSTED_ALERTED_AT'),
    lastStatusMonth: p.LAST_STATUS_MONTH || '',
    lastTick: n('LAST_TICK'),
    confirmAskedAt: n('CONFIRM_ASKED_AT'),
  };
}

function saveState_(ctx, patch) {
  const out = {};
  Object.keys(patch).forEach(k => { out[k] = String(patch[k]); });
  uprops_().setProperties(out);
  ctx.st = readState_();
}

function effectiveStart_(ctx) {
  const snooze = ctx.data.settings.snoozeUntil ? dateMs_(ctx.data.settings.snoozeUntil, ctx.data.settings.timeZone) : 0;
  return Math.max(ctx.st.lastCheckin || 0, ctx.st.holdUntil || 0, snooze || 0);
}

function regGet_(uid) {
  const v = PropertiesService.getScriptProperties().getProperty('U_' + uid);
  return v ? JSON.parse(v) : null;
}

function regUpdate_(uid, fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const r = regGet_(uid) || { k: {}, ev: [], s: {} };
    fn(r);
    PropertiesService.getScriptProperties().setProperty('U_' + uid, JSON.stringify(r));
    return r;
  } finally {
    lock.releaseLock();
  }
}

function registryKeys_(ctx) {
  regUpdate_(ctx.uid, r => { r.k = { o: hash_(ctx.keys.owner), t: hash_(ctx.keys.trusted), a: hash_(ctx.keys.app) }; });
}

/** The small public status the Links deployment and the phone app can read. */
function publish_(ctx) {
  const d = ctx.data;
  const s = d.settings;
  const st = ctx.st;
  const start = effectiveStart_(ctx);
  const snap = {
    state: st.state, name: d.profile.name, lastCheckin: st.lastCheckin, holdUntil: st.holdUntil,
    releaseAt: st.state === 'ARMED' ? start + s.triggerDays * DAY : st.state === 'PENDING' ? st.pendingSince + s.reportGraceHours * HOUR : st.releasedAt,
    nudgeAt: st.state === 'ARMED' ? start + s.firstNudgeDays * DAY : 0,
    testMode: s.testMode, grace: s.reportGraceHours, holdDays: s.holdDays, triggerDays: s.triggerDays, firstNudgeDays: s.firstNudgeDays, tz: s.timeZone,
    people: d.people.length, messages: d.messages.filter(m => m.active).length,
  };
  const peers = peerList_(ctx);
  const findable = s.findable !== false ? 1 : 0;
  const reg = regGet_(ctx.uid);
  const before = reg && reg.p ? reg.p.map(x => x.h) : [];
  if (!(reg && JSON.stringify(reg.s) === JSON.stringify(snap) && JSON.stringify(reg.p || []) === JSON.stringify(peers) && reg.f === findable)) {
    regUpdate_(ctx.uid, r => { r.s = snap; r.p = peers; r.f = findable; });
  }
  indexPeers_(ctx.uid, before, peers.map(x => x.h), ownerEmail_(), !!findable);
}

// ─────────────────────────── View for the web app ───────────────────────────

function view_(ctx) {
  const d = ctx.data;
  const s = d.settings;
  const st = ctx.st;
  const start = effectiveStart_(ctx);
  const cfg = config_();
  const pair = cfg.linksUrl ? 'DBX1|' + cfg.linksUrl + '|' + ctx.uid + '|' + ctx.keys.app : '';
  const folders = [{ id: d.vault.everyoneId, name: 'Everyone', kind: 'everyone', url: folderUrl_(d.vault.everyoneId) }]
    .concat(d.groups.map(g => ({ id: g.folderId, name: g.name, kind: 'group', groupId: g.id, url: folderUrl_(g.folderId) })))
    .concat(d.people.filter(q => q.ownFolder && q.folderId).map(q => ({ id: q.folderId, name: 'Just for ' + q.name, kind: 'person', personId: q.id, url: folderUrl_(q.folderId) })));
  return {
    me: ownerEmail_(),
    isAdmin: isAdmin_(),
    profile: d.profile,
    settings: s,
    people: d.people.map(q => Object.assign({}, q, {
      onLastly: onLastly_(q.email),
      canSee: foldersFor_(d, q).map(f => boxLabel_(f)),
      letter: { mode: q.letter.mode, body: q.letter.body, docUrl: q.letter.docId ? docUrl_(q.letter.docId) : '' },
      boxUrl: q.ownFolder && q.folderId ? folderUrl_(q.folderId) : '',
    })),
    letter: { on: d.letter.on, subject: d.letter.subject || defaultSubject_(d), title: d.letter.title || defaultTitle_(d), body: d.letter.body,
      docUrl: d.letter.docId ? docUrl_(d.letter.docId) : '', savedAt: d.letter.savedAt, template: letterTemplate_(d.profile.name),
      sent: d.people.filter(q => d.run.sent['letter|' + q.email.toLowerCase()]).length },
    hasPhoto: !!d.profile.photoId,
    wishes: { body: d.wishes.body, to: d.wishes.to, savedAt: d.wishes.savedAt, docUrl: d.wishes.docId ? docUrl_(d.wishes.docId) : '', template: WISHES_TEMPLATE },
    instructions: { body: d.instructions.body, savedAt: d.instructions.savedAt, docUrl: d.instructions.docId ? docUrl_(d.instructions.docId) : '', template: INSTRUCTIONS_TEMPLATE },
    peers: peers_(ctx),
    appUrl: config_().appUrl,
    groups: d.groups.map(g => Object.assign({}, g, { url: folderUrl_(g.folderId) })),
    messages: d.messages.map(m => Object.assign({}, m, { reach: recipients_(d, m).length, sentCount: recipients_(d, m).filter(q => d.run.sent[m.id + '|' + q.email.toLowerCase()]).length })),
    vault: { rootUrl: folderUrl_(d.vault.rootId), vaultUrl: folderUrl_(d.vault.vaultId), folders: folders },
    status: {
      state: st.state,
      lastCheckin: st.lastCheckin,
      firstNudgeAt: st.state === 'ARMED' ? start + s.firstNudgeDays * DAY : 0,
      checkersAt: st.state === 'ARMED' && s.trustedAlertDays > 0 ? start + s.trustedAlertDays * DAY : 0,
      releaseAt: st.state === 'ARMED' ? start + s.triggerDays * DAY : st.state === 'PENDING' ? st.pendingSince + s.reportGraceHours * HOUR : st.releasedAt,
      holdUntil: st.holdUntil > ctx.now ? st.holdUntil : 0,
      snoozedUntil: start > st.lastCheckin && start > st.holdUntil ? start : 0,
      lastTick: st.lastTick,
      shares: d.run.shares.length,
      sent: Object.keys(d.run.sent).length,
      awaitingConfirm: st.state === 'ARMED' && s.confirmRelease && st.confirmAskedAt >= start && st.confirmAskedAt > 0,
      strict: !!(s.confirmRelease && checkers_(d).length),
    },
    links: { checkin: link_(ctx, 'checkin'), hold: link_(ctx, 'hold'), report: link_(ctx, 'report'), pair: pair,
      pairIntent: pair ? 'intent://pair?c=' + encodeURIComponent(pair) + '#Intent;scheme=deadbox;package=' + ANDROID_PACKAGE + ';end' : '' },
    plan: plan_(),
    warnings: warnings_(ctx),
    log: d.log.slice(0, 40),
    now: ctx.now,
  };
}

function warnings_(ctx) {
  const d = ctx.data;
  const w = [];
  if (!config_().linksUrl) w.push('Check-in links are not available yet. The person who runs this Lastly app needs to finish setting it up.');
  if (!checkers_(d).length) w.push('Nobody checks on you yet. Mark at least one person as "Checks on you" so they can pause Lastly or report your death.');
  if (!letterReady_(d) && !d.messages.some(m => m.active)) w.push('Nothing is ready to send yet. Write your letter.');
  if (d.settings.testMode) w.push('Test mode is on. Everything comes to you and nothing is shared.');
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'tick')) w.push('Lastly\'s hourly timer is missing. Open Settings → Repair.');
  else if (ctx.st.lastTick && ctx.now - ctx.st.lastTick > 3 * HOUR) w.push('Lastly\'s hourly timer hasn\'t run since ' + fmt_(ctx, ctx.st.lastTick) + '.');
  return w;
}

// ─────────────────────────── Plans and licences ───────────────────────────

function plan_() {
  const cfg = config_();
  const email = ownerEmail_();
  const lic = JSON.parse(uprops_().getProperty('LICENCE') || 'null');
  const comp = cfg.adminEmails.indexOf(email) >= 0 || cfg.compEmails.indexOf(email) >= 0;
  return {
    pro: !cfg.paywall || comp || !!(lic && lic.ok),
    paywall: !!cfg.paywall,
    comp: comp,
    free: FREE,
    checkoutUrl: cfg.checkoutUrl,
    priceText: cfg.priceText,
    available: !!(cfg.licenceProvider && cfg.productId),
    licence: lic ? { masked: mask_(lic.key), ok: lic.ok, note: lic.note || '', checkedAt: lic.checkedAt } : null,
  };
}

function isPro_() { return plan_().pro; }

function activateLicence_(key) {
  if (!key) throw new Error('Paste your licence key.');
  const res = verifyLicence_(key, true);
  uprops_().setProperty('LICENCE', JSON.stringify({ key: key, ok: res.ok, note: res.note, checkedAt: nowMs_() }));
  if (!res.ok) throw new Error(res.note || 'That licence key was not accepted.');
  return 'Pro is on. Thank you.';
}

function maybeRecheckLicence_() {
  const lic = JSON.parse(uprops_().getProperty('LICENCE') || 'null');
  if (!lic || nowMs_() - (lic.checkedAt || 0) < 30 * DAY) return;
  try {
    const res = verifyLicence_(lic.key, false);
    if (res.unreachable) return;
    uprops_().setProperty('LICENCE', JSON.stringify({ key: lic.key, ok: res.ok, note: res.note, checkedAt: nowMs_() }));
  } catch (e) { /* keep the last answer */ }
}

function verifyLicence_(key, first) {
  const cfg = config_();
  if (!cfg.licenceProvider || !cfg.productId) throw new Error('Upgrades aren\'t available yet.');
  let res;
  try {
    if (cfg.licenceProvider === 'gumroad') {
      res = UrlFetchApp.fetch('https://api.gumroad.com/v2/licenses/verify', {
        method: 'post', muteHttpExceptions: true,
        payload: { product_id: cfg.productId, license_key: key, increment_uses_count: first ? 'true' : 'false' },
      });
    } else {
      res = UrlFetchApp.fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
        method: 'post', muteHttpExceptions: true, headers: { Accept: 'application/json' }, payload: { license_key: key },
      });
    }
  } catch (e) {
    return { ok: false, unreachable: true, note: 'Couldn\'t reach the licence server. Try again later.' };
  }
  const code = res.getResponseCode();
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) { /* not JSON */ }
  if (code >= 500) return { ok: false, unreachable: true, note: 'The licence server had a problem. Try again later.' };
  if (cfg.licenceProvider === 'gumroad') {
    const p = j.purchase || {};
    if (!j.success) return { ok: false, note: 'That licence key was not recognised.' };
    if (p.refunded || p.disputed || p.chargebacked) return { ok: false, note: 'That purchase was refunded or disputed.' };
    if (p.subscription_ended_at || p.subscription_failed_at) return { ok: false, note: 'That subscription has ended.' };
    if (first && Number(j.uses) > 5) return { ok: false, note: 'That key has been used on too many accounts.' };
    return { ok: true, note: '' };
  }
  const lk = j.license_key || {};
  if (!j.valid) return { ok: false, note: 'That licence key was not recognised.' };
  if (j.meta && cfg.productId && String(j.meta.product_id) !== String(cfg.productId)) return { ok: false, note: 'That key is for a different product.' };
  if (lk.status === 'expired' || lk.status === 'disabled') return { ok: false, note: 'That licence has ' + lk.status + '.' };
  return { ok: true, note: '' };
}

// ─────────────────────────── Email helpers ───────────────────────────

function ownerEmail_() { return effective_(); }

function notifyOwner_(ctx, subject, body, link) {
  const d = ctx.data;
  const to = [ownerEmail_()].concat(d.profile.altEmail ? [d.profile.altEmail] : []).join(',');
  try {
    MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Lastly' });
  } catch (e) {
    log_(ctx, 'Email to you failed', e.message);
  }
  push_(ctx, subject, body, link);
}

/** Emails someone other than the owner, redirected to the owner in test mode. */
function sendTo_(ctx, email, subject, body, fromName) {
  const test = ctx.data.settings.testMode;
  try {
    MailApp.sendEmail({
      to: test ? ownerEmail_() : email,
      subject: (test ? '[TEST → ' + email + '] ' : '') + subject,
      body: (test ? 'TEST MODE: in live mode this goes to ' + email + '.\n\n' : '') + body,
      name: fromName,
    });
  } catch (e) {
    log_(ctx, 'Email failed', email + ': ' + e.message);
  }
}

function push_(ctx, title, message, link) {
  const url = ctx.data.profile.pushUrl;
  if (!url) return;
  try {
    const ntfy = /ntfy/i.test(url);
    const opts = ntfy
      ? { method: 'post', contentType: 'text/plain; charset=utf-8', payload: message, muteHttpExceptions: true,
          headers: { Title: String(title).replace(/[^\x20-\x7E]/g, '-'), Priority: 'high', Tags: 'warning' } }
      : { method: 'post', contentType: 'application/json', payload: JSON.stringify({ title: title, message: message, url: link || '' }), muteHttpExceptions: true };
    if (ntfy && link) opts.headers.Click = link;
    UrlFetchApp.fetch(url, opts);
  } catch (e) {
    log_(ctx, 'Push failed', e.message);
  }
}

function checkers_(d) { return d.people.filter(q => q.roles.indexOf('checker') >= 0); }

function link_(ctx, action) {
  const base = config_().linksUrl;
  const key = action === 'checkin' ? ctx.keys.owner : ctx.keys.trusted;
  return base && key && ctx.uid ? base + '?u=' + ctx.uid + '&a=' + action + '&k=' + key : '';
}

function checkinHint_(ctx) { return link_(ctx, 'checkin') || 'Open Lastly and tap "I\'m alive".'; }

// ─────────────────────────── Small helpers ───────────────────────────

function config_() {
  const raw = PropertiesService.getScriptProperties().getProperty('CONFIG');
  const c = Object.assign({ adminEmails: [], compEmails: [], appUrl: '', linksUrl: '', paywall: false, licenceProvider: '', productId: '', checkoutUrl: '', priceText: '', supportEmail: '' }, raw ? JSON.parse(raw) : {});
  c.adminEmails = c.adminEmails.map(lc_);
  c.compEmails = c.compEmails.map(lc_);
  return c;
}

function saveConfig_(c) { PropertiesService.getScriptProperties().setProperty('CONFIG', JSON.stringify(c)); }

function me_() { return lc_(Session.getActiveUser().getEmail()); }
function effective_() { return lc_(Session.getEffectiveUser().getEmail()); }
function isSelf_() { const a = me_(); return !!a && a === effective_(); }
function isAdmin_() { return isSelf_() && config_().adminEmails.indexOf(me_()) >= 0; }
function lc_(s) { return String(s || '').trim().toLowerCase(); }

function log_(ctx, ev, detail) {
  ctx.data.log.unshift({ at: ctx.now, ev: ev, detail: detail || '' });
  if (ctx.data.log.length > 150) ctx.data.log.length = 150;
}

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s))
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function newKey_() { return Utilities.getUuid().replace(/-/g, ''); }
function newId_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function isEmail_(s) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim()); }
function clean_(s, max) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max); }
function mask_(k) { k = String(k || ''); return k.length > 8 ? k.slice(0, 4) + '…' + k.slice(-4) : '••••'; }
function firstName_(name) { return String(name || '').trim().split(/\s+/)[0] || 'there'; }

function validEmailOrBlank_(s, label) {
  const v = String(s || '').trim();
  if (v && !isEmail_(v)) throw new Error(label + ' is not a valid email address.');
  return v;
}

function isQuiet_(s, now) {
  const q = parseQuiet_(s.quietHours);
  if (!q || q.start === q.end) return false;
  const h = Number(Utilities.formatDate(new Date(now), s.timeZone || 'Europe/London', 'H'));
  return q.start > q.end ? (h >= q.start || h < q.end) : (h >= q.start && h < q.end);
}

function parseQuiet_(text) {
  const m = String(text || '').match(/^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/);
  return m && Number(m[1]) < 24 && Number(m[2]) < 24 ? { start: Number(m[1]), end: Number(m[2]) } : null;
}

/** Midnight at the start of a yyyy-MM-dd date in the given time zone. */
function dateMs_(ymd, tz) {
  const m = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const offset = Utilities.formatDate(new Date(utc), tz || 'Europe/London', 'Z');
  const om = offset.match(/([+-])(\d{2})(\d{2})/);
  const mins = om ? (om[1] === '-' ? -1 : 1) * (Number(om[2]) * 60 + Number(om[3])) : 0;
  return utc - mins * 60000;
}

function nowMs_() { return Date.now(); }
function fmt_(ctx, ms) { return fmtTz_(ms, ctx.data.settings.timeZone); }
function fmtTz_(ms, tz) { return ms ? Utilities.formatDate(new Date(ms), tz || 'Europe/London', 'EEE d MMM yyyy, HH:mm') : '-'; }
function monthKey_(ms, tz) { return Utilities.formatDate(new Date(ms), tz || 'Europe/London', 'yyyy-MM'); }

function daysAgo_(now, then) {
  if (!then) return 'never';
  const d = Math.floor((now - then) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
}

function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function para_(s) { return esc_(s).replace(/\n/g, '<br>'); }

window.GAS = {api: typeof api === "function" ? api : undefined, adminApi: typeof adminApi === "function" ? adminApi : undefined, appPage: typeof appPage === "function" ? appPage : undefined, linkAction: typeof linkAction === "function" ? linkAction : undefined, tick: typeof tick === "function" ? tick : undefined, claimAdmin: typeof claimAdmin === "function" ? claimAdmin : undefined};
})();
