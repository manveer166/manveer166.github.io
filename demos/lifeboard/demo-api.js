// Life board demo: the board's API, answered inside the browser instead of by the Cloudflare server.
// Same rules as worker/src/board.ts (weekly targets, nudges, quadrants, outcomes), with made-up starting data.
// Changes are kept in this browser only.
(function(){
'use strict';
const KEY = 'lifeboard.demo.db.v1';
const DAY = 86400000;
const URGENT_DAYS = 3;
const toUtc = d => Date.parse(d + 'T00:00:00Z');
const addDays = (d, n) => new Date(toUtc(d) + n * DAY).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((toUtc(b) - toUtc(a)) / DAY);
const isoWeekday = d => { const w = new Date(toUtc(d)).getUTCDay(); return w === 0 ? 7 : w; };
const mondayOf = d => addDays(d, 1 - isoWeekday(d));
const weekDays = m => Array.from({ length: 7 }, (_, i) => addDays(m, i));
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const nowIso = () => new Date().toISOString();
const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const norm = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const clampTarget = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(7, Math.max(1, n)) : 3; };
class Err extends Error { constructor(status, msg){ super(msg); this.status = status; } }

// A seeded random, so the made-up history looks the same every time you open the demo fresh.
let seed = 20261205;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

function fresh(){
  const t = today(), mon = mondayOf(t);
  const areas = [
    ['career', 'Career', 'Applied, followed up or prepped for a role', 5],
    ['health', 'Health', 'One health step: booked, attended or followed a plan', 2],
    ['training', 'Training', 'Trained for 45–60 minutes', 4],
    ['food', 'Weigh-in & food', 'Weighed in and logged food', 7],
    ['mornings', 'Mornings', 'Up by 7:00', 7],
    ['writing', 'Writing', '45 minutes on the newsletter', 4],
    ['projects', 'Projects', '45 minutes on the one chosen project', 3],
    ['people', 'People', 'Reached out to family or a friend', 3],
    ['home', 'Home', '15-minute house reset', 5],
  ].map(([id, name, measure, target], position) => ({ id, position, name, measure, target, next: '', auto: id === 'training' ? 'exercise' : id === 'food' ? 'weight' : '' }));
  areas[6].next = 'Finish the onboarding screens';
  areas[4].next = 'Phone charges in the kitchen, not the bedroom';
  const ticks = [];
  // Eight past weeks, getting a little better each week, then this week up to yesterday.
  for (let w = 8; w >= 0; w--){
    const m = addDays(mon, -7 * w);
    for (const a of areas){
      const rate = Math.min(.95, (a.target / 7) * (.7 + (8 - w) * .05) + .05);
      for (const d of weekDays(m)) if (d < t && rnd() < rate) ticks.push([a.id, d]);
    }
  }
  const task = (id, title, o) => Object.assign({ id, title, notes: '', area: '', due: '', important: false, urgent: null, done: false, done_at: '', inbox: false, source: 'web', created_at: addDays(t, -3) + 'T09:00:00.000Z', updated_at: addDays(t, -3) + 'T09:00:00.000Z' }, o);
  const tasks = [
    task('t-cv', 'Update the CV with this year’s projects', { area: 'career', important: true, due: addDays(t, 1) }),
    task('t-dentist', 'Book a dentist check-up', { area: 'health', important: true, due: addDays(t, 2) }),
    task('t-plan', 'Plan next week’s training sessions', { area: 'training', important: true }),
    task('t-draft', 'Draft the next newsletter intro', { area: 'writing', important: true }),
    task('t-parcel', 'Return the parcel before the window closes', { due: addDays(t, 1) }),
    task('t-receipts', 'File this month’s receipts', {}),
    task('t-call', 'Call Gran on Sunday', { area: 'people', important: true, done: true, done_at: addDays(t, -1) }),
    task('t-i1', 'Idea: a reading list page', { inbox: true, source: 'Claude', created_at: addDays(t, -1) + 'T21:10:00.000Z' }),
    task('t-i2', 'Look into a standing desk', { inbox: true, source: 'android', created_at: nowIso() }),
  ];
  const metrics = [
    { id: 'weight', position: 0, name: 'Weight', unit: 'kg', kind: 'level', direction: 'down', target: 80, source: 'manual' },
    { id: 'interviews', position: 1, name: 'Interviews booked', unit: '', kind: 'count', direction: 'up', target: null, source: 'manual' },
  ];
  const values = [];
  let kg = 86.4;
  for (let d = addDays(t, -60); d < t; d = addDays(d, 1)){
    kg -= .07 + (rnd() - .5) * .35;
    if (rnd() < .8) values.push(['weight', d, Math.round(kg * 10) / 10]);
    if (rnd() < .06) values.push(['interviews', d, 1]);
  }
  const lastMon = addDays(mon, -7);
  const reviews = [{ week: lastMon, moved: 'Trained four times and kept mornings on track.', slipped: 'Writing: only one session.', next3: 'Two writing sessions before Thursday\nBook the dentist\nShip the onboarding screens', saved_at: addDays(mon, -1) + 'T19:30:00.000Z' }];
  const goal = { text: 'Ship the side project and run a half marathon', by: addDays(mon, 7 * 9 - 1), why: 'Proof to myself that I finish things.' };
  return { goal, areas, ticks, tasks, metrics, values, reviews, activity: [] };
}

let db;
try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
if (!db || !db.areas) db = fresh();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };

const log = (source, action, detail) => { db.activity.unshift({ at: nowIso(), source: str(source, 60) || 'web', action, detail: str(detail, 300) }); db.activity.length = Math.min(db.activity.length, 30); };
function tickMap(from){ const m = new Map(); for (const [a, d] of db.ticks) if (d >= from){ if (!m.has(a)) m.set(a, new Set()); m.get(a).add(d); } return m; }
function findArea(list, ref){
  if (typeof ref !== 'string' || !ref.trim()) return null;
  const r = norm(ref);
  return list.find(a => a.id === ref) || list.find(a => norm(a.id) === r) || list.find(a => norm(a.name) === r) ||
    list.find(a => a.name && norm(a.name).startsWith(r)) || list.find(a => a.name && r.length >= 3 && norm(a.name).includes(r)) || null;
}
function requireArea(ref){ const a = findArea(db.areas, ref); if (!a) throw new Err(404, `No area matches "${ref}"`); return a; }
function isUrgent(t, day){ if (t.urgent === true) return true; if (t.urgent === false) return false; return !!t.due && dayDiff(day, t.due) <= URGENT_DAYS; }
function quadrant(t, day){ if (t.inbox) return 'inbox'; const u = isUrgent(t, day); return t.important ? (u ? 'do' : 'schedule') : (u ? 'batch' : 'drop'); }
function areaStatus(a, ticks, monday, day){
  const days = weekDays(monday).filter(d => ticks && ticks.has(d));
  const hits = days.length, thisWeek = mondayOf(day) === monday, past = monday < mondayOf(day);
  const expected = past ? a.target : thisWeek ? (a.target * isoWeekday(day)) / 7 : 0;
  const met = hits >= a.target, behind = !met && hits < Math.floor(expected + 1e-9);
  const tickedToday = !!(ticks && ticks.has(day)), tickedYesterday = !!(ticks && ticks.has(addDays(day, -1)));
  const daysLeft = thisWeek ? 8 - isoWeekday(day) : past ? 0 : 7;
  const needed = Math.max(0, a.target - hits), inReach = !met && needed <= daysLeft;
  let nudge = null;
  if (thisWeek && !met && !tickedToday){
    if (a.target === 7 && !tickedYesterday) nudge = 'second_miss';
    else if (inReach && needed === daysLeft) nudge = 'must_today';
    else if (behind) nudge = 'behind';
  }
  return { id: a.id, name: a.name || 'Unnamed area', measure: a.measure, target: a.target, next: a.next, auto: a.auto, hits, met, behind,
    expected_by_today: Math.round(expected * 10) / 10, ticked_today: tickedToday, days, ticked_yesterday: tickedYesterday, days_left: daysLeft, in_reach: inReach, nudge };
}
function openTasks(includeDoneSince){
  const since = includeDoneSince || '9999-12-31';
  return db.tasks.filter(t => !t.done || t.done_at >= since)
    .sort((a, b) => (a.done - b.done) || ((a.due === '') - (b.due === '')) || a.due.localeCompare(b.due) || a.created_at.localeCompare(b.created_at));
}
function cleanTask(input, base){
  const t = Object.assign({}, base);
  if (input.title !== undefined){ t.title = str(input.title, 200).trim(); if (!t.title) throw new Err(400, 'title is required'); }
  if (input.notes !== undefined) t.notes = str(input.notes, 2000);
  if (input.area !== undefined) t.area = input.area === '' || input.area === null ? '' : requireArea(input.area).id;
  if (input.due !== undefined){ if (input.due === '' || input.due === null) t.due = ''; else if (isDay(input.due)) t.due = input.due; else throw new Err(400, 'due must be YYYY-MM-DD or empty'); }
  if (input.important !== undefined) t.important = !!input.important;
  if (input.urgent !== undefined) t.urgent = input.urgent === null || input.urgent === 'auto' ? null : !!input.urgent;
  if (input.done !== undefined){ const d = !!input.done; if (d !== t.done) t.done_at = d ? today() : ''; t.done = d; }
  if (input.inbox !== undefined) t.inbox = !!input.inbox;
  return t;
}
function addTask(input, source){
  if (input.title === undefined) throw new Err(400, 'title is required');
  const now = nowIso();
  const t = cleanTask(input, { id: 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), title: '', notes: '', area: '', due: '', important: false, urgent: null, done: false, done_at: '', inbox: false, source: str(source, 60), created_at: now, updated_at: now });
  db.tasks.push(t); log(source, t.inbox ? 'capture' : 'add task', t.title); return t;
}
function getMetrics(){
  const t = today(), periodStart = db.goal.by ? addDays(db.goal.by, -84) : addDays(t, -84);
  return [...db.metrics].sort((a, b) => a.position - b.position).map(m => {
    const values = db.values.filter(v => v[0] === m.id).sort((a, b) => a[1].localeCompare(b[1])).map(v => ({ day: v[1], value: v[2] }));
    const latest = values.length ? values[values.length - 1] : null;
    let change4w = null;
    if (m.kind === 'level' && latest){ const base = values.find(v => v.day >= addDays(t, -28)); if (base && base.day !== latest.day) change4w = Math.round((latest.value - base.value) * 10) / 10; }
    const total = m.kind === 'count' ? values.filter(v => v.day >= periodStart).reduce((n, v) => n + v.value, 0) : null;
    const last4 = m.kind === 'count' ? values.filter(v => v.day >= addDays(t, -28)).reduce((n, v) => n + v.value, 0) : null;
    return Object.assign({}, m, { values, latest, change_4w: change4w, total, last_4w: last4, period_start: periodStart });
  });
}
function findMetric(ref){ const m = findArea(db.metrics, ref); if (!m) throw new Err(404, `No outcome matches "${ref}"`); return m; }
function fullState(){
  const t = today(), from = addDays(mondayOf(t), -7 * Math.ceil(120 / 7)), ticks = tickMap(from);
  return {
    today: t, week_start: mondayOf(t), urgent_days: URGENT_DAYS, goal: Object.assign({}, db.goal),
    areas: [...db.areas].sort((a, b) => a.position - b.position).map(a => Object.assign({}, a, { ticks: [...(ticks.get(a.id) || [])].sort() })),
    tasks: openTasks(addDays(t, -14)).map(x => Object.assign({}, x, { quadrant: quadrant(x, t) })),
    reviews: [...db.reviews].sort((a, b) => b.week.localeCompare(a.week)), activity: db.activity, metrics: getMetrics(),
  };
}
const parseDay = (ref, t) => { if (ref == null || ref === '' || ref === 'today') return t; if (ref === 'yesterday') return addDays(t, -1); return isDay(ref) ? ref : null; };

function handle(method, path, body, source){
  const seg = path.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent), m = method, t = today();
  switch (seg[0]){
    case 'state': if (m === 'GET') return fullState(); break;
    case 'summary': if (m === 'GET') return { today: t, demo: true }; break;
    case 'links': if (m === 'GET') return { board: 'This demo', mcp: '', openapi: '', calendar: '', dial: '', share: '' }; break;
    case 'goal':
      if (m === 'PUT' || m === 'PATCH'){
        if (body.text !== undefined) db.goal.text = str(body.text, 240);
        if (body.by !== undefined){ if (body.by !== '' && !isDay(body.by)) throw new Err(400, 'by must be YYYY-MM-DD or empty'); db.goal.by = body.by; }
        if (body.why !== undefined) db.goal.why = str(body.why, 600);
        log(source, 'goal', db.goal.text); return Object.assign({}, db.goal);
      } break;
    case 'areas':
      if (seg[1] && (m === 'PATCH' || m === 'PUT')){
        const a = requireArea(seg[1]);
        if (body.name !== undefined) a.name = str(body.name, 40);
        if (body.measure !== undefined) a.measure = str(body.measure, 140);
        if (body.target !== undefined) a.target = clampTarget(body.target);
        if (body.next !== undefined) a.next = str(body.next, 200);
        if (body.auto !== undefined){ const auto = str(body.auto, 20); if (auto) for (const x of db.areas) if (x.auto === auto) x.auto = ''; a.auto = auto; }
        log(source, 'area', a.name); return Object.assign({}, a);
      } break;
    case 'ticks':
      if (m === 'POST'){
        const a = requireArea(body.area), day = parseDay(body.day, t);
        if (!day) throw new Err(400, 'day must be YYYY-MM-DD');
        if (day > t) throw new Err(400, 'You can’t tick a day that hasn’t happened yet');
        const has = db.ticks.some(([x, d]) => x === a.id && d === day);
        const want = body.on === 'toggle' ? !has : !(body.on === false || body.on === 'false' || body.on === 0);
        if (want && !has) db.ticks.push([a.id, day]);
        if (!want) db.ticks = db.ticks.filter(([x, d]) => !(x === a.id && d === day));
        log(source, want ? 'tick' : 'untick', a.name + ' ' + day);
        const monday = mondayOf(day);
        return Object.assign({ ticked: want, day }, areaStatus(a, tickMap(addDays(monday, -1)).get(a.id), monday, t));
      } break;
    case 'tasks':
      if (!seg[1] && m === 'POST') return addTask(body, source);
      if (seg[1] && m === 'PATCH'){
        const i = db.tasks.findIndex(x => x.id === seg[1]); if (i < 0) throw new Err(404, 'No task with id ' + seg[1]);
        const cur = db.tasks[i];
        const triage = body.inbox === undefined && (body.important !== undefined || body.urgent !== undefined || body.area !== undefined || body.due !== undefined);
        const nt = cleanTask(triage ? Object.assign({}, body, { inbox: false }) : body, cur); nt.updated_at = nowIso();
        db.tasks[i] = nt; log(source, body.done !== undefined && nt.done !== cur.done ? (nt.done ? 'done' : 'reopen') : 'edit task', nt.title); return nt;
      }
      if (seg[1] && m === 'DELETE'){ const cur = db.tasks.find(x => x.id === seg[1]); if (!cur) throw new Err(404, 'No task with id ' + seg[1]); db.tasks = db.tasks.filter(x => x !== cur); log(source, 'remove task', cur.title); return { deleted: seg[1] }; }
      if (!seg[1] && m === 'GET') return openTasks().map(x => Object.assign({}, x, { quadrant: quadrant(x, t) }));
      break;
    case 'inbox':
      if (m === 'POST'){
        const lines = str(body.text, 4000).split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean).slice(0, 20);
        if (!lines.length) throw new Err(400, 'Nothing to capture');
        return lines.map(l => addTask({ title: l.slice(0, 200), inbox: true }, source));
      } break;
    case 'reviews':
      if (m === 'PUT'){
        const week = mondayOf(seg[1] || t), cur = db.reviews.find(r => r.week === week);
        const r = { week, moved: body.moved !== undefined ? str(body.moved, 4000) : (cur && cur.moved) || '', slipped: body.slipped !== undefined ? str(body.slipped, 4000) : (cur && cur.slipped) || '', next3: body.next3 !== undefined ? str(body.next3, 2000) : (cur && cur.next3) || '', saved_at: nowIso() };
        db.reviews = db.reviews.filter(x => x.week !== week).concat(r);
        const added = [];
        if (body.add_next_to_schedule){
          const open = new Set(openTasks().map(x => norm(x.title)));
          for (const line of r.next3.split('\n').map(x => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean).slice(0, 10)){
            if (open.has(norm(line))) continue;
            added.push(addTask({ title: line.slice(0, 200), important: true, urgent: false }, source)); open.add(norm(line));
          }
        }
        log(source, 'review', week); return { review: r, added };
      } break;
    case 'metrics': {
      if (!seg[1] && m === 'GET') return getMetrics();
      if (seg[1] && seg[2] === 'values' && m === 'POST'){
        const mt = findMetric(seg[1]), v = Number(body.value), day = parseDay(body.day, t);
        if (!Number.isFinite(v)) throw new Err(400, 'value must be a number');
        if (!day || day > t) throw new Err(400, 'You can’t log a day that hasn’t happened yet');
        const ex = db.values.find(x => x[0] === mt.id && x[1] === day);
        if (ex) ex[2] = mt.kind === 'count' ? ex[2] + v : v; else db.values.push([mt.id, day, v]);
        log(source, 'outcome', mt.name + ' ' + v); return getMetrics().find(x => x.id === mt.id);
      }
      if (seg[1] && seg[2] === 'values' && seg[3] && m === 'DELETE'){ const mt = findMetric(seg[1]); db.values = db.values.filter(x => !(x[0] === mt.id && x[1] === seg[3])); return { deleted: mt.id + ' ' + seg[3] }; }
      if ((!seg[1] && m === 'POST') || (seg[1] && !seg[2] && m === 'PATCH')){
        let mt = seg[1] ? findMetric(seg[1]) : null;
        if (!mt){
          const name = str(body.name, 40).trim(); if (!name) throw new Err(400, 'name is required');
          let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'metric';
          while (db.metrics.some(d => d.id === id)) id += '-2';
          mt = { id, position: db.metrics.length, name, unit: '', kind: 'level', direction: 'up', target: null, source: 'manual' }; db.metrics.push(mt);
        }
        if (body.name !== undefined) mt.name = str(body.name, 40).trim() || mt.name;
        if (body.unit !== undefined) mt.unit = str(body.unit, 12);
        if (body.kind !== undefined) mt.kind = body.kind === 'count' ? 'count' : 'level';
        if (body.direction !== undefined) mt.direction = body.direction === 'down' ? 'down' : 'up';
        if (body.target !== undefined){ const n = body.target === null || body.target === '' ? null : Number(body.target); mt.target = Number.isFinite(n) ? n : null; }
        if (body.source !== undefined) mt.source = String(body.source);
        log(source, 'outcome settings', mt.name); return Object.assign({}, mt);
      }
      if (seg[1] && !seg[2] && m === 'DELETE'){ const mt = findMetric(seg[1]); db.metrics = db.metrics.filter(x => x !== mt); db.values = db.values.filter(x => x[0] !== mt.id); return { deleted: mt.id }; }
      break;
    }
  }
  throw new Err(404, `No ${m} ${path}`);
}

window.LifeBoardDemo = {
  // Answers like the server would, after a short pause so the page's loading states still show.
  call(method, path, body, source){
    return new Promise((resolve, reject) => setTimeout(() => {
      try { const r = handle(method, path, body || {}, source || 'web'); save(); resolve(JSON.parse(JSON.stringify(r))); }
      catch (e) { reject(e); }
    }, 60));
  },
  reset(){ seed = 20261205; db = fresh(); save(); }
};
})();
