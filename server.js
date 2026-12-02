'use strict';
/**
 * Escola Sabatina – Jovens
 * Servidor sem dependências externas (somente Node.js 18+).
 * Dados em DATA_DIR/db.json. Painel em /admin.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_PASSWORD = 'jovens123';
const DAYS = ['sabado', 'domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta'];
const VIDEO_KEYS = ['reavivados', 'devocional', 'resumo'];

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- armazenamento ---------- */
const DB_FILE = path.join(DATA_DIR, 'db.json');
let db = { lessons: [] };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); if (!Array.isArray(db.lessons)) db.lessons = []; } catch { /* primeiro uso */ }

function writeJsonAtomic(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}
const saveDb = () => writeJsonAtomic(DB_FILE, db);

/* ---------- autenticação ---------- */
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
let SECRET;
try { SECRET = fs.readFileSync(SECRET_FILE, 'utf8'); } catch {
  SECRET = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, SECRET, { mode: 0o600 });
}
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
let auth = null;
try { auth = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { /* usa senha do ambiente */ }

const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length > 200) return false;
  if (auth) return safeEq(hashPw(pw, auth.salt), auth.hash);
  return safeEq(pw, process.env.ADMIN_PASSWORD || DEFAULT_PASSWORD);
}
function safeEq(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
const usingDefaultPassword = () => !auth && !process.env.ADMIN_PASSWORD;

const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
function makeToken() {
  const body = `${Date.now() + 1000 * 60 * 60 * 24 * 30}.${auth ? auth.ver : 0}`;
  return `${body}.${sign(body)}`;
}
function validToken(tok) {
  if (!tok) return false;
  const i = tok.lastIndexOf('.');
  if (i < 0) return false;
  const body = tok.slice(0, i);
  if (!safeEq(sign(body), tok.slice(i + 1))) return false;
  const [exp, ver] = body.split('.');
  return Number(exp) > Date.now() && Number(ver) === (auth ? auth.ver : 0);
}
function getCookie(req, name) {
  const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
const isAdmin = (req) => validToken(getCookie(req, 'es_admin'));

const attempts = new Map(); // limitador simples de tentativas de login
function tooMany(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  attempts.set(ip, list);
  return list.length >= 8;
}

/* ---------- YouTube ---------- */
function ytEmbed(raw) {
  raw = String(raw || '').trim();
  if (!raw) return '';
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = null;
  let list = u.searchParams.get('list');
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([\w-]{11})/);
      if (m) id = m[2];
    }
  } else return null;
  if (id && !/^[\w-]{11}$/.test(id)) return null;
  if (list && !/^[\w-]{10,60}$/.test(list)) list = null;
  let start = 0;
  const t = u.searchParams.get('t') || u.searchParams.get('start');
  if (t) {
    const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (m) start = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  }
  const base = 'https://www.youtube-nocookie.com/embed/';
  if (id) return `${base}${id}?rel=0&playsinline=1${list ? '&list=' + list : ''}${start ? '&start=' + start : ''}`;
  if (list) return `${base}videoseries?list=${list}&rel=0&playsinline=1`;
  return null;
}

/* ---------- validação de lições ---------- */
const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const verse = (v) => ({ ref: str(v && v.ref, 200), text: str(v && v.text, 4000) });
const questions = (v) => (Array.isArray(v) ? v.map((q) => str(q, 1000)).filter(Boolean).slice(0, 30) : []);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

const bad = (m) => Object.assign(new Error(m), { status: 400 });
function cleanLesson(input, id) {
  if (!input || typeof input !== 'object') throw bad('Dados inválidos.');
  const title = str(input.title, 200);
  if (!title) throw bad('Informe o título da lição.');
  if (!isDate(input.start)) throw bad('Informe a data de início (sábado) da lição.');
  const sat = input.saturday || {};
  const comic = str(sat.comic, 500);
  if (comic && !/^(\/uploads\/[\w.-]+|https:\/\/.+)$/.test(comic)) throw bad('Endereço da tirinha inválido.');
  const lesson = {
    id,
    title,
    subtitle: str(input.subtitle, 300),
    start: input.start,
    published: !!input.published,
    saturday: { comic, openingVerse: verse(sat.openingVerse), openingQuestions: questions(sat.openingQuestions) },
    days: {},
    updatedAt: new Date().toISOString(),
  };
  for (const d of DAYS) {
    const src = (input.days && input.days[d]) || {};
    const videos = {};
    for (const k of VIDEO_KEYS) {
      const url = str(src.videos && src.videos[k], 500);
      if (url && ytEmbed(url) === null) {
        throw bad(`Link do YouTube inválido (${d}, ${k}). Use um link youtube.com ou youtu.be.`);
      }
      videos[k] = url;
    }
    lesson.days[d] = { verse: verse(src.verse), text: str(src.text, 30000), questions: questions(src.questions), videos };
  }
  return lesson;
}

function publicLesson(l) {
  const out = JSON.parse(JSON.stringify(l));
  for (const d of DAYS) {
    for (const k of VIDEO_KEYS) {
      const url = out.days[d].videos[k];
      out.days[d].videos[k] = url ? { url, embed: ytEmbed(url) } : null;
    }
  }
  return out;
}

/** Lição atual: a publicada com maior data de início <= hoje (fuso de Brasília). */
function currentLesson() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const pub = db.lessons.filter((l) => l.published).sort((a, b) => a.start.localeCompare(b.start));
  if (!pub.length) return null;
  const past = pub.filter((l) => l.start <= today);
  return past.length ? past[past.length - 1] : pub[0];
}

/* ---------- HTTP ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com', "img-src 'self' data: https:",
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com', "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'",
].join('; ');

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': CSP, ...headers });
  res.end(body);
}
const json = (res, status, obj, headers) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Arquivo muito grande.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req, limit) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw Object.assign(new Error('Requisição inválida.'), { status: 415 });
  try { return JSON.parse(await readBody(req, limit)); } catch (e) { throw Object.assign(new Error(e.status ? e.message : 'JSON inválido.'), { status: e.status || 400 }); }
}

function serveFile(res, file, extraHeaders = {}) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Não encontrado', { 'Content-Type': 'text/plain; charset=utf-8' });
    send(res, 200, buf, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', ...extraHeaders });
  });
}

async function handleApi(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  /* público */
  if (m === 'GET' && p === '/api/current') {
    const l = currentLesson();
    return json(res, 200, { lesson: l ? publicLesson(l) : null });
  }
  if (m === 'GET' && p === '/api/lessons') {
    const cur = currentLesson();
    const list = db.lessons.filter((l) => l.published).sort((a, b) => b.start.localeCompare(a.start))
      .map((l) => ({ id: l.id, title: l.title, start: l.start, current: !!cur && cur.id === l.id }));
    return json(res, 200, { lessons: list });
  }
  let mm = p.match(/^\/api\/lessons\/([\w-]+)$/);
  if (m === 'GET' && mm) {
    const l = db.lessons.find((x) => x.id === mm[1] && x.published);
    return l ? json(res, 200, { lesson: publicLesson(l) }) : json(res, 404, { error: 'Lição não encontrada.' });
  }

  /* login */
  if (m === 'POST' && p === '/api/admin/login') {
    const ip = req.socket.remoteAddress || '';
    if (tooMany(ip)) return json(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
    const body = await readJson(req, 10_000);
    if (!checkPassword(body.password)) { attempts.get(ip).push(Date.now()); return json(res, 401, { error: 'Senha incorreta.' }); }
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return json(res, 200, { ok: true }, { 'Set-Cookie': `es_admin=${encodeURIComponent(makeToken())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 30}${secure}` });
  }
  if (m === 'POST' && p === '/api/admin/logout') {
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'es_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }
  if (m === 'GET' && p === '/api/admin/me') {
    return json(res, 200, { admin: isAdmin(req), defaultPassword: isAdmin(req) && usingDefaultPassword() });
  }

  /* tudo abaixo exige senha */
  if (!p.startsWith('/api/admin/')) return json(res, 404, { error: 'Não encontrado.' });
  if (!isAdmin(req)) return json(res, 401, { error: 'Sessão expirada. Entre novamente.' });

  if (m === 'GET' && p === '/api/admin/lessons') {
    const cur = currentLesson();
    const lessons = [...db.lessons].sort((a, b) => b.start.localeCompare(a.start));
    return json(res, 200, { lessons, currentId: cur ? cur.id : null });
  }
  if (m === 'POST' && p === '/api/admin/lessons') {
    const lesson = cleanLesson(await readJson(req), crypto.randomUUID().slice(0, 8));
    db.lessons.push(lesson); saveDb();
    return json(res, 201, { lesson });
  }
  mm = p.match(/^\/api\/admin\/lessons\/([\w-]+)$/);
  if (mm && m === 'PUT') {
    const i = db.lessons.findIndex((l) => l.id === mm[1]);
    if (i < 0) return json(res, 404, { error: 'Lição não encontrada.' });
    db.lessons[i] = cleanLesson(await readJson(req), mm[1]); saveDb();
    return json(res, 200, { lesson: db.lessons[i] });
  }
  if (mm && m === 'DELETE') {
    const before = db.lessons.length;
    db.lessons = db.lessons.filter((l) => l.id !== mm[1]); saveDb();
    return json(res, db.lessons.length < before ? 200 : 404, { ok: db.lessons.length < before });
  }

  if (m === 'POST' && p === '/api/admin/upload') {
    const body = await readJson(req, 8 * 1024 * 1024);
    const mt = String(body.data || '').match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
    if (!mt) return json(res, 400, { error: 'Envie uma imagem PNG, JPG, WEBP ou GIF.' });
    const buf = Buffer.from(mt[2], 'base64');
    if (buf.length > 6 * 1024 * 1024) return json(res, 413, { error: 'Imagem muito grande (máx. 6 MB).' });
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${mt[1] === 'jpeg' ? 'jpg' : mt[1]}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return json(res, 201, { url: `/uploads/${name}` });
  }

  if (m === 'GET' && p === '/api/admin/backup') {
    return send(res, 200, JSON.stringify(db, null, 2), {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="escola-sabatina-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  }
  if (m === 'POST' && p === '/api/admin/restore') {
    const body = await readJson(req, 8 * 1024 * 1024);
    if (!body || !Array.isArray(body.lessons)) return json(res, 400, { error: 'Arquivo de backup inválido.' });
    const lessons = body.lessons.map((l) => cleanLesson(l, String(l.id || '').match(/^[\w-]{1,40}$/) ? l.id : crypto.randomUUID().slice(0, 8)));
    db = { lessons }; saveDb();
    return json(res, 200, { ok: true, count: lessons.length });
  }

  if (m === 'POST' && p === '/api/admin/password') {
    const body = await readJson(req, 10_000);
    if (!checkPassword(body.current)) return json(res, 401, { error: 'Senha atual incorreta.' });
    if (typeof body.next !== 'string' || body.next.length < 8) return json(res, 400, { error: 'A nova senha deve ter ao menos 8 caracteres.' });
    const salt = crypto.randomBytes(16).toString('hex');
    auth = { salt, hash: hashPw(body.next, salt), ver: (auth ? auth.ver : 0) + 1 };
    writeJsonAtomic(AUTH_FILE, auth);
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return json(res, 200, { ok: true }, { 'Set-Cookie': `es_admin=${encodeURIComponent(makeToken())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 30}${secure}` });
  }
  return json(res, 404, { error: 'Não encontrado.' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let p;
    try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Requisição inválida'); }

    if (p.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return json(res, 403, { error: 'Origem não permitida.' });
      }
      return await handleApi(req, res, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido');

    if (p.startsWith('/uploads/')) {
      const file = path.join(UPLOAD_DIR, path.basename(p));
      return serveFile(res, file, { 'Cache-Control': 'public, max-age=31536000, immutable' });
    }
    if (p === '/admin' || p === '/admin/') return serveFile(res, path.join(PUBLIC_DIR, 'admin.html'), { 'Cache-Control': 'no-store' });
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, p));
    if (!file.startsWith(PUBLIC_DIR + path.sep) || path.basename(file) === 'admin.html') return send(res, 404, 'Não encontrado');
    return serveFile(res, file, { 'Cache-Control': 'no-cache' });
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    return json(res, status, { error: status === 500 ? 'Erro interno.' : e.message });
  }
});

server.listen(PORT, () => {
  console.log(`Escola Sabatina – Jovens rodando em http://localhost:${PORT}  (painel: /admin)`);
  if (usingDefaultPassword()) console.warn(`⚠  Usando a senha padrão "${DEFAULT_PASSWORD}". Defina ADMIN_PASSWORD ou troque a senha no painel.`);
});
