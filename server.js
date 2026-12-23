// PawRescue backend: Node.js + Express + MongoDB (Atlas). Photos are stored in MongoDB too, so it also works on Vercel.
require('dotenv').config();
const express = require('express'), multer = require('multer'), bcrypt = require('bcryptjs'), crypto = require('crypto'), path = require('path');
const { MongoClient, Binary } = require('mongodb');
const SHELTERS = require('./shelters-data');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));   // used when running locally (Vercel serves /public by itself)

const uid = () => crypto.randomBytes(12).toString('hex');
const now = () => new Date().toISOString();
const err = (res, m, c = 400) => res.status(c).json({ error: m });
const a = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- Database connection (cached, so it is reused between requests) ----------
let dbPromise = null;
function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set');
      const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
      await client.connect();
      const db = client.db(process.env.DB_NAME || 'pawrescue');
      await init(db);
      return db;
    })().catch(e => { dbPromise = null; throw e; });
  }
  return dbPromise;
}
async function init(db) {
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('shelters').createIndex({ name: 1 }, { unique: true });
  await db.collection('cases').createIndex({ status: 1 });
  await db.collection('cases').createIndex({ volunteerId: 1 });
  try { await db.collection('sessions').createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 }); } catch {}
  // first run: admin account + the Hyderabad shelters/clinics list
  await db.collection('users').updateOne({ email: 'admin@pawrescue.pk' },
    { $setOnInsert: { _id: uid(), name: 'Admin', phone: '', password: bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'admin123', 8), role: 'admin', approved: true, blocked: false, createdAt: now() } }, { upsert: true });
  if (!(await db.collection('shelters').countDocuments())) {
    try { await db.collection('shelters').insertMany(SHELTERS.map(s => ({ _id: uid(), ...s })), { ordered: false }); } catch {}
  }
}

const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (r, f, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(f.mimetype))
});
async function savePhoto(db, file) {
  const id = uid();
  await db.collection('photos').insertOne({ _id: id, data: new Binary(file.buffer), contentType: file.mimetype, createdAt: now() });
  return '/photo/' + id;
}

app.use(['/api', '/photo'], a(async (req, res, next) => {
  req.db = await getDb();
  req.token = req.headers['x-token']; req.user = null;
  if (req.token) {
    const s = await req.db.collection('sessions').findOne({ _id: req.token });
    if (s) req.user = await req.db.collection('users').findOne({ _id: s.userId });
  }
  next();
}));
const clean = u => ({ id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, approved: !!u.approved, blocked: !!u.blocked });
const need = (...roles) => (req, res, next) => {
  if (!req.user) return err(res, 'Please log in first.', 401);
  if (req.user.blocked) return err(res, 'Your account is blocked.', 403);
  if (roles.length && !roles.includes(req.user.role)) return err(res, 'You are not allowed to do this.', 403);
  next();
};
const newSession = async (db, userId) => {
  const token = crypto.randomBytes(16).toString('hex');
  await db.collection('sessions').insertOne({ _id: token, userId, createdAt: new Date() });
  return token;
};

// ---------- Accounts ----------
app.post('/api/signup', a(async (req, res) => {
  const { name, email, phone, password, role } = req.body || {};
  if (!name || !email || !password || password.length < 6) return err(res, 'Name, email and a password of at least 6 characters are required.');
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) return err(res, 'Please enter a valid email address.');
  if (!['reporter', 'volunteer'].includes(role)) return err(res, 'Choose Reporter or Volunteer.');
  const e = email.trim().toLowerCase();
  const u = { _id: uid(), name: name.trim(), email: e, phone: (phone || '').trim(), password: bcrypt.hashSync(password, 8), role, approved: role === 'reporter', blocked: false, createdAt: now() };
  try { await req.db.collection('users').insertOne(u); }
  catch (x) { if (x.code === 11000) return err(res, 'This email is already registered. Please log in instead.'); throw x; }
  res.json({ token: await newSession(req.db, u._id), user: clean(u) });   // signed in straight after sign up
}));
app.post('/api/login', a(async (req, res) => {
  const { email, password } = req.body || {};
  const u = await req.db.collection('users').findOne({ email: (email || '').trim().toLowerCase() });
  if (!u || !bcrypt.compareSync(password || '', u.password)) return err(res, 'Wrong email or password.', 401);
  if (u.blocked) return err(res, 'Your account is blocked.', 403);
  res.json({ token: await newSession(req.db, u._id), user: clean(u) });
}));
app.post('/api/logout', a(async (req, res) => { if (req.token) await req.db.collection('sessions').deleteOne({ _id: req.token }); res.json({ ok: true }); }));
app.get('/api/me', need(), (req, res) => res.json(clean(req.user)));

// ---------- Photos ----------
app.get('/photo/:id', a(async (req, res) => {
  const p = await req.db.collection('photos').findOne({ _id: req.params.id });
  if (!p) return res.status(404).end();
  res.set({ 'Content-Type': p.contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(p.data.buffer));
}));

// ---------- Cases ----------
const shape = (c, m) => ({
  id: c._id, photoSource: c.photoSource || '', reporterId: c.reporterId, reporterName: m[c.reporterId] || '?',
  volunteerId: c.volunteerId || null, volunteerName: c.volunteerId ? (m[c.volunteerId] || null) : null,
  animalType: c.animalType, description: c.description, locationNote: c.locationNote || '', lat: c.lat, lng: c.lng, photo: c.photo,
  status: c.status, rating: c.rating || null, createdAt: c.createdAt, history: c.history || []
});
async function hydrate(db, list) {
  const ids = [...new Set(list.flatMap(c => [c.reporterId, c.volunteerId]).filter(Boolean))];
  const us = ids.length ? await db.collection('users').find({ _id: { $in: ids } }).project({ name: 1 }).toArray() : [];
  const m = Object.fromEntries(us.map(u => [u._id, u.name]));
  return list.map(c => shape(c, m));
}
const getCase = async (db, id) => (await hydrate(db, [await db.collection('cases').findOne({ _id: id })]))[0];
const hist = (status, note, by) => ({ status, note: note || '', by, at: now() });

app.get('/api/cases', need(), a(async (req, res) => {
  const f = {}, { type, status, mine } = req.query;
  if (type) f.animalType = String(type);
  if (status) f.status = String(status);
  if (mine) f.$or = [{ reporterId: req.user._id }, { volunteerId: req.user._id }];
  const list = await req.db.collection('cases').find(f).sort({ createdAt: -1 }).toArray();
  res.json(await hydrate(req.db, list));
}));
app.post('/api/cases', need(), upload.single('photo'), a(async (req, res) => {
  if (!req.file) return err(res, 'A photo proof is required. Take a photo with the camera or choose one from the gallery.');
  const b = req.body, lat = parseFloat(b.lat), lng = parseFloat(b.lng);
  if (!b.animalType || !(b.description || '').trim() || isNaN(lat) || isNaN(lng)) return err(res, 'Animal type, description and a map location are required.');
  const c = {
    _id: uid(), reporterId: req.user._id, animalType: String(b.animalType), description: b.description.trim(), locationNote: (b.locationNote || '').trim(),
    lat, lng, photo: await savePhoto(req.db, req.file), photoSource: b.photoSource === 'camera' ? 'camera' : 'gallery',
    status: 'Reported', volunteerId: null, rating: null, createdAt: now(), history: [hist('Reported', 'Case reported', req.user.name)]
  };
  await req.db.collection('cases').insertOne(c);
  res.json(await getCase(req.db, c._id));
}));
app.post('/api/cases/:id/accept', need('volunteer'), a(async (req, res) => {
  if (!req.user.approved) return err(res, 'Your volunteer account is waiting for admin approval.', 403);
  const r = await req.db.collection('cases').updateOne({ _id: req.params.id, status: 'Reported' },
    { $set: { status: 'Accepted', volunteerId: req.user._id }, $push: { history: hist('Accepted', 'Accepted by volunteer', req.user.name) } });
  if (!r.matchedCount) return (await req.db.collection('cases').findOne({ _id: req.params.id })) ? err(res, 'This case has already been taken.') : err(res, 'Case not found.', 404);
  res.json(await getCase(req.db, req.params.id));
}));
const NEXT = { Accepted: 'Rescued', Rescued: 'Treated' };
app.post('/api/cases/:id/status', need('volunteer', 'admin'), a(async (req, res) => {
  const c = await req.db.collection('cases').findOne({ _id: req.params.id }); if (!c) return err(res, 'Case not found.', 404);
  if (req.user.role === 'volunteer' && c.volunteerId !== req.user._id) return err(res, 'Only the assigned volunteer can update this case.', 403);
  const n = NEXT[c.status]; if (!n) return err(res, 'This case cannot be updated further.');
  await req.db.collection('cases').updateOne({ _id: c._id, status: c.status }, { $set: { status: n }, $push: { history: hist(n, String(req.body.note || '').trim(), req.user.name) } });
  res.json(await getCase(req.db, c._id));
}));
app.post('/api/cases/:id/rate', need(), a(async (req, res) => {
  const c = await req.db.collection('cases').findOne({ _id: req.params.id }); if (!c) return err(res, 'Case not found.', 404);
  if (c.reporterId !== req.user._id) return err(res, 'Only the reporter can rate.', 403);
  if (c.status !== 'Treated') return err(res, 'You can rate after the animal is treated.');
  if (c.rating) return err(res, 'You have already rated this case.');
  const s = parseInt(req.body.stars); if (!(s >= 1 && s <= 5)) return err(res, 'Rating must be 1 to 5.');
  await req.db.collection('cases').updateOne({ _id: c._id, rating: null }, { $set: { rating: { stars: s, comment: String(req.body.comment || '').trim() } } });
  res.json(await getCase(req.db, c._id));
}));
app.delete('/api/cases/:id', need('admin'), a(async (req, res) => {
  const c = await req.db.collection('cases').findOneAndDelete({ _id: req.params.id });
  const doc = c && (c.value !== undefined ? c.value : c);
  if (doc && doc.photo) await req.db.collection('photos').deleteOne({ _id: doc.photo.split('/').pop() });
  res.json({ ok: true });
}));

// ---------- Volunteers ----------
app.get('/api/volunteers/:id', need(), a(async (req, res) => {
  const v = await req.db.collection('users').findOne({ _id: req.params.id, role: 'volunteer' }); if (!v) return err(res, 'Volunteer not found.', 404);
  const cs = await req.db.collection('cases').find({ volunteerId: v._id }).sort({ createdAt: -1 }).toArray(), rated = cs.filter(c => c.rating);
  res.json({
    id: v._id, name: v.name, total: cs.length, treated: cs.filter(c => c.status === 'Treated').length, ratingCount: rated.length,
    avgRating: rated.length ? rated.reduce((s, c) => s + c.rating.stars, 0) / rated.length : null, cases: await hydrate(req.db, cs)
  });
}));

// ---------- Admin ----------
app.get('/api/users', need('admin'), a(async (req, res) => res.json((await req.db.collection('users').find().sort({ createdAt: 1 }).toArray()).map(clean))));
app.post('/api/users/:id/approve', need('admin'), a(async (req, res) => { await req.db.collection('users').updateOne({ _id: req.params.id }, { $set: { approved: true } }); res.json({ ok: true }); }));
app.post('/api/users/:id/block', need('admin'), a(async (req, res) => {
  const u = await req.db.collection('users').findOne({ _id: req.params.id }); if (!u || u.role === 'admin') return err(res, 'User not found.', 404);
  await req.db.collection('users').updateOne({ _id: u._id }, { $set: { blocked: !u.blocked } });
  if (!u.blocked) await req.db.collection('sessions').deleteMany({ userId: u._id });
  res.json({ ok: true });
}));
app.get('/api/stats', need('admin'), a(async (req, res) => {
  const c = req.db.collection('cases'), u = req.db.collection('users');
  res.json({
    cases: await c.countDocuments(), reported: await c.countDocuments({ status: 'Reported' }), treated: await c.countDocuments({ status: 'Treated' }),
    volunteers: await u.countDocuments({ role: 'volunteer' }), pending: await u.countDocuments({ role: 'volunteer', approved: false })
  });
}));

// ---------- Shelters & Clinics ----------
app.get('/api/shelters', need(), a(async (req, res) => res.json((await req.db.collection('shelters').find().sort({ name: 1 }).toArray()).map(s => ({ ...s, id: s._id })))));
app.post('/api/shelters', need('admin'), a(async (req, res) => {
  const b = req.body || {}; if (!b.name) return err(res, 'Name is required.');
  try { await req.db.collection('shelters').insertOne({ _id: uid(), name: b.name, type: b.type || 'Clinic', area: b.area || '', address: b.address || '', phone: b.phone || '', hours: b.hours || '', notes: b.notes || '', source: b.source || 'Added by admin' }); }
  catch (x) { if (x.code === 11000) return err(res, 'A shelter with this name already exists.'); throw x; }
  res.json({ ok: true });
}));
app.delete('/api/shelters/:id', need('admin'), a(async (req, res) => { await req.db.collection('shelters').deleteOne({ _id: req.params.id }); res.json({ ok: true }); }));

// ---------- Adoption ----------
app.get('/api/adoptions', need(), a(async (req, res) => {
  const list = await req.db.collection('adoptions').find().sort({ createdAt: -1 }).toArray();
  res.json(list.filter(x => req.user.role === 'admin' || x.status === 'Available').map(x => ({ id: x._id, name: x.name, animalType: x.animalType, age: x.age, details: x.details, contact: x.contact, photo: x.photo, status: x.status })));
}));
app.post('/api/adoptions', need('admin'), upload.single('photo'), a(async (req, res) => {
  const b = req.body; if (!b.name || !b.contact) return err(res, 'Name and contact phone are required.');
  await req.db.collection('adoptions').insertOne({ _id: uid(), name: b.name, animalType: b.animalType || 'Other', age: b.age || '', details: b.details || '', contact: b.contact, photo: req.file ? await savePhoto(req.db, req.file) : null, status: 'Available', createdAt: now() });
  res.json({ ok: true });
}));
app.post('/api/adoptions/:id/adopted', need('admin'), a(async (req, res) => { await req.db.collection('adoptions').updateOne({ _id: req.params.id }, { $set: { status: 'Adopted' } }); res.json({ ok: true }); }));
app.delete('/api/adoptions/:id', need('admin'), a(async (req, res) => { await req.db.collection('adoptions').deleteOne({ _id: req.params.id }); res.json({ ok: true }); }));

app.use((e, req, res, next) => {
  if (e.name === 'MulterError') return err(res, e.code === 'LIMIT_FILE_SIZE' ? 'Photo is too large (max 4 MB).' : e.message);
  console.error(e);
  if (/MONGODB_URI|Mongo|ECONN|ENOTFOUND|server selection|authentication/i.test(e.message || ''))
    return err(res, 'Database connection failed. Check MONGODB_URI and that Atlas Network Access allows 0.0.0.0/0.', 500);
  err(res, e.message || 'Something went wrong.', 500);
});

module.exports = app;   // Vercel uses this export
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log('PawRescue running at http://localhost:' + PORT));
}
