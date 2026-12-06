// Lastly demo: a made-up account, set up through Lastly's own server code the first time the demo opens.
(function () {
  'use strict';
  if (LastlyDemo.db.seeded) return;
  const DAY = 864e5;
  PropertiesService.getScriptProperties().setProperty('CONFIG', JSON.stringify({
    appUrl: 'https://script.google.com/macros/s/AKfycbx-hWLDnJhzmAhbBT8YlEzB5ik58GySgbYL6NokUuOJOsVOV5NNU9TOHXqxPNjkAKk/exec',
    linksUrl: 'https://script.google.com/macros/s/demo/exec', adminEmails: [], paywall: false,
  }));
  const call = (a, p) => { const r = GAS.api(a, p); if (!r || !r.ok) console.warn('demo seed', a, r && r.error); return r; };

  // Pictures, painted here so the demo needs nothing from anyone's photos.
  function paint(w, h, fn, type) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c.toDataURL(type || 'image/jpeg', .82).split(',')[1]; }
  const grad = (x, h, stops) => { const g = x.createLinearGradient(0, 0, 0, h); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
  const portrait = paint(720, 900, (x, w, h) => {
    x.fillStyle = grad(x, h, ['#d9a77f', '#9c6b56', '#3b2a2a']); x.fillRect(0, 0, w, h);
    const g = x.createRadialGradient(w * .7, h * .2, 10, w * .7, h * .2, w * .8); g.addColorStop(0, 'rgba(255,230,190,.7)'); g.addColorStop(1, 'rgba(255,230,190,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#2b1f22';
    x.beginPath(); x.ellipse(w * .5, h * .37, w * .135, h * .135, 0, 0, 7); x.fill();
    x.fillRect(w * .45, h * .45, w * .1, h * .12);
    x.beginPath(); x.moveTo(w * .08, h); x.bezierCurveTo(w * .1, h * .66, w * .3, h * .58, w * .5, h * .58); x.bezierCurveTo(w * .7, h * .58, w * .9, h * .66, w * .92, h); x.fill();
    const rim = x.createLinearGradient(w * .3, 0, w * .7, 0); rim.addColorStop(0, 'rgba(255,220,180,0)'); rim.addColorStop(1, 'rgba(255,220,180,.22)');
    x.fillStyle = rim; x.beginPath(); x.ellipse(w * .5, h * .37, w * .135, h * .135, 0, -1.2, 1.2); x.fill();
  });
  const scene = (sky, sea, sun) => paint(800, 600, (x, w, h) => {
    x.fillStyle = grad(x, h * .62, sky); x.fillRect(0, 0, w, h * .62);
    x.fillStyle = sun; x.beginPath(); x.arc(w * .68, h * .42, h * .09, 0, 7); x.fill();
    x.fillStyle = grad(x, h, sea); x.fillRect(0, h * .6, w, h * .4);
    x.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 9; i++) x.fillRect(w * (.1 + i * .09), h * (.66 + (i % 3) * .07), w * .06, 2);
  });
  const beach = scene(['#7fb7e0', '#f3c9a0'], ['#2f6e8f', '#e8d2a6'], '#fff1c9');
  const xmas = paint(800, 600, (x, w, h) => {
    x.fillStyle = grad(x, h, ['#2a1b1b', '#5a2f26']); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { x.fillStyle = ['#ffd27a', '#ff8a65', '#fff4dc'][i % 3]; x.globalAlpha = .6; x.beginPath(); x.arc((i * 97) % w, 40 + (i * 53) % (h * .5), 4 + (i % 4), 0, 7); x.fill(); }
    x.globalAlpha = 1; x.fillStyle = '#1f4d3a'; x.beginPath(); x.moveTo(w * .5, h * .25); x.lineTo(w * .72, h * .85); x.lineTo(w * .28, h * .85); x.fill();
  });
  const dog = scene(['#cfe3d4', '#9ab8a6'], ['#4f7a55', '#2f4f35'], '#fffbe8');

  call('setup', { name: 'Jamie Clarke', timeZone: 'Europe/London' });
  call('setPhoto', { data: portrait, type: 'image/jpeg' });
  const fam = call('saveGroup', { group: { name: 'Family' } });
  const famId = fam && fam.view && fam.view.groups[0] ? fam.view.groups[0].id : '';
  call('savePerson', { person: { name: 'Priya Shah', email: 'priya@example.com', roles: ['checker'], groups: [], ownFolder: false } });
  call('savePerson', { person: { name: 'Tom Clarke', email: 'tom@example.com', roles: ['executor'], groups: famId ? [famId] : [], ownFolder: true } });
  const mum = call('savePerson', { person: { name: 'Mum', email: 'mum@example.com', roles: ['checker'], groups: famId ? [famId] : [], ownFolder: true,
    letter: { mode: 'own', body: 'Mum,\n\nYou were the first person I wanted to tell about everything, so you’re the first person this goes to.\n\nThe photos in your box are the ones from the kitchen wall. Keep the one from Cornwall where we’re all squinting.\n\nLove you always,\nJamie' } } });
  const v = mum && mum.view;
  call('saveLetter', { letter: { body: 'Hi everyone,\n\nI set this up so that if anything happened to me, you would hear it from me, and nobody would have to go hunting for anything.\n\nI’ve left something for each of you in here: photos, files and a few words.\n\nThank you for the laughs and everything in between. I was lucky to have every one of you.\n\nLook after each other.\n\nJamie', subject: '', title: '', on: true } });
  if (v){
    const ids = v.people.map(p => p.id);
    call('saveWishes', { wishes: { body: 'Funeral:\nSmall, and outside if the weather’s kind.\n\nBurial or cremation:\nCremation.\n\nOrgan donation:\nYes, anything that helps.\n\nMusic or readings:\nSomething you can dance to on the way out.\n\nWho to tell first:\nMum, then Tom.\n', to: ids.slice(1) } });
    call('saveInstructions', { instructions: { body: 'Tom,\n\nThe flat paperwork is in the blue folder in the hall cupboard. Phone passcode is with Mum.\n\nCancel the gym and the streaming subscriptions; everything else can wait.\n' } });
    // something in the boxes
    const d = JSON.parse(DriveApp.getFileById(PropertiesService.getUserProperties().getProperty('DATA_ID')).getBlob().getDataAsString());
    const put = (folderId, name, b64, type) => { try { DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(Utilities.base64Decode(b64), type, name)); } catch (e) { console.warn(e); } };
    put(d.vault.everyoneId, 'Cornwall, all of us.jpg', beach, 'image/jpeg');
    put(d.vault.everyoneId, 'Christmas 2025.jpg', xmas, 'image/jpeg');
    if (d.groups[0]) put(d.groups[0].folderId, 'Biscuit at the park.jpg', dog, 'image/jpeg');
    const tom = d.people.find(q => q.name === 'Tom Clarke');
    if (tom && tom.folderId) DriveApp.getFolderById(tom.folderId).createFile('Accounts and logins.txt', 'Where everything is. The passwords are in the password manager; Mum has the master one.', 'text/plain');
  }
  // Checked in three days ago, so the clock shows something real.
  PropertiesService.getUserProperties().setProperty('LAST_CHECKIN', String(Date.now() - 3 * DAY - 4 * 3600e3));
  LastlyDemo.db.seeded = true;
  LastlyDemo.save();
})();
