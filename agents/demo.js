/* Macro Manv agents: in-browser demos. Each runs on a snapshot of public data in data/*.json. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f = (x, d = 1, sign = false) => (x == null || isNaN(x)) ? 'n/a' : ((sign && x > 0 ? '+' : '') + Number(x).toFixed(d)).replace('-', '−');
  const n0 = (x, sign = false) => (x == null || isNaN(x)) ? 'n/a' : ((sign && x > 0 ? '+' : '') + Math.round(x).toLocaleString('en-GB')).replace('-', '−');
  const cache = {};
  async function load(name) {
    if (cache[name]) return cache[name];
    const r = await fetch('data/' + name);
    if (!r.ok) throw new Error(name + ' ' + r.status);
    return (cache[name] = await r.json());
  }
  const charts = [];
  const ro = new ResizeObserver(() => charts.forEach(c => c()));

  // a small SVG line or bar chart drawn at real pixel size
  function chart(el, labels, values, opt = {}) {
    const draw = () => {
      const W = el.clientWidth, H = opt.h || 220;
      if (!W) return;
      const L = 46, R = 16, T = 16, B = 30, n = values.length;
      const vs = values.filter(v => v != null);
      let lo = Math.min(...vs, opt.zero ? 0 : Infinity), hi = Math.max(...vs, opt.zero ? 0 : -Infinity);
      const pad = (hi - lo) * 0.12 || 1; lo -= opt.zero && lo === 0 ? 0 : pad; hi += pad;
      const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1));
      const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
      const step = (hi - lo) / 4;
      let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label || 'chart')}">`;
      for (let k = 0; k <= 4; k++) {
        const v = lo + k * step;
        s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="cg"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="cx">${f(v, opt.dp ?? 1)}</text>`;
      }
      const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L - R) / 70))));
      labels.forEach((lab, i) => { if (i % every === 0 || i === n - 1) s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="cx">${esc(lab)}</text>`; });
      if (opt.bars) {
        const bw = Math.max(2, (W - L - R) / n * 0.6);
        values.forEach((v, i) => { if (v == null) return; const y0 = y(0), yv = y(v); s += `<rect x="${x(i) - bw / 2}" y="${Math.min(y0, yv)}" width="${bw}" height="${Math.max(1, Math.abs(y0 - yv))}" class="${i === n - 1 ? 'cbl' : 'cb'}"/>`; });
      } else {
        const pts = values.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean).join(' ');
        s += `<polyline points="${pts}" class="cl"/>`;
        values.forEach((v, i) => { if (v != null) s += `<circle cx="${x(i)}" cy="${y(v)}" r="${i === n - 1 ? 5 : 3}" class="${i === n - 1 ? 'cdl' : 'cd'}"/>`; });
      }
      const lv = values[n - 1];
      if (lv != null) s += `<text x="${Math.min(x(n - 1), W - R)}" y="${y(lv) - 10}" text-anchor="end" class="cv">${f(lv, opt.dp ?? 1)}${esc(opt.unit || '')}</text>`;
      el.innerHTML = s + '</svg>';
    };
    charts.push(draw); ro.observe(el); draw();
  }

  // ── Macro M-Singh: today's screen ────────────────────────────────────────────────
  async function singh(el) {
    const d = await load('demo.json');
    let mkt = 'All', typ = 'All', sort = 'sharpe', pick = null;
    const driver = r => { const c = r.Sharpe >= 0.25, v = (r.Side === 'Rcv' ? r.Z : -r.Z) >= 1.5; return c && v ? 'Carry and valuation' : c ? 'Carry' : v ? 'Valuation' : 'Weak'; };
    el.innerHTML = `<div class="dctl" id="sm">${['All', 'US', 'UK', 'EU', 'XMKT'].map(m => `<button type="button" class="chip" data-m="${m}" aria-pressed="${m === 'All'}">${m === 'XMKT' ? 'Cross-market' : m}</button>`).join('')}
      <label>Type <select id="st"><option>All</option><option value="Outright">Outrights</option><option value="Curve">Curves</option><option value="Fly">Flies</option><option value="XMkt">Cross-market</option></select></label>
      <label>Rank by <select id="ss"><option value="sharpe">Carry/risk</option><option value="z">Size of z-score</option><option value="eret">Expected return</option></select></label></div>
      <div class="dsplit"><div class="scroll"><table class="dt"><thead><tr><th>Trade</th><th class="n">Level</th><th class="n">E[Ret] bp/yr</th><th class="n">Risk bp/yr</th><th class="n">Carry/risk</th><th class="n">z (1y)</th><th>Driver</th></tr></thead><tbody id="sr"></tbody></table></div><aside class="dcard" id="sd"></aside></div>
      <p class="dnote">Macro M-Singh's screen at the ${esc(d.asof.US)} close: ${d.scan.length} outrights, curves, flies and cross-market spreads across the US, UK and euro curves, each with carry, roll, convexity and costs on the better side. Click a row for the breakdown. Model estimates, not advice.</p>`;
    const detail = r => {
      const sg = r.Side === 'Rcv' ? 1 : -1;
      $('#sd', el).innerHTML = `<h4>${esc(r.Side === 'Rcv' ? 'Receive' : 'Pay')} ${esc(r.Structure)}</h4>
        <p>${esc(r.Side === 'Rcv' ? 'Receiving' : 'Paying')} it earns <b>${f(r.ERet)}bp a year</b> after convexity and costs on ${f(r.Risk)}bp of annual risk, a carry-to-risk of ${f(r.Sharpe, 2)}.</p>
        <div class="kv"><span>Carry</span><b>${f(r.Carry * sg, 1, true)}</b><span>Roll</span><b>${f(r.Roll * sg, 1, true)}</b><span>Convexity</span><b>${f(r.Conv * sg, 1, true)}</b><span>Costs</span><b>${f(-r.TCost, 1)}</b>
        <span>Level</span><b>${f(r.Level, r.Unit === '%' ? 3 : 1)}${esc(r.Unit)}</b><span>1y mean</span><b>${f(r.Mean1Y, r.Unit === '%' ? 3 : 1)}${esc(r.Unit)}</b><span>z (1y)</span><b>${f(r.Z, 2, true)}</b><span>Half-life</span><b>${f(r.HL, 0)}d</b><span>1w</span><b>${f(r.D1W, 1, true)}</b><span>1m</span><b>${f(r.D1M, 1, true)}</b></div>
        <p class="dsmall">Driver: <b>${esc(driver(r))}</b>. Macro M-Singh only writes up ideas whose driver isn't Weak, and its reviewer drops a carry story with no carry.</p>`;
    };
    const render = () => {
      let rows = d.scan.filter(r => (mkt === 'All' || r.Market === mkt) && (typ === 'All' || r.Type === typ) && r.Risk > 0);
      const key = { sharpe: r => r.Sharpe, z: r => Math.abs(r.Z), eret: r => r.ERet }[sort];
      rows.sort((a, b) => key(b) - key(a)); rows = rows.slice(0, 15);
      $('#sr', el).innerHTML = rows.map((r, i) => `<tr data-i="${d.scan.indexOf(r)}" tabindex="0" class="${pick === r ? 'on' : ''}"><td>${esc(r.Side === 'Rcv' ? 'Rcv' : 'Pay')} ${esc(r.Structure)}</td><td class="n">${f(r.Level, r.Unit === '%' ? 3 : 1)}${esc(r.Unit)}</td><td class="n">${f(r.ERet, 1, true)}</td><td class="n">${f(r.Risk)}</td><td class="n">${f(r.Sharpe, 2, true)}</td><td class="n">${f(r.Z, 2, true)}</td><td>${esc(driver(r))}</td></tr>`).join('') || '<tr><td colspan="7">Nothing on this screen.</td></tr>';
      if (!pick || !rows.includes(pick)) pick = rows[0];
      if (pick) detail(pick);
    };
    $('#sm', el).addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; mkt = b.dataset.m; el.querySelectorAll('#sm .chip').forEach(c => c.setAttribute('aria-pressed', c === b)); pick = null; render(); });
    $('#st', el).addEventListener('change', e => { typ = e.target.value; pick = null; render(); });
    $('#ss', el).addEventListener('change', e => { sort = e.target.value; pick = null; render(); });
    $('#sr', el).addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; pick = d.scan[+tr.dataset.i]; render(); });
    $('#sr', el).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.click(); });
    render();
  }

  // ── Macro M-Librarian: search the library ────────────────────────────────────────
  const STOP = new Set('a an the of to in on for and or but with by from at as is are was were be been this that these those it its into over under about than then there their they them we our you your he she his her what which who how why when where does do did has have had not no can could would should may might will also more most very much said says'.split(' '));
  const tok = s => (s.toLowerCase().match(/[a-z0-9][a-z0-9'-]+/g) || []).filter(w => w.length > 2 && !STOP.has(w));
  async function librarian(el) {
    const L = await load('passages.json');
    const docs = Object.fromEntries(L.docs.map(x => [x.id, x]));
    const idx = L.passages.map(p => { const t = tok(p.text), tf = {}; t.forEach(w => tf[w] = (tf[w] || 0) + 1); return { p, tf, n: t.length }; });
    const df = {}; idx.forEach(x => Object.keys(x.tf).forEach(w => df[w] = (df[w] || 0) + 1));
    const N = idx.length, avg = idx.reduce((a, x) => a + x.n, 0) / N;
    const search = q => {
      const qs = [...new Set(tok(q))];
      return idx.map(x => { let s = 0; qs.forEach(w => { const tf = x.tf[w]; if (!tf) return; const idf = Math.log(1 + (N - df[w] + 0.5) / (df[w] + 0.5)); s += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * x.n / avg)); }); return { x, s }; })
        .filter(r => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 6).map(r => ({ ...r.x.p, s: r.s, qs }));
    };
    const ex = ['December rate hike', 'inflation is too high', 'balance sheet', 'labor market', 'energy prices', 'AI and productivity'];
    el.innerHTML = `<form class="dctl" id="lf"><input id="lq" type="search" placeholder="Ask about Fed policy, inflation, jobs…" value="December rate hike" aria-label="Question"><button class="btn solid" type="submit">Search the library</button></form>
      <div class="dctl">${ex.map(q => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div><div id="lr"></div>
      <p class="dnote">This demo runs Macro M-Librarian's search step in your browser over ${L.passages.length} passages from ${L.docs.length} Federal Reserve statements, speeches and releases. The live agent then has the model answer from these passages only, with a citation on every sentence, and drops any sentence whose quote or number it can't find in the cited passage.</p>`;
    const run = () => {
      const q = $('#lq', el).value.trim(); const hits = search(q);
      const hi = (t, qs) => { let h = esc(t); qs.forEach(w => { h = h.replace(new RegExp('\\b(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[a-z]*)', 'gi'), '<mark>$1</mark>'); }); return h; };
      $('#lr', el).innerHTML = hits.length ? hits.map((h, i) => { const d = docs[h.doc_id] || {}; return `<article class="dcard hit"><div class="hm">[${i + 1}] ${esc(d.title)} · ${esc(d.kind)} · ${esc(d.published || '')}${d.url ? ` · <a href="${esc(d.url)}" target="_blank" rel="noopener">source</a>` : ''}</div><p>${hi(h.text.slice(0, 700), h.qs)}${h.text.length > 700 ? '…' : ''}</p></article>`; }).join('') : '<p>Nothing in the library matches. Try other words.</p>';
    };
    $('#lf', el).addEventListener('submit', e => { e.preventDefault(); run(); });
    el.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { $('#lq', el).value = b.dataset.q; run(); }));
    run();
  }

  // ── Macro M-Watcher: compare two FOMC statements ─────────────────────────────────
  const sents = t => { const out = []; t.replace(/\s+/g, ' ').split(/(?<=[.;])\s+(?=[A-Z])/).forEach(p => { if (out.length && /(?:\b[A-Z]|\bMr|\bMrs|\bMs|\bDr|\bSt|\bU\.S|\bNo|\bvs)\.$/.test(out[out.length - 1])) out[out.length - 1] += ' ' + p; else out.push(p); }); return out.map(s => s.trim()).filter(s => s.length > 20); };
  function lcs(a, b, eq) {
    const m = a.length, n = b.length, T = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) T[i][j] = eq(a[i], b[j]) ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    const ops = []; let i = 0, j = 0;
    while (i < m && j < n) { if (eq(a[i], b[j])) { ops.push(['=', a[i], b[j]]); i++; j++; } else if (T[i + 1][j] >= T[i][j + 1]) ops.push(['-', a[i++]]); else ops.push(['+', b[j++]]); }
    while (i < m) ops.push(['-', a[i++]]); while (j < n) ops.push(['+', b[j++]]);
    return ops;
  }
  const words = s => s.split(/\s+/);
  const sim = (a, b) => { const A = new Set(words(a.toLowerCase())), B = new Set(words(b.toLowerCase())); let k = 0; A.forEach(w => B.has(w) && k++); return k / Math.max(A.size, B.size); };
  const wdiff = (a, b) => lcs(words(a), words(b), (x, y) => x === y).map(([o, x, y]) => o === '=' ? esc(x) : o === '-' ? `<del>${esc(x)}</del>` : `<ins>${esc(x)}</ins>`).join(' ');
  async function watcher(el) {
    const d = await load('demo.json'), C = await load('changes.json');
    const st = [...d.statements].sort((a, b) => a.date.localeCompare(b.date));
    const opt = sel => st.map((s, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>FOMC statement, ${esc(s.date)}</option>`).join('');
    el.innerHTML = `<div class="dctl"><label>From <select id="wa">${opt(st.length - 2)}</select></label><label>To <select id="wb">${opt(st.length - 1)}</select></label></div><div id="wo"></div>
      <p class="dnote">Macro M-Watcher files every new Fed, Bank of England and ECB statement and compares it sentence by sentence with the last one. This demo runs that comparison in your browser on the Fed's own statements, with the close-to-close move in the US curve on the day. The live agent also writes the reaction.</p>`;
    const run = () => {
      const A = st[+$('#wa', el).value], B = st[+$('#wb', el).value];
      const ops = lcs(sents(A.text), sents(B.text), (x, y) => x === y);
      const kept = ops.filter(o => o[0] === '=').length, nb = ops.filter(o => o[0] !== '-').length;
      const changed = [], added = [], removed = []; let rem = [], add = [];
      const flush = () => { const used = new Set(); rem.forEach(r => { let bi = -1, bs = 0.45; add.forEach((a, j) => { if (!used.has(j)) { const s = sim(r, a); if (s > bs) { bs = s; bi = j; } } }); if (bi < 0) removed.push(r); else { used.add(bi); changed.push([r, add[bi]]); } }); add.forEach((a, j) => used.has(j) || added.push(a)); rem = []; add = []; };
      ops.forEach(o => { if (o[0] === '=') flush(); else (o[0] === '-' ? rem : add).push(o[1]); }); flush();
      const i = C.dates.indexOf(B.date);
      const mv = ['US_2Y', 'US_5Y', 'US_10Y', 'US_30Y'].map(c => `<span>${c.replace('_', ' ')}</span><b>${i >= 0 ? f(C.cols[c][i], 1, true) + 'bp' : 'n/a'}</b>`).join('');
      $('#wo', el).innerHTML = `<p class="dbig">${Math.round(100 * kept / Math.max(nb, 1))}% of the ${esc(B.date)} statement's sentences carry over word for word.</p>
        <div class="dsplit"><div>${changed.length ? `<h4>Reworded</h4>${changed.map(([a, b]) => `<p class="dcard wd">${wdiff(a, b)}</p>`).join('')}` : ''}
        ${added.length ? `<h4>New</h4>${added.map(s => `<p class="dcard add">${esc(s)}</p>`).join('')}` : ''}
        ${removed.length ? `<h4>Dropped</h4>${removed.map(s => `<p class="dcard rem">${esc(s)}</p>`).join('')}` : ''}${!changed.length && !added.length && !removed.length ? '<p>No changes.</p>' : ''}</div>
        <aside class="dcard"><h4>The curve on ${esc(B.date)}</h4><div class="kv">${mv}</div><p class="dsmall">Close-to-close change in Treasury par yields on the decision day. <a href="${esc(B.url)}" target="_blank" rel="noopener">Read the statement</a>.</p></aside></div>`;
    };
    el.querySelectorAll('select').forEach(s => s.addEventListener('change', run)); run();
  }

  // ── Macro M-Shield: risk on a book ───────────────────────────────────────────────
  const BUCKETS = [['Front (up to 3Y)', 0, 3.5], ['Belly (5–7Y)', 3.5, 8.5], ['10Y', 8.5, 15], ['Long (20–30Y)', 15, 99]];
  const SCEN = [['Parallel +25bp', [25, 25, 25]], ['Parallel −25bp', [-25, -25, -25]], ['Bear steepener', [0, 15, 25]], ['Bull steepener', [-25, -10, 0]], ['Bear flattener', [25, 10, 0]], ['Bull flattener', [0, -15, -25]]];
  const interp = (t, s) => t <= 2 ? s[0] : t >= 30 ? s[2] : t <= 10 ? s[0] + (s[1] - s[0]) * (t - 2) / 8 : s[1] + (s[2] - s[1]) * (t - 10) / 20;
  async function shield(el) {
    const d = await load('demo.json'), C = await load('changes.json');
    const fx = { GBP: 1, USD: 1 / d.policy.GBPUSD, EUR: d.policy.EURUSD / d.policy.GBPUSD }, CCY = { US: 'USD', UK: 'GBP', EU: 'EUR' };
    const start = [['UK', 5, 40000], ['UK', 30, -15000], ['US', 2, 30000], ['US', 10, -30000], ['EU', 10, 20000]];
    let book = start.map(x => [...x]);
    const T = [2, 3, 5, 7, 10, 20, 30];
    el.innerHTML = `<div class="dsplit"><div><h4>Your book</h4><div class="scroll"><table class="dt" id="bk"><thead><tr><th>Market</th><th>Tenor</th><th class="n">DV01 per bp</th><th></th></tr></thead><tbody></tbody></table></div>
      <div class="dctl"><button type="button" class="btn" id="badd">Add a position</button><button type="button" class="btn" id="brst">Back to the sample</button></div>
      <p class="dsmall">DV01 in each market's currency per basis point. Positive gains when yields fall (a receiver or long bond).</p></div><aside class="dcard" id="bo"></aside></div><div id="bs"></div>
      <p class="dnote">Macro M-Shield's maths running in your browser on the ${esc(d.asof.US)} closes and the last ${C.dates.length} days of US, UK and euro curve moves (Treasury par, Bank of England fitted gilt, ECB AAA). Converted to sterling at the latest close. The sample book is made up.</p>`;
    const rowsHtml = () => book.map((p, i) => `<tr><td><select data-i="${i}" data-k="0">${['US', 'UK', 'EU'].map(m => `<option ${m === p[0] ? 'selected' : ''}>${m}</option>`).join('')}</select></td><td><select data-i="${i}" data-k="1">${T.map(t => `<option value="${t}" ${t === p[1] ? 'selected' : ''}>${t}Y</option>`).join('')}</select></td><td class="n"><input type="number" step="1000" value="${p[2]}" data-i="${i}" data-k="2" aria-label="DV01"></td><td><button type="button" class="x" data-del="${i}" aria-label="Remove">×</button></td></tr>`).join('');
    const calc = () => {
      const pos = book.filter(p => p[2]).map(([m, t, dv]) => ({ m, t, dv, g: dv * fx[CCY[m]], col: `${m}_${t}Y` }));
      const net = pos.reduce((a, p) => a + p.g, 0);
      const buckets = [];
      ['US', 'UK', 'EU'].forEach(m => BUCKETS.forEach(([n, lo, hi]) => { const v = pos.filter(p => p.m === m && p.t > lo && p.t <= hi).reduce((a, p) => a + p.dv, 0); if (v) buckets.push([m, n, v]); }));
      const sc = SCEN.map(([n, s]) => [n, -pos.reduce((a, p) => a + p.g * interp(p.t, s), 0)]);
      ['US', 'UK', 'EU'].forEach(m => { const g = pos.filter(p => p.m === m).reduce((a, p) => a + p.g, 0); if (g) sc.push([`${m} alone +25bp`, -g * 25]); });
      const days = C.dates.length, pnl = new Array(days).fill(0);
      pos.forEach(p => { const c = C.cols[p.col]; for (let k = 0; k < days; k++) pnl[k] -= p.g * c[k]; });
      const sorted = [...pnl].sort((a, b) => a - b), q = x => -sorted[Math.floor(x * days)];
      let w = Infinity, wi = 0, run = 0; for (let k = 0; k < days; k++) { run += pnl[k]; if (k >= 20) run -= pnl[k - 20]; if (k >= 19 && run < w) { w = run; wi = k; } }
      const wd = pnl.indexOf(Math.min(...pnl));
      const g = x => (x < 0 ? '−' : '') + '£' + f(Math.abs(x) >= 1e6 ? Math.abs(x) / 1e6 : Math.abs(x) / 1e3, 1) + (Math.abs(x) >= 1e6 ? 'm' : 'k');
      $('#bo', el).innerHTML = `<h4>Net DV01</h4><p class="dbig">${(net >= 0 ? '+' : '−')}£${n0(Math.abs(net))} per bp</p><p class="dsmall">${net >= 0 ? 'The book makes money when yields fall.' : 'The book makes money when yields rise.'}</p>
        <div class="kv"><span>1-day VaR, 99%</span><b>${g(q(0.01))}</b><span>1-day VaR, 95%</span><b>${g(q(0.05))}</b><span>Worst day (${esc(C.dates[wd])})</span><b>${g(pnl[wd])}</b><span>Worst 20 days (to ${esc(C.dates[wi])})</span><b>${g(w)}</b></div>`;
      const mx = Math.max(...sc.map(s => Math.abs(s[1])), 1);
      $('#bs', el).innerHTML = `<div class="dsplit"><div><h4>Scenarios</h4>${sc.map(([n, v]) => `<div class="bar"><span>${esc(n)}</span><i class="${v < 0 ? 'neg' : 'pos'}" style="--w:${(Math.abs(v) / mx * 100).toFixed(1)}%"></i><b>${v < 0 ? '' : '+'}${g(v)}</b></div>`).join('')}</div>
        <div><h4>Where the risk sits</h4><div class="scroll"><table class="dt"><thead><tr><th>Market</th><th>Bucket</th><th class="n">DV01</th></tr></thead><tbody>${buckets.map(([m, n, v]) => `<tr><td>${m}</td><td>${esc(n)}</td><td class="n">${n0(v, true)} ${CCY[m]}</td></tr>`).join('')}</tbody></table></div></div></div>`;
    };
    const paint = () => { $('#bk tbody', el).innerHTML = rowsHtml(); calc(); };
    el.addEventListener('input', e => { const t = e.target; if (t.dataset.i == null) return; const v = t.dataset.k === '0' ? t.value : +t.value; book[+t.dataset.i][+t.dataset.k] = v; calc(); });
    el.addEventListener('change', e => { if (e.target.tagName === 'SELECT' && e.target.dataset.i != null) calc(); });
    el.addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) { book.splice(+b.dataset.del, 1); paint(); } });
    $('#badd', el).addEventListener('click', () => { book.push(['US', 5, 10000]); paint(); });
    $('#brst', el).addEventListener('click', () => { book = start.map(x => [...x]); paint(); });
    paint();
  }

  // ── Macro M-Auctioneer: Treasury auctions ────────────────────────────────────────
  async function auctioneer(el) {
    const d = await load('demo.json');
    let ten = 10;
    el.innerHTML = `<div class="dctl" id="at">${[2, 3, 5, 7, 10, 20, 30].map(t => `<button type="button" class="chip" data-t="${t}" aria-pressed="${t === ten}">${t}Y</button>`).join('')}</div>
      <div class="fig" id="ac"></div><div class="dsplit"><div class="scroll"><table class="dt"><thead><tr><th>Date</th><th class="n">High yield</th><th class="n">Cover</th><th class="n">Indirect</th><th class="n">Direct</th><th class="n">Dealer</th></tr></thead><tbody id="ar"></tbody></table></div><aside class="dcard" id="ad"></aside></div>
      <p class="dnote">Every US Treasury coupon auction since June 2024, from TreasuryDirect. Pick a tenor, then an auction, to see it against the six before it. The live agent reads each new result the evening it comes out.</p>`;
    let pick = null;
    const render = () => {
      const all = d.auctions.filter(a => a.tenor === ten).sort((a, b) => a.date.localeCompare(b.date));
      if (!pick || pick.tenor !== ten) pick = all[all.length - 1];
      charts.length = 0;
      chart($('#ac', el), all.map(a => a.date.slice(2, 7)), all.map(a => a.high_yield), { dp: 2, unit: '%', label: `${ten}Y auction high yields` });
      $('#ar', el).innerHTML = [...all].reverse().slice(0, 10).map(a => `<tr data-d="${a.date}" tabindex="0" class="${a === pick ? 'on' : ''}"><td>${esc(a.date)}${a.reopening ? ' (re)' : ''}</td><td class="n">${f(a.high_yield, 3)}%</td><td class="n">${f(a.bid_to_cover, 2)}</td><td class="n">${f(a.indirect_pct, 1)}%</td><td class="n">${f(a.direct_pct, 1)}%</td><td class="n">${f(a.dealer_pct, 1)}%</td></tr>`).join('');
      const i = all.indexOf(pick), prev = all.slice(Math.max(0, i - 6), i), last = all[i - 1];
      const avg = k => prev.length ? prev.reduce((s, a) => s + a[k], 0) / prev.length : null;
      const cov = avg('bid_to_cover'), dl = avg('dealer_pct');
      const verdict = cov == null ? 'Not enough history' : (pick.bid_to_cover >= cov + 0.05 && pick.dealer_pct <= dl - 1) ? 'Strong' : (pick.bid_to_cover <= cov - 0.05 && pick.dealer_pct >= dl + 1) ? 'Soft' : 'In line';
      $('#ad', el).innerHTML = `<h4>${ten}Y, ${esc(pick.date)}</h4><p class="dbig">${verdict}</p><div class="kv">
        <span>High yield</span><b>${f(pick.high_yield, 3)}%</b><span>vs last auction</span><b>${last ? f((pick.high_yield - last.high_yield) * 100, 1, true) + 'bp' : 'n/a'}</b>
        <span>Cover</span><b>${f(pick.bid_to_cover, 2)} (${f(cov, 2)})</b><span>Indirect</span><b>${f(pick.indirect_pct, 1)}% (${f(avg('indirect_pct'), 1)})</b>
        <span>Direct</span><b>${f(pick.direct_pct, 1)}% (${f(avg('direct_pct'), 1)})</b><span>Dealer</span><b>${f(pick.dealer_pct, 1)}% (${f(dl, 1)})</b><span>Size</span><b>$${f(pick.size_bn, 0)}bn</b></div>
        <p class="dsmall">Brackets: average of the previous ${prev.length}. Rule of thumb for this demo: cover up and dealers down reads strong, the reverse soft.</p>`;
    };
    $('#at', el).addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; ten = +b.dataset.t; el.querySelectorAll('#at .chip').forEach(c => c.setAttribute('aria-pressed', c === b)); pick = null; render(); });
    $('#ar', el).addEventListener('click', e => { const tr = e.target.closest('tr[data-d]'); if (!tr) return; pick = d.auctions.find(a => a.tenor === ten && a.date === tr.dataset.d); render(); });
    render();
  }

  // ── Macro M-Pulse: data days ─────────────────────────────────────────────────────
  async function pulse(el) {
    const d = await load('demo.json'), S = d.series;
    const rel = { 'US CPI': ['CPIAUCSL', 'CPILFESL'], 'US jobs': ['PAYEMS', 'UNRATE', 'CES0500000003'], 'UK CPI': ['D7G7', 'DKO8', 'D7NN'], 'UK labour market': ['MGSX', 'KAI9', 'KAC3'] };
    let cur = 'US CPI';
    el.innerHTML = `<div class="dctl" id="pr">${Object.keys(rel).map(r => `<button type="button" class="chip" data-r="${esc(r)}" aria-pressed="${r === cur}">${esc(r)}</button>`).join('')}</div><h4 id="ph"></h4><div class="fig" id="pc"></div><div class="scroll"><table class="dt" id="pt"></table></div>
      <p class="dnote">The prints Macro M-Pulse watches, from FRED (BLS data) and the ONS. The live agent spots a new print the day it lands and writes the read, with how the front end and breakevens moved once that day's close is in.</p>`;
    const derive = id => { const s = S[id]; if (!s) return null; const v = s.values;
      if (s.kind === 'index') return { s, main: v.map((x, i) => i >= 12 ? (x / v[i - 12] - 1) * 100 : null), mm: v.map((x, i) => i ? (x / v[i - 1] - 1) * 100 : null), unit: '% y/y' };
      if (s.kind === 'level_k') return { s, main: v.map((x, i) => i ? x - v[i - 1] : null), unit: 'k' };
      return { s, main: v, unit: '%' }; };
    const render = () => {
      const ids = rel[cur].filter(i => S[i]), D = ids.map(derive), m = D[0];
      const n = m.s.dates.length, from = Math.max(13, n - 24);
      $('#ph', el).textContent = `${m.s.label}: ${m.unit === 'k' ? 'monthly change' : m.unit === '% y/y' ? 'year-on-year' : 'rate'}`;
      charts.length = 0;
      chart($('#pc', el), m.s.dates.slice(from), m.main.slice(from), { dp: m.unit === 'k' ? 0 : 1, unit: m.unit === 'k' ? 'k' : '%', bars: m.unit === 'k', zero: m.unit === 'k', label: m.s.label });
      const last = Math.min(...D.map(x => x.s.dates.length));
      const rows = []; for (let k = 1; k <= 6; k++) rows.push(k);
      $('#pt', el).innerHTML = `<thead><tr><th>Series</th>${rows.map(k => `<th class="n">${esc(m.s.dates[m.s.dates.length - k])}</th>`).join('')}</tr></thead><tbody>` +
        D.map(x => `<tr><td>${esc(x.s.label)}${x.mm ? ' (m/m %)' : x.unit === 'k' ? ' (change, k)' : ' (%)'}</td>${rows.map(k => { const j = x.s.values.length - k; const v = x.mm ? x.mm[j] : x.main[j]; return `<td class="n">${f(v, x.mm ? 2 : x.unit === 'k' ? 0 : 1, x.mm || x.unit === 'k')}</td>`; }).join('')}</tr>`).join('') + '</tbody>';
    };
    $('#pr', el).addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; cur = b.dataset.r; el.querySelectorAll('#pr .chip').forEach(c => c.setAttribute('aria-pressed', c === b)); render(); });
    render();
  }

  // ── Macro M-Week Ahead ───────────────────────────────────────────────────────────
  async function weekahead(el) {
    const d = await load('demo.json');
    const bankOf = { US: 'Fed', UK: 'BoE', EU: 'ECB' };
    const asof = new Date(d.asof.US + 'T12:00:00');
    const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    el.innerHTML = `<div class="dctl"><label>Week starting <input type="date" id="ww" value="${iso(new Date(asof.getTime() - ((asof.getDay() + 6) % 7) * 864e5))}"></label>
      <label>Your position <select id="wm"><option>US</option><option>UK</option><option>EU</option></select></label><label><select id="wt">${[2, 3, 5, 7, 10, 20, 30].map(t => `<option value="${t}" ${t === 10 ? 'selected' : ''}>${t}Y</option>`).join('')}</select></label></div><div id="wo"></div>
      <p class="dnote">Central bank dates from the banks' published calendars, Treasury coupon auctions from TreasuryDirect, pricing from the ${esc(d.asof.US)} closes, open ideas from Macro M-Singh's book. Pick any week; the live agent writes the preview every Sunday.</p>`;
    const run = () => {
      const s = new Date($('#ww', el).value + 'T12:00:00'); if (isNaN(s)) return; const e = new Date(s.getTime() + 6 * 864e5), a = iso(s), b = iso(e);
      const ev = d.events.filter(x => x.date >= a && x.date <= b);
      const au = d.auctions.filter(x => x.date >= a && x.date <= b).map(x => ({ ...x, done: true })).concat(d.upcoming.filter(x => x.date >= a && x.date <= b && x.date > d.asof.US && !d.auctions.some(y => y.date === x.date && y.tenor === x.tenor)));
      const pr = [['Fed', 'US 2Y', d.curves.US['2Y'], 'effective fed funds', d.policy.US_EFFR], ['BoE', 'SONIA OIS 1Y', d.policy.UK_OIS_1Y, 'Bank Rate', d.policy.UK_BANK_RATE], ['ECB', 'euro AAA 2Y', d.curves.EU['2Y'], 'deposit rate', d.policy.EU_DFR]];
      const exp = (m, t) => ev.filter(x => x.bank === bankOf[m]).map(x => `${x.bank} ${x.date}`).concat(m === 'US' ? au.filter(x => String(x.tenor) === String(t)).map(x => `${x.tenor}Y auction ${x.date}`) : []);
      const ideas = d.ideas.filter(x => x.status === 'Open').map(x => { const m = x.market === 'EUR' ? 'EU' : x.market; const ts = (x.structure.match(/(\d+)Y/g) || []).map(y => parseInt(y)); const ex = [...new Set([].concat(...(ts.length ? ts : [10]).map(t => exp(m, t))))]; if (/EU/.test(x.structure) && m !== 'EU') ex.push(...exp('EU', 10)); return [x.headline || x.structure, [...new Set(ex)]]; });
      const mine = exp($('#wm', el).value, +$('#wt', el).value);
      $('#wo', el).innerHTML = `<div class="dsplit"><div><h4>${esc(a)} to ${esc(b)}</h4>
        <div class="scroll"><table class="dt"><thead><tr><th>Date</th><th>Event</th></tr></thead><tbody>${ev.map(x => `<tr><td>${esc(x.date)}</td><td>${esc(x.bank)}: ${esc(x.event)} (${esc(x.time)})</td></tr>`).join('')}${au.map(x => `<tr><td>${esc(x.date)}</td><td>US ${x.tenor}Y auction, $${f(x.size_bn, 0)}bn${x.done ? `: stopped at ${f(x.high_yield, 3)}%, cover ${f(x.bid_to_cover, 2)}` : ''}</td></tr>`).join('') || ''}${!ev.length && !au.length ? '<tr><td colspan="2">Nothing scheduled in the data for this week.</td></tr>' : ''}</tbody></table></div>
        <h4>Your position</h4><p>${mine.length ? 'Exposed to ' + esc(mine.join(', ')) + '.' : 'Nothing scheduled that week touches it.'}</p></div>
        <aside class="dcard"><h4>What the front ends price</h4><div class="kv">${pr.map(p => `<span>${p[1]} over ${p[3]}</span><b>${f((p[2] - p[4]) * 100, 1, true)}bp</b>`).join('')}</div>
        <h4>Open ideas</h4>${ideas.map(([h, e]) => `<p class="dsmall"><b>${esc(h)}</b>: ${e.length ? esc(e.join(', ')) : 'nothing scheduled'}</p>`).join('') || '<p class="dsmall">No open ideas.</p>'}</aside></div>`;
    };
    el.querySelectorAll('input,select').forEach(x => x.addEventListener('change', run)); run();
  }

  // ── Macro M-Post Mortem: split a trade ───────────────────────────────────────────
  async function postmortem(el) {
    const d = await load('demo.json');
    const idea = d.ideas[0] || { structure: 'US 2Y/5Y', side: 'Pay', entry: 5, carry_roll_at_open: 30, tcost: 2, headline: 'US 2s5s steepener' };
    const unit = /\//.test(idea.structure) || /vs/.test(idea.structure) ? 'bp' : '%';
    el.innerHTML = `<div class="dsplit"><form class="dform" id="pf" onsubmit="return false">
      <label>Side <select id="ps"><option value="Rcv" ${idea.side === 'Rcv' ? 'selected' : ''}>Receive (gains if the level falls)</option><option value="Pay" ${idea.side === 'Pay' ? 'selected' : ''}>Pay (gains if the level rises)</option></select></label>
      <label>Quoted in <select id="pu"><option value="bp" ${unit === 'bp' ? 'selected' : ''}>bp (curves, flies, spreads)</option><option value="%" ${unit === '%' ? 'selected' : ''}>% (outright yields)</option></select></label>
      <label>Entry <input id="pe" type="number" step="0.001" value="${idea.entry}"></label><label>Exit <input id="px" type="number" step="0.001" value="${idea.entry + (idea.side === 'Pay' ? 6 : -6) / (unit === '%' ? 100 : 1)}"></label>
      <label>Days held <input id="pd" type="number" step="1" value="30"></label><label>Carry and roll at entry (bp a year) <input id="pcr" type="number" step="0.1" value="${idea.carry_roll_at_open}"></label>
      <label>Round-trip costs (bp) <input id="pco" type="number" step="0.1" value="${idea.tcost}"></label></form><aside class="dcard" id="po"></aside></div>
      <p class="dnote">Macro M-Post Mortem splits every closed idea the way Macro M-Singh's ledger books it: total = direction + carry and roll − costs, in bp per unit of DV01. Pre-filled with the desk's open ${esc(idea.headline || idea.structure)} idea and a made-up exit. Edit anything.</p>`;
    const run = () => {
      const v = id => +$(id, el).value, sg = $('#ps', el).value === 'Rcv' ? 1 : -1, sc = $('#pu', el).value === '%' ? 100 : 1;
      const dir = sg * (v('#pe') - v('#px')) * sc, car = v('#pcr') * v('#pd') / 365, cost = v('#pco'), tot = dir + car - cost;
      const mx = Math.max(Math.abs(dir), Math.abs(car), Math.abs(cost), Math.abs(tot), 1);
      const bar = (n, x) => `<div class="bar"><span>${n}</span><i class="${x < 0 ? 'neg' : 'pos'}" style="--w:${(Math.abs(x) / mx * 100).toFixed(1)}%"></i><b>${f(x, 1, true)}bp</b></div>`;
      $('#po', el).innerHTML = `<h4>The split</h4>${bar('Direction', dir)}${bar('Carry and roll', car)}${bar('Costs', -cost)}${bar('Total', tot)}
        <p class="dsmall">${Math.abs(dir) >= Math.abs(car) ? 'Direction did most of the work: this was a call on the level.' : 'Carry did most of the work: the trade was paid to wait.'}</p>`;
    };
    el.addEventListener('input', run); el.addEventListener('change', run); run();
  }

  const DEMOS = { singh, librarian, watcher, shield, auctioneer, pulse, weekahead, postmortem };
  const dlg = document.getElementById('demo');
  let lastFocus = null;
  window.openDemo = async function (key, name, icon) {
    if (!DEMOS[key]) return;
    lastFocus = document.activeElement;
    charts.length = 0; ro.disconnect();
    $('#demo-name').textContent = name;
    $('#demo-icon').src = icon;
    const body = $('#demo-body');
    body.innerHTML = '<p class="dnote">Loading the data…</p>';
    dlg.classList.add('open'); document.body.style.overflow = 'hidden';
    $('#demo-close').focus();
    try { await DEMOS[key](body); } catch (e) { body.innerHTML = `<p>The demo data didn't load (${esc(e.message)}). Try again in a moment.</p>`; }
  };
  const close = () => { dlg.classList.remove('open'); document.body.style.overflow = ''; charts.length = 0; ro.disconnect(); if (lastFocus) lastFocus.focus(); };
  $('#demo-close').addEventListener('click', close);
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dlg.classList.contains('open')) close(); });
})();
