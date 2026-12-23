// PawRescue - frontend (plain JavaScript single-page app)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HYD = [25.396, 68.358], TYPES = ['Cat', 'Dog', 'Cow', 'Donkey', 'Bird', 'Other'];
const NEXT = { Accepted: 'Rescued', Rescued: 'Treated' };
const PUBLIC = ['', 'about', 'login', 'signup'];
let token = localStorage.getItem('token'), me = null, map = null;

// Free photos from Unsplash (Unsplash License). If a photo cannot load, it is simply hidden.
const IMG = { pup: 'photo-1728915612024-ec7dcf5d6b5d', dog: 'photo-1583786693544-e352f898888d', road: 'photo-1626309463438-0e37d15b006d', cat: 'photo-1692428489469-5b2d1e3d49a3' };
const ph = (k, w = 700, cls = '') => `<img class="${cls}" src="https://images.unsplash.com/${IMG[k]}?auto=format&fit=crop&w=${w}&q=70" alt="stray animal photo" loading="lazy" onerror="this.style.display='none'">`;

async function api(url, opt = {}) {
  const h = { 'x-token': token || '' };
  if (opt.body && !(opt.body instanceof FormData)) { h['Content-Type'] = 'application/json'; opt.body = JSON.stringify(opt.body); }
  const r = await fetch('/api' + url, { ...opt, headers: h });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong');
  return d;
}
// Shrinks big phone photos before upload (keeps uploads small and fast)
async function shrink(file, max = 1280) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.8));
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}
const go = h => { if (location.hash === '#/' + h) route(); else location.hash = '#/' + h; };
const opts = a => a.map(t => `<option>${t}</option>`).join('');
function mkMap(id, c = HYD, z = 12) {
  map = L.map(id).setView(c, z);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map);
}
function startSession(d) { token = d.token; me = d.user; localStorage.setItem('token', token); renderNav(); }

function renderNav() {
  let l = '';
  if (me) {
    const items = [['', 'Dashboard'], ['report', 'Report an Animal'], ['mine', 'My Cases'], ['cases', 'All Cases'], ['shelters', 'Shelters & Clinics'], ['firstaid', 'First Aid'], ['adopt', 'Adopt']];
    if (me.role === 'admin') items.push(['admin', 'Admin']);
    l = items.map(([h, t]) => `<a href="#/${h}">${t}</a>`).join('') + `<span class="who">${esc(me.name)} (${me.role})</span><a href="#" id="out">Logout</a>`;
  } else l = `<a href="#/">About</a><a href="#/login">Login</a><a class="btn-nav" href="#/signup">Sign up</a>`;
  $('#nav').innerHTML = l;
  const o = $('#out');
  if (o) o.onclick = async e => { e.preventDefault(); try { await api('/logout', { method: 'POST' }); } catch {} token = null; me = null; localStorage.removeItem('token'); renderNav(); go(''); };
}
async function route() {
  const [p, a] = location.hash.slice(2).split('/');
  if (!me && !PUBLIC.includes(p)) { go('login'); return; }
  const pages = { '': me ? home : about, about, report, mine, cases, login, signup, shelters, firstaid, adopt, admin, volunteer };
  if (map) { map.remove(); map = null; }
  $('#app').innerHTML = '<p class="muted">Loading…</p>';
  try { await (pages[p] || (me ? home : about))(a); } catch (e) { $('#app').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  window.scrollTo(0, 0);
}

function bindActions(reload) {
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    const id = b.dataset.id, a = b.dataset.a, P = { method: 'POST' };
    try {
      if (a === 'accept') await api(`/cases/${id}/accept`, P);
      if (a === 'next') { const note = prompt('Add a short note (optional):') || ''; await api(`/cases/${id}/status`, { ...P, body: { note } }); }
      if (a === 'rate') await api(`/cases/${id}/rate`, { ...P, body: { stars: $('#s' + id).value, comment: $('#r' + id).value } });
      if (a === 'del') { if (!confirm('Delete this case?')) return; await api('/cases/' + id, { method: 'DELETE' }); }
      if (a === 'approve') await api(`/users/${id}/approve`, P);
      if (a === 'block') await api(`/users/${id}/block`, P);
      if (a === 'delshelter') { if (!confirm('Delete?')) return; await api('/shelters/' + id, { method: 'DELETE' }); }
      if (a === 'adopted') await api(`/adoptions/${id}/adopted`, P);
      if (a === 'deladopt') { if (!confirm('Delete?')) return; await api('/adoptions/' + id, { method: 'DELETE' }); }
      reload();
    } catch (e) { alert(e.message); }
  });
}

function card(c) {
  const vol = me && me.role === 'volunteer', mine = vol && me.id === c.volunteerId, admin = me && me.role === 'admin';
  let act = '';
  if (vol && c.status === 'Reported') act += `<button class="orange" data-a="accept" data-id="${c.id}">Accept this case</button>`;
  if ((mine || admin) && NEXT[c.status]) act += `<button data-a="next" data-id="${c.id}">Mark as ${NEXT[c.status]}</button>`;
  if (me && me.id === c.reporterId && c.status === 'Treated' && !c.rating)
    act += `<span>Rate volunteer: <select id="s${c.id}">${opts([5, 4, 3, 2, 1])}</select> <input id="r${c.id}" placeholder="Comment (optional)"> <button data-a="rate" data-id="${c.id}">Submit</button></span>`;
  if (admin) act += `<button class="danger" data-a="del" data-id="${c.id}">Delete</button>`;
  return `<div class="card">${c.photo ? `<a href="${c.photo}" target="_blank"><img src="${c.photo}" alt="animal"></a>` : ''}<div class="cb">
    <div><b>${esc(c.animalType)}</b> <span class="badge ${c.status}">${c.status}</span> ${c.photoSource ? `<span class="badge src">${c.photoSource === 'camera' ? '📷 Camera photo' : '🖼️ Gallery photo'}</span>` : ''}</div>
    <p>${esc(c.description)}</p>${c.locationNote ? `<p class="muted">📍 ${esc(c.locationNote)}</p>` : ''}
    <p class="muted">Reported by ${esc(c.reporterName)} on ${new Date(c.createdAt).toLocaleDateString()}${c.volunteerName ? ` · Volunteer: <a href="#/volunteer/${c.volunteerId}">${esc(c.volunteerName)}</a>` : ''}</p>
    ${c.rating ? `<p>⭐ ${c.rating.stars}/5 ${esc(c.rating.comment)}</p>` : ''}
    <details><summary>History</summary>${c.history.map(h => `<div class="muted">${new Date(h.at).toLocaleString()} – ${h.status}: ${esc(h.note)} (${esc(h.by)})</div>`).join('')}</details>
    <div class="acts">${act}</div></div></div>`;
}

// ================= PAGES =================
async function about() {
  const join = me ? '' : `<div class="lock"><h2 style="margin-top:0">🔒 Please sign up or log in to use PawRescue</h2>
    <p>You need a free account to report animals, accept rescues and use the shelter directory.</p>
    <a class="cta o" href="#/signup">Create an account</a><a class="cta gl" href="#/login">I already have an account</a></div>`;
  $('#app').innerHTML = `<section class="hero"><div><h1>Every street animal <span class="em">deserves help</span></h1>
    <p>PawRescue connects people who find a sick or injured stray animal in Hyderabad with volunteers, clinics and shelters, and tracks each rescue until the animal is treated.</p>
    ${me ? '<a class="cta o" href="#/report">Report an animal</a>' : '<a class="cta o" href="#/signup">Sign up</a><a class="cta ol" href="#/login">Login</a>'}</div>
    <div class="pgrid">${ph('dog', 500)}${ph('cat', 500)}${ph('pup', 500)}${ph('road', 500)}</div></section>
  <h2>About PawRescue</h2>
  <p>Hyderabad has many stray cats, dogs, donkeys and other animals. Many are hurt in road accidents or fall sick, and nobody looks after them. People who want to help often do not know who to call. PawRescue puts the report, the volunteer and the treatment record in one place, so no case gets lost.</p>
  <h2>How it works</h2><div class="grid">
    <div class="tile"><div class="ic">📸</div><h3>1. Report</h3><p>Take a photo with your camera, pin the location and describe the condition.</p></div>
    <div class="tile"><div class="ic">🙋</div><h3>2. Volunteer accepts</h3><p>A verified volunteer accepts the case, so everyone knows it is being handled.</p></div>
    <div class="tile"><div class="ic">🏥</div><h3>3. Rescue and treatment</h3><p>The animal reaches a clinic or shelter. Every step is saved in the case history.</p></div>
    <div class="tile"><div class="ic">💛</div><h3>4. Rate and adopt</h3><p>The reporter rates the volunteer, and healed animals can find a home.</p></div></div>
  <h2>Why it matters</h2><div class="grid">
    <div class="tile">${ph('road', 500, 'top')}<h3>Road accidents</h3><p>At one Hyderabad shelter, about 70% of rescued animals were hit-and-run accident cases (Dawn, 2022). Drive slowly at night and stop to help if it is safe.</p></div>
    <div class="tile">${ph('dog', 500, 'top')}<h3>Rabies is preventable</h3><p>Rabies is deadly, spreads mainly through dog bites and can be prevented by vaccinating dogs (WHO). Wash any bite with soap and water and see a doctor.</p></div>
    <div class="tile">${ph('pup', 500, 'top')}<h3>Adopt, do not abandon</h3><p>Many rescued animals need homes. Adopt from a shelter and never abandon a pet on the street.</p></div>
    <div class="tile">${ph('cat', 500, 'top')}<h3>Small kindness</h3><p>Clean water in summer and a safe warm corner in winter can save an animal's life.</p></div></div>
  <h2>Who can join</h2><div class="grid">
    <div class="tile"><h3>Reporter</h3><p>Anyone who finds an animal in need. Report cases and rate the help you receive.</p></div>
    <div class="tile"><h3>Volunteer</h3><p>Accept cases, rescue animals and build a rating. Accounts are verified by the admin first.</p></div>
    <div class="tile"><h3>Admin</h3><p>Approves volunteers, removes false reports and manages shelters and adoption listings.</p></div></div>
  ${join}
  <p class="credit">Photos: Unsplash (Margarita Kosior, Tolga deniz Aran, Akshat Jhingran, Matt Diosdado), used under the Unsplash License.</p>`;
}

async function home() {
  const cs = await api('/cases'), my = cs.filter(c => c.reporterId === me.id || c.volunteerId === me.id), open = cs.filter(c => c.status === 'Reported').length;
  const tiles = [
    ['report', '📸', 'Report an Animal', 'Found a sick or injured animal? File a report with a photo and location.', 'hot'],
    ['mine', '📋', 'My Cases', `${my.length} case${my.length === 1 ? '' : 's'} so far. Track their status.`, ''],
    ['cases', '🆘', me.role === 'volunteer' ? 'Cases Needing Help' : 'All Cases', `${open} case${open === 1 ? ' is' : 's are'} waiting for a volunteer.`, me.role === 'volunteer' ? 'hot' : ''],
    ['shelters', '🏥', 'Shelters & Clinics', 'Find a vet, shelter or rescue group in Hyderabad and call them.', ''],
    ['firstaid', '🩹', 'First Aid Guide', 'What to do until help arrives.', ''],
    ['adopt', '❤️', 'Adopt an Animal', 'Give a rescued animal a home.', '']
  ];
  if (me.role === 'admin') tiles.push(['admin', '🛠️', 'Admin Panel', 'Approve volunteers, manage cases, shelters and adoptions.', '']);
  $('#app').innerHTML = `<h1>Welcome, ${esc(me.name)} 👋</h1><p class="muted">What would you like to do today?</p>
    <div class="grid">${tiles.map(([h, i, t, d, c]) => `<a class="tile dtile ${c}" href="#/${h}"><div class="ic">${i}</div><h3>${t}</h3><p>${d}</p></a>`).join('')}</div>
    <h2>Latest cases</h2>${cs.length ? cs.slice(0, 3).map(card).join('') + '<p><a href="#/cases">See all cases →</a></p>' : '<p class="muted">No cases yet.</p>'}`;
  bindActions(home);
}

async function cases() {
  $('#app').innerHTML = `<h1>All Cases</h1>
    <div class="filters"><select id="ft"><option value="">All animals</option>${opts(TYPES)}</select>
    <select id="fs"><option value="">All statuses</option>${opts(['Reported', 'Accepted', 'Rescued', 'Treated'])}</select>
    <button class="ghost" id="tm">🗺️ Show on map</button></div>
    <div id="map" class="map" style="display:none"></div><div id="list"></div>`;
  let layer = null, cur = [];
  const draw = () => { if (!layer) return; layer.clearLayers(); cur.forEach(c => L.marker([c.lat, c.lng]).addTo(layer).bindPopup(`<b>${esc(c.animalType)}</b> – ${c.status}<br>${esc(c.description.slice(0, 80))}`)); };
  async function load() {
    cur = await api('/cases?' + new URLSearchParams({ type: $('#ft').value, status: $('#fs').value }));
    $('#list').innerHTML = cur.length ? cur.map(card).join('') : '<p class="muted">No cases found.</p>';
    bindActions(load); draw();
  }
  $('#ft').onchange = $('#fs').onchange = load;
  $('#tm').onclick = () => {
    if (map) { map.remove(); map = null; layer = null; $('#map').style.display = 'none'; $('#tm').textContent = '🗺️ Show on map'; return; }
    $('#map').style.display = 'block'; mkMap('map'); layer = L.layerGroup().addTo(map); draw(); $('#tm').textContent = '✖ Hide map';
  };
  await load();
}

async function mine() {
  const cs = await api('/cases?mine=1');
  $('#app').innerHTML = `<h1>My Cases</h1><p class="muted">${me.role === 'volunteer' ? 'Cases you reported or accepted.' : 'Cases you reported.'}</p>` +
    (cs.length ? cs.map(card).join('') : '<p class="muted">Nothing here yet. <a href="#/report">Report an animal</a>.</p>');
  bindActions(mine);
}

async function report() {
  $('#app').innerHTML = `<h1>Report an animal in need</h1>
    <form id="f" class="form">
    <label>Animal type<select name="animalType">${opts(TYPES)}</select></label>
    <label>Description<textarea name="description" rows="3" required placeholder="What is the condition? Since when?"></textarea></label>
    <div><b style="font-size:.92rem">Photo proof (required)</b><p class="muted" style="margin:.2em 0 .5em">To keep reports genuine, upload a photo of the animal as proof: take it with the camera or choose one from the gallery.</p>
      <div class="photobox"><div class="acts"><button type="button" id="cam" class="orange">📷 Take photo</button><button type="button" id="galb" class="ghost">🖼️ Choose from gallery</button></div>
      <input type="file" id="gal" accept="image/*" hidden><input type="file" id="camfb" accept="image/*" capture="environment" hidden>
      <div id="prev" class="muted">No photo selected yet.</div></div></div>
    <label>Landmark / area (optional)<input name="locationNote" placeholder="e.g. near Latifabad No. 7 market"></label>
    <label>Location: click the map to place the pin <button type="button" id="gps">Use my location</button></label>
    <div id="map" class="map"></div><input type="hidden" name="lat"><input type="hidden" name="lng">
    <button class="orange">Submit report</button></form>`;
  mkMap('map');
  let pin = null, photoFile = null, photoSource = '';
  const set = ll => { if (pin) pin.setLatLng(ll); else pin = L.marker(ll).addTo(map); $('[name=lat]').value = ll.lat; $('[name=lng]').value = ll.lng; };
  map.on('click', e => set(e.latlng));
  $('#gps').onclick = () => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(p => { const ll = L.latLng(p.coords.latitude, p.coords.longitude); set(ll); map.setView(ll, 16); }, () => alert('Could not get your location. Please click on the map instead.'))
    : alert('Location is not supported on this device.');
  const setPhoto = async (f, src) => { f = await shrink(f); photoFile = f; photoSource = src; $('#prev').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="preview" style="max-width:100%;max-height:220px;border-radius:10px"><br>${src === 'camera' ? '📷 Taken with camera' : '🖼️ From gallery'}`; };
  $('#galb').onclick = () => $('#gal').click();
  $('#gal').onchange = e => { if (e.target.files[0]) setPhoto(e.target.files[0], 'gallery'); };
  $('#camfb').onchange = e => { if (e.target.files[0]) setPhoto(e.target.files[0], 'camera'); };
  $('#cam').onclick = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return $('#camfb').click();   // phone fallback: opens the phone camera
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<div class="mbox"><video autoplay playsinline muted></video><div class="acts"><button id="snap" class="orange">📸 Capture</button><button id="cx" class="ghost">Cancel</button></div></div>';
      document.body.appendChild(m);
      const v = m.querySelector('video'); v.srcObject = stream;
      const close = () => { stream.getTracks().forEach(t => t.stop()); m.remove(); };
      m.querySelector('#cx').onclick = close;
      m.querySelector('#snap').onclick = () => {
        const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
        c.toBlob(b => { setPhoto(new File([b], 'camera.jpg', { type: 'image/jpeg' }), 'camera'); close(); }, 'image/jpeg', 0.85);
      };
    } catch { alert('Camera is not available or permission was denied. Please allow camera access, or choose a photo from the gallery.'); }
  };
  $('#f').onsubmit = async e => {
    e.preventDefault();
    if (!photoFile) return alert('Please add a photo of the animal (camera or gallery).');
    if (!$('[name=lat]').value) return alert('Please click the map to mark where the animal is.');
    const fd = new FormData(e.target); fd.set('photo', photoFile, photoFile.name || 'photo.jpg'); fd.set('photoSource', photoSource);
    try { await api('/cases', { method: 'POST', body: fd }); alert('Case reported. Thank you!'); go('mine'); } catch (x) { alert(x.message); }
  };
}

async function login() {
  $('#app').innerHTML = `<h1>Login</h1><form id="f" class="form"><p class="muted" style="margin:0">Welcome back! Log in to your PawRescue account.</p>
    <label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" required></label>
    <button>Login</button><p class="muted">New here? <a href="#/signup">Create an account</a></p></form>`;
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { startSession(await api('/login', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) })); go(''); } catch (x) { alert(x.message); }
  };
}

async function signup() {
  $('#app').innerHTML = `<h1>Create an account</h1><form id="f" class="form">
    <label>Name<input name="name" required></label><label>Email<input name="email" type="email" required></label>
    <label>Phone<input name="phone"></label><label>Password (6+ characters)<input name="password" type="password" minlength="6" required></label>
    <label>I want to join as<select name="role"><option value="reporter">Reporter (report animals)</option><option value="volunteer">Volunteer (rescue animals)</option></select></label>
    <button class="orange">Sign up</button>
    <p class="muted">You will be signed in right away. Volunteer accounts must be approved by the admin before they can accept cases. Already have an account? <a href="#/login">Login</a></p></form>`;
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { const d = await api('/signup', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); startSession(d); alert('Account created. You are signed in!'); go(''); } catch (x) { alert(x.message); }
  };
}

const STYPES = ['Shelter / Rescue', 'Clinic', '24-Hour Emergency', 'Home Visit'], SCLS = { 'Shelter / Rescue': 't1', 'Clinic': 't2', '24-Hour Emergency': 't3', 'Home Visit': 't4' };
async function shelters() {
  const all = await api('/shelters');
  $('#app').innerHTML = `<h1>Shelters, Rescue Groups & Clinics in Hyderabad</h1>
    <div class="notice">This list was collected from public sources. Phone numbers and timings can change, so <b>please call and confirm before you go</b>.</div>
    <div class="filters"><input id="q" placeholder="Search name or area (e.g. Latifabad)"><select id="t"><option value="">All types</option>${opts(STYPES)}</select></div><div id="sl"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase(), t = $('#t').value;
    const l = all.filter(s => (!t || s.type === t) && (s.name + ' ' + s.area + ' ' + s.address).toLowerCase().includes(q));
    $('#sl').innerHTML = l.length ? l.map(s => `<div class="box"><b>${esc(s.name)}</b> <span class="badge ${SCLS[s.type] || ''}">${esc(s.type)}</span>
      <p style="margin:.3em 0">${esc(s.notes)}</p><p class="muted" style="margin:.2em 0">📍 ${esc(s.address)}${s.area ? ' (' + esc(s.area) + ')' : ''}${s.hours ? ' · 🕒 ' + esc(s.hours) : ''}</p>
      <div class="acts">${s.phone ? `<a class="cta g" style="padding:6px 16px;margin:0" href="tel:${esc(s.phone.replace(/\s/g, ''))}">📞 Call ${esc(s.phone)}</a>` : '<span class="muted">No phone number listed</span>'}
      <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name + ' ' + s.address + ' Hyderabad Sindh')}" target="_blank" rel="noopener">Open in Maps</a></div>
      ${s.source ? `<p class="muted" style="margin:.4em 0 0">Source: ${esc(s.source)}</p>` : ''}</div>`).join('') : '<p class="muted">Nothing found.</p>';
  };
  $('#q').oninput = $('#t').onchange = draw; draw();
}

async function firstaid() {
  $('#app').innerHTML = `<h1>First Aid for Animals</h1>
  <div class="notice">This is basic emergency advice only. It does not replace a vet. Contact a clinic or volunteer as soon as you can.</div>
  <div class="box"><h3>Before you touch the animal</h3><ul><li>Stay safe: an animal in pain may bite or scratch, even a gentle one.</li><li>Approach slowly and speak softly. Do not corner it.</li><li>If possible, wear gloves or use a thick cloth or towel.</li><li>If you are bitten or scratched, wash the wound with soap and clean water for at least 15 minutes and see a doctor.</li></ul></div>
  <div class="box"><h3>Bleeding</h3><ul><li>Press a clean cloth firmly on the wound.</li><li>Do not remove the cloth if it soaks through. Add another on top.</li><li>Keep the animal calm and get to a vet quickly.</li></ul></div>
  <div class="box"><h3>Hit by a vehicle or a fall</h3><ul><li>Move it only if it is in danger from traffic.</li><li>Slide a blanket, cardboard or board under it and lift it gently with a helper, keeping the body flat.</li><li>Keep it warm and quiet. Do not give food or water.</li></ul></div>
  <div class="box"><h3>Heat or thirst</h3><ul><li>Move it into shade and offer small sips of clean water.</li><li>Wet its body with cool (not ice-cold) water.</li><li>If it is weak, vomiting or unresponsive, get veterinary help.</li></ul></div>
  <div class="box"><h3>Possible poisoning</h3><ul><li>Do not try to make the animal vomit.</li><li>Take it to a vet immediately and tell them what it may have eaten.</li></ul></div>
  <div class="box"><h3>Do not</h3><ul><li>Do not give human medicine. Many are poisonous to animals.</li><li>Do not force food or water into an injured or unconscious animal.</li><li>Do not leave it alone if help is coming. Report the case in this app.</li></ul></div>
  <p><a href="#/shelters">Find a clinic or shelter →</a></p>`;
}

async function adopt() {
  const l = await api('/adoptions'), admin = me.role === 'admin';
  $('#app').innerHTML = `<h1>Adopt an Animal</h1>` + (l.length ? l.map(a => `<div class="card">${a.photo ? `<img src="${a.photo}" alt="">` : ''}<div class="cb">
    <b>${esc(a.name)}</b> <span class="badge">${esc(a.animalType)}</span>${admin ? ` <span class="muted">${a.status}</span>` : ''}
    <p class="muted">Age: ${esc(a.age) || 'unknown'}</p><p>${esc(a.details)}</p><p>📞 Contact: <a href="tel:${esc(a.contact)}">${esc(a.contact)}</a></p></div></div>`).join('') : '<p class="muted">No animals are listed for adoption right now.</p>');
}

async function volunteer(id) {
  const v = await api('/volunteers/' + id);
  $('#app').innerHTML = `<h1>${esc(v.name)}</h1><p>Cases taken: <b>${v.total}</b> · Treated: <b>${v.treated}</b> · Rating: <b>${v.avgRating ? v.avgRating.toFixed(1) + ' / 5 (' + v.ratingCount + ' reviews)' : 'no ratings yet'}</b></p>
    <h2>Case history</h2>${v.cases.length ? v.cases.map(card).join('') : '<p class="muted">No cases yet.</p>'}`;
  bindActions(() => volunteer(id));
}

async function admin() {
  if (me.role !== 'admin') { $('#app').innerHTML = '<p class="err">Admin access only.</p>'; return; }
  const [st, us, cs, sh, ad] = await Promise.all([api('/stats'), api('/users'), api('/cases'), api('/shelters'), api('/adoptions')]);
  const tbl = (h, rows) => `<div class="scroll"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows}</table></div>`;
  $('#app').innerHTML = `<h1>Admin Panel</h1>
    <div class="stats">${[['Total cases', st.cases], ['Waiting for help', st.reported], ['Treated', st.treated], ['Volunteers', st.volunteers], ['Pending approval', st.pending]].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
    <h2>Users</h2>${tbl(['Name', 'Email', 'Role', 'Status', ''], us.filter(u => u.role !== 'admin').map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.role}</td><td>${u.blocked ? 'Blocked' : u.approved ? 'Active' : 'Pending approval'}</td>
      <td>${u.approved ? '' : `<button data-a="approve" data-id="${u.id}">Approve</button> `}<button class="danger" data-a="block" data-id="${u.id}">${u.blocked ? 'Unblock' : 'Block'}</button></td></tr>`).join(''))}
    <h2>Cases</h2>${tbl(['ID', 'Animal', 'Status', 'Description', ''], cs.map(c => `<tr><td>${c.id}</td><td>${esc(c.animalType)}</td><td>${c.status}</td><td>${esc(c.description.slice(0, 60))}</td><td><button class="danger" data-a="del" data-id="${c.id}">Delete</button></td></tr>`).join(''))}
    <h2>Shelters, Rescue Groups & Clinics</h2>
    <form id="fs" class="inline"><input name="name" placeholder="Name" required><select name="type">${opts(STYPES)}</select><input name="area" placeholder="Area"><input name="address" placeholder="Address"><input name="phone" placeholder="Phone"><input name="hours" placeholder="Hours"><button>Add</button></form>
    ${tbl(['Name', 'Type', 'Phone', ''], sh.map(s => `<tr><td>${esc(s.name)}</td><td>${s.type}</td><td>${esc(s.phone)}</td><td><button class="danger" data-a="delshelter" data-id="${s.id}">Delete</button></td></tr>`).join(''))}
    <h2>Adoption listings</h2>
    <form id="fa" class="inline"><input name="name" placeholder="Animal name" required><select name="animalType">${opts(TYPES)}</select><input name="age" placeholder="Age"><input name="details" placeholder="Short details"><input name="contact" placeholder="Shelter phone" required><input type="file" name="photo" accept="image/*"><button>Add</button></form>
    ${tbl(['Name', 'Type', 'Status', ''], ad.map(a => `<tr><td>${esc(a.name)}</td><td>${a.animalType}</td><td>${a.status}</td><td>${a.status === 'Available' ? `<button data-a="adopted" data-id="${a.id}">Mark adopted</button> ` : ''}<button class="danger" data-a="deladopt" data-id="${a.id}">Delete</button></td></tr>`).join(''))}`;
  bindActions(admin);
  $('#fs').onsubmit = async e => { e.preventDefault(); try { await api('/shelters', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); admin(); } catch (x) { alert(x.message); } };
  $('#fa').onsubmit = async e => { e.preventDefault(); try { const fd = new FormData(e.target), f = fd.get('photo'); if (f && f.size) fd.set('photo', await shrink(f)); else fd.delete('photo'); await api('/adoptions', { method: 'POST', body: fd }); admin(); } catch (x) { alert(x.message); } };
}

window.addEventListener('hashchange', route);
(async () => {
  if (token) { try { me = await api('/me'); } catch { token = null; localStorage.removeItem('token'); } }
  renderNav(); route();
})();
