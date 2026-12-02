'use strict';
const DAYS = [
  ['sabado', 'Sábado (após o pôr do sol)', 'Sáb'], ['domingo', 'Domingo', 'Dom'], ['segunda', 'Segunda-feira', 'Seg'],
  ['terca', 'Terça-feira', 'Ter'], ['quarta', 'Quarta-feira', 'Qua'], ['quinta', 'Quinta-feira', 'Qui'], ['sexta', 'Sexta-feira', 'Sex'],
];
const VIDEOS = [['reavivados', 'Reavivados por Sua Palavra'], ['devocional', 'Devocional Jovem'], ['resumo', 'Resumo da Escola Sabatina']];
const app = document.getElementById('app');

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

async function api(method, url, body) {
  const r = await fetch(url, {
    method, credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await r.json(); } catch { /* sem corpo */ }
  if (r.status === 401 && url !== '/api/admin/login' && url !== '/api/admin/password') { showLogin('Sessão expirada. Entre novamente.'); throw new Error('auth'); }
  if (!r.ok) throw new Error(data.error || 'Erro inesperado.');
  return data;
}

/* mesma lógica do servidor, só para mostrar a pré-visualização/validação */
function ytValid(raw) {
  raw = (raw || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return /^[\w-]{11}$/.test(u.pathname.slice(1).split('/')[0]);
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') return /^[\w-]{11}$/.test(u.searchParams.get('v') || '') || !!u.searchParams.get('list');
      if (u.pathname === '/playlist') return !!u.searchParams.get('list');
      return /^\/(embed|shorts|live|v)\/[\w-]{11}/.test(u.pathname);
    }
  } catch { /* inválido */ }
  return false;
}

/* ---------- login ---------- */
function showLogin(message) {
  const err = h('div', { class: 'msg err', hidden: !message }, message || '');
  const pw = h('input', { class: 'in', type: 'password', autocomplete: 'current-password', required: true, autofocus: true });
  const form = h('form', { class: 'panel login' },
    h('h1', {}, 'Administração'),
    h('p', { class: 'hint', style: 'margin-bottom:18px' }, 'Escola Sabatina – Jovens'),
    err,
    h('label', { class: 'f' }, h('span', {}, 'Senha'), pw),
    h('button', { class: 'btn', type: 'submit', style: 'width:100%;justify-content:center' }, 'Entrar'),
    h('p', { class: 'hint', style: 'margin-top:14px;text-align:center' }, h('a', { href: '/' }, '← Voltar ao site')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/admin/login', { password: pw.value }); start(); }
    catch (ex) { err.hidden = false; err.textContent = ex.message; pw.select(); }
  });
  app.replaceChildren(form);
  pw.focus();
}

/* ---------- lista de lições ---------- */
let state = { lessons: [], currentId: null, defaultPassword: false };

async function start() {
  let me;
  try { me = await api('GET', '/api/admin/me'); } catch { return; }
  if (!me.admin) return showLogin();
  state.defaultPassword = me.defaultPassword;
  await showList();
}

async function showList(flash) {
  const data = await api('GET', '/api/admin/lessons');
  state.lessons = data.lessons; state.currentId = data.currentId;
  const box = h('div', {});
  if (flash) box.append(h('div', { class: 'msg ok' }, flash));
  if (state.defaultPassword) box.append(h('div', { class: 'msg warn' }, 'Você ainda está usando a senha padrão. Troque-a agora em “Senha”.'));

  const top = h('div', { class: 'top' },
    h('div', { class: 'brand' }, h('span', {}, 'Administração', h('small', {}, 'Escola Sabatina · Jovens'))),
    h('div', { class: 'row' },
      h('a', { class: 'btn ghost sm', href: '/', target: '_blank', rel: 'noopener' }, 'Ver site'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: showSettings }, 'Backup / Senha'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => { await api('POST', '/api/admin/logout', {}); showLogin(); } }, 'Sair')));

  const list = h('div', { class: 'panel' },
    h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('h2', { class: 'sec grow', style: 'margin:0' }, 'Lições'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => editLesson(null) }, '+ Nova lição')));
  if (!state.lessons.length) list.append(h('p', { class: 'hint' }, 'Nenhuma lição cadastrada. Clique em “Nova lição” para começar.'));
  state.lessons.forEach((l) => {
    list.append(h('div', { class: 'lesson-item' },
      h('div', { class: 't' }, h('b', {}, l.title), h('small', {}, 'Início: ' + l.start.split('-').reverse().join('/'))),
      state.currentId === l.id ? h('span', { class: 'badge gold' }, 'Atual') : null,
      h('span', { class: 'badge' }, l.published ? 'Publicada' : 'Rascunho'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => editLesson(l) }, 'Editar')));
  });
  box.append(top, list,
    h('p', { class: 'hint' }, 'A lição “Atual” é escolhida automaticamente: a publicada com a data de início mais recente que já chegou.'));
  app.replaceChildren(box);
  window.scrollTo(0, 0);
}

/* ---------- ajustes: backup e senha ---------- */
function showSettings() {
  const msg = h('div', { class: 'msg', hidden: true });
  const say = (t, ok) => { msg.hidden = false; msg.className = 'msg ' + (ok ? 'ok' : 'err'); msg.textContent = t; };
  const cur = h('input', { class: 'in', type: 'password', autocomplete: 'current-password' });
  const nxt = h('input', { class: 'in', type: 'password', autocomplete: 'new-password' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    if (!confirm('Restaurar este backup substitui TODAS as lições atuais. Continuar?')) { file.value = ''; return; }
    try { const r = await api('POST', '/api/admin/restore', JSON.parse(await f.text())); say(`Backup restaurado (${r.count} lições).`, true); }
    catch (e) { say(e.message || 'Arquivo inválido.', false); }
    file.value = '';
  });
  app.replaceChildren(h('div', {},
    h('div', { class: 'top' }, h('div', { class: 'brand' }, 'Backup e senha'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => showList() }, '← Voltar')),
    msg,
    h('div', { class: 'panel' },
      h('h2', { class: 'sec' }, 'Backup'),
      h('p', { class: 'hint', style: 'margin-bottom:12px' }, 'Baixe uma cópia de todas as lições. Guarde o arquivo: é o seu seguro caso a hospedagem perca os dados.'),
      h('div', { class: 'row' },
        h('a', { class: 'btn ghost sm', href: '/api/admin/backup' }, 'Baixar backup'),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => file.click() }, 'Restaurar backup'), file),
      h('p', { class: 'hint', style: 'margin-top:10px' }, 'Obs.: imagens de tirinhas enviadas ficam na pasta de dados do servidor e não entram no backup; tirinhas por link https continuam funcionando.')),
    h('div', { class: 'panel' },
      h('h2', { class: 'sec' }, 'Trocar senha'),
      h('label', { class: 'f' }, h('span', {}, 'Senha atual'), cur),
      h('label', { class: 'f' }, h('span', {}, 'Nova senha (mínimo 8 caracteres)'), nxt),
      h('button', { class: 'btn sm', type: 'button', onclick: async () => {
        try { await api('POST', '/api/admin/password', { current: cur.value, next: nxt.value }); state.defaultPassword = false; cur.value = nxt.value = ''; say('Senha alterada.', true); }
        catch (e) { say(e.message, false); }
      } }, 'Salvar nova senha'))));
}

/* ---------- editor de lição ---------- */
const emptyDay = () => ({ verse: { ref: '', text: '' }, text: '', questions: [], videos: { reavivados: '', devocional: '', resumo: '' } });
function newLesson() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7)); // próximo sábado
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const days = {}; DAYS.forEach(([id]) => { days[id] = emptyDay(); });
  return { title: '', subtitle: '', start: iso, published: false, saturday: { comic: '', openingVerse: { ref: '', text: '' }, openingQuestions: [] }, days };
}

function editLesson(existing) {
  const L = existing ? JSON.parse(JSON.stringify(existing)) : newLesson();
  let tab = 'geral';
  let dirty = false;
  const msg = h('div', { class: 'msg', hidden: true });
  const say = (t, ok) => { msg.hidden = false; msg.className = 'msg ' + (ok ? 'ok' : 'err'); msg.textContent = t; if (!ok) msg.scrollIntoView({ block: 'center' }); };
  const touch = () => { dirty = true; };

  const text = (label, get, set, o = {}) => {
    const el = h(o.rows ? 'textarea' : 'input', { class: 'in', type: o.rows ? null : (o.type || 'text'), rows: o.rows, placeholder: o.ph, value: get() });
    el.addEventListener('input', () => { set(el.value); touch(); o.after && o.after(el.value); });
    return h('label', { class: 'f' }, h('span', {}, label), el, o.hint ? h('div', { class: 'hint' }, o.hint) : null);
  };
  const qs = (label, get, set) => text(label, () => get().join('\n'), (v) => set(v.split('\n').map((s) => s.trim()).filter(Boolean)),
    { rows: 5, hint: 'Uma pergunta por linha.' });
  const verse = (label, v) => h('div', {}, h('h3', { class: 'eyebrow', style: 'margin:6px 0 10px' }, label),
    text('Referência', () => v.ref, (x) => { v.ref = x; }, { ph: 'Ex.: João 3:16' }),
    text('Texto', () => v.text, (x) => { v.text = x; }, { rows: 3 }));

  function video(day, key, label) {
    const stat = h('div', { class: 'vstat' });
    const show = (v) => { const ok = ytValid(v); stat.className = 'vstat ' + (ok === null ? '' : ok ? 'ok' : 'bad'); stat.textContent = ok === null ? '' : ok ? '✓ Link reconhecido' : '✗ Link do YouTube inválido'; };
    const f = text(label, () => day.videos[key], (x) => { day.videos[key] = x; }, { ph: 'https://www.youtube.com/watch?v=…', after: show });
    f.append(stat); show(day.videos[key]);
    return f;
  }

  function comicField() {
    const s = L.saturday;
    const wrap = h('div', {});
    const draw = () => {
      wrap.replaceChildren(h('h3', { class: 'eyebrow', style: 'margin:6px 0 10px' }, 'Tirinha da semana'));
      if (s.comic) wrap.append(h('img', { class: 'thumb', src: s.comic, alt: 'Tirinha' }));
      const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
      input.addEventListener('change', async () => {
        const f = input.files[0]; if (!f) return;
        try { const data = await shrink(f); const r = await api('POST', '/api/admin/upload', { data }); s.comic = r.url; touch(); draw(); }
        catch (e) { if (e.message !== 'auth') say(e.message, false); }
      });
      wrap.append(h('div', { class: 'row', style: 'margin-bottom:10px' },
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => input.click() }, s.comic ? 'Trocar imagem' : 'Enviar imagem'), input,
        s.comic ? h('button', { class: 'btn danger sm', type: 'button', onclick: () => { s.comic = ''; touch(); draw(); } }, 'Remover') : null));
      wrap.append(text('…ou link (https) da imagem', () => (s.comic.startsWith('https://') ? s.comic : ''), (x) => { s.comic = x.trim(); }, { ph: 'https://' }));
    };
    draw();
    return wrap;
  }

  const bar = h('div', { class: 'savebar' }, h('div', { class: 'row' },
    h('button', { class: 'btn', type: 'button', id: 'save', onclick: save }, 'Salvar'),
    h('button', { class: 'btn ghost', type: 'button', onclick: back }, 'Voltar'),
    existing ? h('span', { class: 'grow' }) : null,
    existing ? h('button', { class: 'btn danger sm', type: 'button', onclick: del }, 'Excluir lição') : null));

  function back() { if (dirty && !confirm('Há alterações não salvas. Sair mesmo assim?')) return; showList(); }
  async function del() {
    if (!confirm(`Excluir a lição “${L.title}”? Isso não pode ser desfeito.`)) return;
    try { await api('DELETE', '/api/admin/lessons/' + L.id); dirty = false; showList('Lição excluída.'); } catch (e) { if (e.message !== 'auth') say(e.message, false); }
  }
  async function save() {
    const btn = document.getElementById('save'); btn.disabled = true;
    try {
      const r = existing ? await api('PUT', '/api/admin/lessons/' + L.id, L) : await api('POST', '/api/admin/lessons', L);
      existing = r.lesson; L.id = r.lesson.id; dirty = false;
      say('Salvo! As alterações já estão no site' + (L.published ? '.' : ' (a lição é um rascunho: marque “Publicada” para exibir).'), true);
      render();
    } catch (e) { if (e.message !== 'auth') say(e.message, false); }
    btn.disabled = false;
  }

  const body = h('div', {});
  const tabs = h('div', { class: 'tabs', style: 'padding:0 0 12px' });
  function render() {
    tabs.replaceChildren(...[['geral', 'Geral'], ...DAYS.map(([id, , s]) => [id, s])].map(([id, name]) =>
      h('button', { class: 'tab', type: 'button', 'aria-selected': String(tab === id), onclick: () => { tab = id; render(); } }, h('b', {}, name))));
    body.replaceChildren();
    if (tab === 'geral') {
      body.append(h('div', { class: 'panel' },
        text('Título da lição', () => L.title, (v) => { L.title = v; }, { ph: 'Ex.: Lição 10 – A graça de Deus' }),
        text('Subtítulo (opcional)', () => L.subtitle, (v) => { L.subtitle = v; }),
        text('Início da lição (sábado)', () => L.start, (v) => { L.start = v; }, { type: 'date', hint: 'Define as datas de cada dia e quando a lição vira a “atual”.' }),
        h('label', { class: 'f', style: 'display:flex;gap:10px;align-items:center' },
          h('input', { type: 'checkbox', checked: L.published, onchange: (e) => { L.published = e.target.checked; touch(); } }),
          h('span', { style: 'margin:0' }, 'Publicada (visível no site)'))));
    } else {
      const [, name] = DAYS.find(([id]) => id === tab);
      const day = L.days[tab];
      const p = h('div', { class: 'panel' }, h('h2', { class: 'sec' }, name));
      if (tab === 'sabado') {
        p.append(comicField(), verse('Texto bíblico de abertura', L.saturday.openingVerse),
          qs('Perguntas para reflexão · Abertura', () => L.saturday.openingQuestions, (v) => { L.saturday.openingQuestions = v; }),
          h('hr', { style: 'border:0;border-top:1px solid var(--line);margin:18px 0' }));
      }
      p.append(verse('Texto bíblico do dia', day.verse),
        text('Texto da lição', () => day.text, (v) => { day.text = v; }, { rows: 10, hint: 'Deixe uma linha em branco entre os parágrafos.' }),
        qs('Perguntas para reflexão', () => day.questions, (v) => { day.questions = v; }),
        h('h3', { class: 'eyebrow', style: 'margin:6px 0 10px' }, 'Vídeos do YouTube'),
        ...VIDEOS.map(([k, label]) => video(day, k, label)));
      body.append(p);
    }
  }
  app.replaceChildren(h('div', {},
    h('div', { class: 'top' }, h('div', { class: 'brand' }, existing ? 'Editar lição' : 'Nova lição'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: back }, '← Voltar')),
    msg, tabs, body, bar));
  render();
  window.scrollTo(0, 0);
}

/* reduz fotos grandes antes de enviar */
function shrink(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Envie uma imagem PNG, JPG, WEBP ou GIF.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      if (file.type === 'image/gif') return resolve(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.88));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

start();
