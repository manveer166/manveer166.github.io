// Shared pieces for the App Shelf's Mac demos. Nothing here touches the camera, the network or storage.
const Kit = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  // Fit the 1060 x 640 desktop into the frame, keeping its shape.
  const stage = $('#stage');
  let scale = 1;
  function fit() {
    scale = Math.min(innerWidth / 1060, innerHeight / 640);
    stage.style.transform = `translate(${(innerWidth - 1060 * scale) / 2}px,${(innerHeight - 640 * scale) / 2}px) scale(${scale})`;
  }
  addEventListener('resize', fit); fit();
  // Pointer position inside the stage, in desktop pixels.
  const at = (e) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };

  // Made-up pictures: skies, hills, water and a sun or moon, from a seed. No photos of anything real.
  const PAL = [
    ['#ffcf8a', '#f08a5d', '#6a3d7a', '#3a2c5c', '#241c3c'], ['#bfe6ff', '#7ec4f2', '#4f8f6a', '#2f6a4a', '#1d4532'],
    ['#0e1a3a', '#24336b', '#4b3f7a', '#1c2547', '#0d142b'], ['#ffe2b8', '#f6b36b', '#d98a4e', '#b7683a', '#8a4a2a'],
    ['#d8f0ea', '#9fd6c8', '#5aa6a0', '#2f7a7f', '#1d5560'], ['#ffd6e0', '#f3a6c0', '#b07ab8', '#6c5a9e', '#3d3a6e'],
    ['#1b2a2f', '#2f5d50', '#7ad3a8', '#173a33', '#0d221f'], ['#fff1c9', '#ffd27a', '#9ac16b', '#5d8f4e', '#35643a']];
  function rnd(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
  function art(seed, w = 400, h = 260) {
    const p = PAL[seed % PAL.length], r = rnd(seed + 7), night = p[0] < '#3';
    const hill = (y, amp, col) => { let d = `M0 ${h} L0 ${y}`; for (let x = 0; x <= w; x += w / 8) d += ` Q${x + w / 16} ${y - amp * r()} ${x + w / 8} ${y + amp * (r() - .5)}`; return `<path d="${d} L${w} ${h}Z" fill="${col}"/>`; };
    const sx = 60 + r() * (w - 120), sy = 40 + r() * 60;
    let stars = '';
    if (night) for (let i = 0; i < 40; i++) stars += `<circle cx="${r() * w}" cy="${r() * h * .5}" r="${r() * 1.3 + .3}" fill="#fff" opacity="${.4 + r() * .6}"/>`;
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></linearGradient></defs>`
      + `<rect width="${w}" height="${h}" fill="url(#g${seed})"/>${stars}<circle cx="${sx}" cy="${sy}" r="${night ? 14 : 22}" fill="${night ? '#f4f1e6' : '#fff6dc'}" opacity=".92"/>`
      + hill(h * .55, 50, p[2]) + hill(h * .7, 40, p[3]) + hill(h * .86, 26, p[4]) + '</svg>';
  }

  // Touch ID: click (or press Return on) the fingerprint. Resolves true, or false for Cancel.
  const FP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5v1.5"/><path d="M3.5 12A8.5 8.5 0 0 1 7 5.1"/><path d="M6.5 18.5A8.4 8.4 0 0 1 3.6 15"/><path d="M12 6.5a5.5 5.5 0 0 1 5.5 5.5c0 2.2-.3 4.2-1 6"/><path d="M6.5 12a5.5 5.5 0 0 1 2.8-4.8"/><path d="M7 15.5c.6 1.6 1.6 3 2.9 4"/><path d="M12 9.5a2.5 2.5 0 0 1 2.5 2.5c0 3-.6 5.6-2 8"/><path d="M9.5 12c0 2.7.8 5 2.2 6.9"/></svg>';
  function touchId(app, why) {
    return new Promise((done) => {
      let bg = $('#touchbg');
      if (!bg) { bg = document.createElement('div'); bg.id = 'touchbg'; bg.className = 'sheet-bg'; stage.appendChild(bg); }
      bg.innerHTML = `<div class="touch" role="dialog" aria-label="Touch ID"><button class="fp" type="button" aria-label="Touch the sensor">${FP}</button><h3>${app}</h3><p>${why}<br>Click the fingerprint to touch the sensor.</p><div class="row"><button class="btn" type="button" data-x>Cancel</button></div></div>`;
      bg.classList.add('on');
      const fp = $('.fp', bg);
      setTimeout(() => fp.focus(), 50);
      fp.onclick = () => { fp.classList.add('ok'); setTimeout(() => { bg.classList.remove('on'); done(true); }, 420); };
      $('[data-x]', bg).onclick = () => { bg.classList.remove('on'); done(false); };
    });
  }

  let tt = 0;
  function toast(text) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; stage.appendChild(t); }
    t.textContent = text; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600);
  }

  // The "Try this" list: tick(n) marks step n done.
  function guide(el, steps, note) {
    el.innerHTML = '<h4>Try this</h4><ol>' + steps.map((s, i) => `<li data-step="${i}"><b>${i + 1}</b><span>${s}</span></li>`).join('') + '</ol>' + (note ? `<div class="note">${note}</div>` : '');
    return (n) => { const li = $(`[data-step="${n}"]`, el); if (li) li.classList.add('done'); };
  }

  function clock(el) {
    const tick = () => { const d = new Date(); el.textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
    tick(); setInterval(tick, 15000);
  }
  return { $, at, art, touchId, toast, guide, clock, FP, get scale() { return scale; } };
})();
