/* M's apps: payments for the web and Mac apps, through Stripe and the licence server.
 *
 *   <script src="https://manveer166.github.io/licence/mapps-pro.js"></script>
 *   const state = await MPro.init({ app: 'dailyfloor', onChange: s => render(s) });
 *   if (!state.pro) MPro.open();          // the upgrade sheet
 *
 * Payments are switched on per app in https://manveer166.github.io/licence/config.json. While an
 * app's switch is off (the default, and whenever the switch can't be read), state.pro is true and
 * nothing is shown, so the app behaves exactly as before.
 */
(function () {
  'use strict';
  const CONFIG_URL = 'https://manveer166.github.io/licence/config.json';
  const DAY = 86400000;
  const store = {
    get(k) { try { return localStorage.getItem('mpro.' + k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem('mpro.' + k) : localStorage.setItem('mpro.' + k, v); } catch (e) { /* private mode */ } },
  };
  let cfg = null, appId = '', opts = {}, state = { on: false, pro: true, owned: false, daysLeft: 0, key: null, note: '' };

  async function loadConfig() {
    const cached = store.get('config'), at = Number(store.get('config.at') || 0);
    if (cached && Date.now() - at < 3600000) { try { return JSON.parse(cached); } catch (e) { /* refetch */ } }
    try {
      const r = await fetch(CONFIG_URL, { cache: 'no-store' });
      const j = await r.json();
      store.set('config', JSON.stringify(j)); store.set('config.at', String(Date.now()));
      return j;
    } catch (e) {
      try { return cached ? JSON.parse(cached) : null; } catch (e2) { return null; }
    }
  }

  const app = () => (cfg && cfg.catalogue && cfg.catalogue.apps && cfg.catalogue.apps[appId]) || null;
  const server = () => (cfg && cfg.server || '').replace(/\/+$/, '');
  const device = () => { let d = store.get('device'); if (!d) { d = 'web-' + Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('device', d); } return d; };

  function compute(quiet) {
    const a = app();
    const on = !!(cfg && cfg.apps && cfg.apps[appId] && cfg.apps[appId].paywall && server() && a);
    const first = Number(store.get(appId + '.first') || Date.now());
    const trial = a ? a.trialDays || 0 : 0;
    const left = trial ? Math.max(0, Math.ceil((first + trial * DAY - Date.now()) / DAY)) : 0;
    const owned = store.get(appId + '.ok') === '1';
    state = { on, pro: !on || left > 0 || owned, owned, daysLeft: left, key: store.get(appId + '.key'), note: store.get(appId + '.note') || '', product: a ? a.product : '', plans: a ? a.plans : [] };
    if (quiet) return state;
    if (opts.onChange) try { opts.onChange(state); } catch (e) { console.error(e); }
    if (opts.wall && on && !state.pro && document.body && !document.getElementById('mpro-sheet')) setTimeout(open, 0);
    if (state.pro) { const sh = document.getElementById('mpro-sheet'); if (sh && opts.wall && !sh.querySelector('[data-close]')) close(); }
    return state;
  }

  async function post(path, body) {
    const r = await fetch(server() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'The licence server said no.');
    return j;
  }

  async function redeem(key, quiet) {
    key = String(key || '').trim().toUpperCase();
    if (!key) throw new Error('Paste your licence key.');
    if (!server()) throw new Error('Licence keys aren’t available yet.');
    const j = await post('/verify', { app: appId, key, device: device() });
    store.set(appId + '.checked', String(Date.now()));
    if (j.ok) { store.set(appId + '.key', key); store.set(appId + '.ok', '1'); store.set(appId + '.note', j.note || ''); }
    else { store.set(appId + '.ok', null); store.set(appId + '.note', j.note || ''); if (!quiet) throw new Error(j.note || 'That key wasn’t accepted.'); }
    compute();
    return j;
  }

  function price(p) {
    const v = p.gbp < 1 ? Math.round(p.gbp * 100) + 'p' : '£' + p.gbp.toFixed(2);
    return p.kind === 'monthly' ? v + ' a month' : p.kind === 'yearly' ? v + ' a year' : p.kind === 'once' ? 'Pay once · ' + v : v;
  }

  async function buy(planId, extra) {
    const j = await post('/checkout', Object.assign({ app: appId, plan: planId, returnUrl: opts.returnUrl || location.href.split('#')[0] }, extra || {}));
    try { if (window.top !== window.self) { window.open(j.url, '_blank', 'noopener'); return; } } catch (e) { window.open(j.url, '_blank', 'noopener'); return; }
    location.href = j.url;
  }

  async function manage() {
    const j = await post('/portal', { key: state.key, returnUrl: location.href.split('#')[0] });
    window.open(j.url, '_blank', 'noopener');
  }

  // ───────── the upgrade sheet ─────────
  const CSS = `.mpro-back{position:fixed;inset:0;z-index:2147483000;background:rgba(10,10,12,.55);display:grid;place-items:center;padding:16px;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.mpro-card{width:min(420px,100%);max-height:92vh;overflow:auto;background:#fbf8f2;color:#1d1b16;border-radius:22px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
@media (prefers-color-scheme:dark){.mpro-card{background:#1b1a18;color:#f2efe8}.mpro-key{background:#2a2825;color:#f2efe8}}
.mpro-card h2{margin:0 0 6px;font-size:24px}.mpro-card p{margin:6px 0}.mpro-mute{opacity:.7;font-size:13.5px}
.mpro-btn{display:block;width:100%;margin-top:10px;padding:13px 16px;border-radius:999px;border:1.5px solid currentColor;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}
.mpro-btn.main{background:#1d1b16;color:#fbf8f2;border-color:#1d1b16}@media (prefers-color-scheme:dark){.mpro-btn.main{background:#f2efe8;color:#1b1a18;border-color:#f2efe8}}
.mpro-key{width:100%;box-sizing:border-box;margin-top:8px;padding:11px 12px;border-radius:12px;border:1px solid rgba(128,128,128,.4);font:15px ui-monospace,Menlo,monospace;background:#fff}
.mpro-close{background:none;border:0;color:inherit;font:inherit;font-weight:700;margin-top:14px;cursor:pointer;width:100%}.mpro-err{color:#c43c3c;font-size:14px}`;

  function open() {
    if (!document.getElementById('mpro-css')) { const s = document.createElement('style'); s.id = 'mpro-css'; s.textContent = CSS; document.head.appendChild(s); }
    close();
    const st = compute(true);
    const back = document.createElement('div');
    back.className = 'mpro-back'; back.id = 'mpro-sheet';
    const lines = [];
    lines.push(`<h2>${esc(st.product || 'Upgrade')}</h2>`);
    if (st.owned) lines.push('<p>It’s yours. Thank you for paying for it.</p>');
    else if (st.daysLeft > 0) lines.push(`<p>Free trial: ${st.daysLeft} ${st.daysLeft === 1 ? 'day' : 'days'} left. Nothing is charged until you choose.</p>`);
    else if (st.on) lines.push('<p>Your free trial has ended. Choose how to keep it:</p>');
    if (!st.owned) {
      (st.plans || []).filter(p => p.stripe && p.kind !== 'consumable').forEach((p, i) => lines.push(`<button class="mpro-btn${i ? '' : ' main'}" data-plan="${esc(p.id)}">${esc(price(p))}</button>`));
      lines.push('<p class="mpro-mute">Paid securely through Stripe. Monthly and yearly plans renew until you cancel; you get a licence key to use on your other devices.</p>');
    } else if (st.key) {
      lines.push(`<p class="mpro-mute">Licence key: <b>${esc(st.key)}</b></p><button class="mpro-btn" data-manage>Manage subscription or receipts</button>`);
    }
    lines.push(`<p class="mpro-mute" style="margin-top:16px">Have a licence key?</p><input class="mpro-key" placeholder="MAPP-XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" spellcheck="false"><button class="mpro-btn" data-redeem>Use this key</button><p class="mpro-err" hidden></p>`);
    const walled = opts.wall && st.on && !st.pro;
    if (!walled) lines.push('<button class="mpro-close" data-close>Close</button>');
    back.innerHTML = `<div class="mpro-card" role="dialog" aria-modal="true">${lines.join('')}</div>`;
    const err = m => { const e = back.querySelector('.mpro-err'); e.hidden = !m; e.textContent = m || ''; };
    back.addEventListener('click', async ev => {
      const t = ev.target;
      if ((t === back && !(opts.wall && state.on && !state.pro)) || t.closest('[data-close]')) return close();
      try {
        if (t.closest('[data-plan]')) { t.disabled = true; t.textContent = 'Opening Stripe…'; await buy(t.closest('[data-plan]').dataset.plan); }
        if (t.closest('[data-redeem]')) { await redeem(back.querySelector('.mpro-key').value); close(); }
        if (t.closest('[data-manage]')) await manage();
      } catch (e) { err(e.message); compute(); }
    });
    document.body.appendChild(back);
  }
  function close() { const s = document.getElementById('mpro-sheet'); if (s) s.remove(); }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ───────── one-off packs (Donut Wars) ─────────
  async function buyPack(planId, player) { return buy(planId, { player }); }
  async function claimPacks(player) {
    if (!server() || !player) return [];
    const r = await fetch(`${server()}/grants?app=${encodeURIComponent(appId)}&player=${encodeURIComponent(player)}`);
    const j = await r.json().catch(() => ({ grants: [] }));
    const grants = j.grants || [];
    if (grants.length) await post('/grants/claim', { player, ids: grants.map(g => g.id) });
    return grants;
  }

  async function init(o) {
    opts = o || {}; appId = opts.app;
    if (!store.get(appId + '.first')) store.set(appId + '.first', String(Date.now()));
    cfg = await loadConfig();
    const m = location.hash.match(/[#&]mpro=([A-Z0-9-]+)/i);
    if (m) {
      history.replaceState(null, '', location.href.replace(/([#&])mpro=[A-Z0-9-]+/i, '$1').replace(/[#&]$/, ''));
      try { await redeem(decodeURIComponent(m[1]), true); } catch (e) { /* shown in the sheet */ }
    } else if (store.get(appId + '.key') && server() && Date.now() - Number(store.get(appId + '.checked') || 0) > 3 * DAY) {
      try { await redeem(store.get(appId + '.key'), true); } catch (e) { /* offline: keep the last answer */ }
    }
    return compute();
  }

  window.MPro = { init, open, close, redeem, buy, buyPack, claimPacks, manage, state: () => state, price };
})();
