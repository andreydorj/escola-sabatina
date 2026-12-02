'use strict';
const DAYS = [
  { id: 'sabado', name: 'Sábado', short: 'Sáb', sub: 'Após o pôr do sol', js: 6 },
  { id: 'domingo', name: 'Domingo', short: 'Dom', js: 0 },
  { id: 'segunda', name: 'Segunda-feira', short: 'Seg', js: 1 },
  { id: 'terca', name: 'Terça-feira', short: 'Ter', js: 2 },
  { id: 'quarta', name: 'Quarta-feira', short: 'Qua', js: 3 },
  { id: 'quinta', name: 'Quinta-feira', short: 'Qui', js: 4 },
  { id: 'sexta', name: 'Sexta-feira', short: 'Sex', js: 5 },
];
const VIDEOS = [
  ['reavivados', 'Reavivados por Sua Palavra'],
  ['devocional', 'Devocional Jovem'],
  ['resumo', 'Resumo da Escola Sabatina'],
];
const ICON = {
  book: '<path d="M12 6.5C10.2 5 7.5 4.6 4 5v13c3.5-.4 6.2 0 8 1.5 1.8-1.5 4.5-1.9 8-1.5V5c-3.5-.4-6.2 0-8 1.5zM12 6.5v13"/>',
  text: '<path d="M5 6h14M5 11h14M5 16h9"/>',
  ask: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.2-2.5z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>',
  sun: '<path d="M4 17h16M7 17a5 5 0 0 1 10 0M12 6v3M5.6 9.6l1.8 1.8M18.4 9.6l-1.8 1.8"/>',
  empty: '<path d="M12 6.5C10.2 5 7.5 4.6 4 5v13c3.5-.4 6.2 0 8 1.5 1.8-1.5 4.5-1.9 8-1.5V5c-3.5-.4-6.2 0-8 1.5zM12 6.5v13"/>',
};
const svg = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'html') el.innerHTML = v; // só com SVG estático
    else if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

const $ = (id) => document.getElementById(id);
let lesson = null;
let lessonList = [];
let activeDay = null;

const fmt = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
function dayDate(i) {
  const [y, m, d] = lesson.start.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + i));
}
const todayId = () => (DAYS.find((d) => d.js === new Date().getDay()) || DAYS[0]).id;
const paragraphs = (t) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

async function api(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('Falha ao carregar');
  return r.json();
}

function renderHero() {
  const hero = $('hero');
  hero.replaceChildren();
  if (!lesson) return;
  const range = `${fmt(dayDate(0))} a ${fmt(dayDate(6))}`;
  const isCurrent = lessonList.some((l) => l.id === lesson.id && l.current);
  const row = h('div', { class: 'hero-row' },
    h('button', { class: 'btn', type: 'button', onclick: () => selectDay(todayId(), true) }, 'Estudar hoje'));
  if (lessonList.length > 1) {
    const sel = h('select', { class: 'sel', 'aria-label': 'Escolher lição' },
      lessonList.map((l) => h('option', { value: l.id, selected: l.id === lesson.id }, (l.current ? 'Atual · ' : '') + l.title)));
    sel.addEventListener('change', () => loadLesson(sel.value));
    row.append(sel);
  }
  hero.append(
    h('div', { class: 'eyebrow' }, isCurrent ? `Lição desta semana · ${range}` : `Lição anterior · ${range}`),
    h('h1', {}, lesson.title),
    lesson.subtitle ? h('p', { class: 'sub' }, lesson.subtitle) : null,
    row,
  );
}

function renderTabs() {
  const tabs = $('tabs');
  tabs.replaceChildren();
  DAYS.forEach((d, i) => {
    const t = h('button', { class: 'tab' + (d.id === todayId() ? ' today' : ''), role: 'tab', type: 'button', id: 'tab-' + d.id,
      'aria-selected': 'false', 'aria-controls': 'main' },
      h('b', {}, d.short), h('span', {}, fmt(dayDate(i))));
    t.addEventListener('click', () => selectDay(d.id, true));
    tabs.append(t);
  });
  $('daynav').hidden = false;
}

function card(icon, title, body) {
  return h('section', { class: 'card' }, h('h3', { html: svg(icon) + '<span></span>' }), body);
}
function titled(icon, title, body) {
  const c = card(icon, title, body);
  c.querySelector('h3 span').textContent = title;
  return c;
}
function verseBlock(v) {
  return h('blockquote', { class: 'verse' }, v.text ? paragraphs(v.text).map((p) => h('p', {}, p)) : null, v.ref ? h('cite', {}, v.ref) : null);
}
const hasVerse = (v) => v && (v.ref || v.text);
function questionList(list) {
  return h('ol', { class: 'qs' }, list.map((q) => h('li', {}, q)));
}
function videoBlock(label, v) {
  const safe = v.embed && v.embed.startsWith('https://www.youtube-nocookie.com/embed/');
  return h('div', { class: 'video' },
    h('h4', {}, label),
    safe ? h('div', { class: 'frame' }, h('iframe', {
      src: v.embed, title: label, loading: 'lazy', allowfullscreen: true,
      allow: 'accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share',
      referrerpolicy: 'strict-origin-when-cross-origin',
    })) : null,
    /^https:\/\//i.test(v.url) || /^[\w.-]+\.\w+\//.test(v.url)
      ? h('a', { class: 'yt', href: /^https?:\/\//i.test(v.url) ? v.url : 'https://' + v.url, target: '_blank', rel: 'noopener' }, 'Abrir no YouTube ↗') : null);
}

function renderDay(id) {
  const d = DAYS.find((x) => x.id === id);
  const i = DAYS.indexOf(d);
  const data = lesson.days[id];
  const main = $('main');
  main.replaceChildren();
  main.append(h('div', { class: 'dayhead' },
    h('h2', {}, d.name),
    h('p', {}, fmt(dayDate(i)) + (d.sub ? ' · ' + d.sub : ''))));

  let count = 0;
  const add = (el) => { main.append(el); count++; };

  if (id === 'sabado') {
    const s = lesson.saturday;
    if (s.comic) add(titled('image', 'Tirinha da semana', h('img', { class: 'comic', src: s.comic, alt: 'Tirinha da lição: ' + lesson.title, loading: 'lazy' })));
    if (hasVerse(s.openingVerse)) add(titled('book', 'Texto bíblico de abertura', verseBlock(s.openingVerse)));
    if (s.openingQuestions.length) add(titled('ask', 'Perguntas para reflexão · Abertura', questionList(s.openingQuestions)));
  }
  if (hasVerse(data.verse)) add(titled('book', 'Texto bíblico do dia', verseBlock(data.verse)));
  if (data.text) add(titled('text', 'Texto da lição', h('div', { class: 'prose' }, paragraphs(data.text).map((p) => h('p', {}, p)))));
  if (data.questions.length) add(titled('ask', 'Perguntas para reflexão', questionList(data.questions)));
  const vids = VIDEOS.filter(([k]) => data.videos[k]);
  if (vids.length) add(titled('play', 'Vídeos', h('div', {}, vids.map(([k, label]) => videoBlock(label, data.videos[k])))));

  if (!count) main.append(h('div', { class: 'empty', html: svg('empty') + '<p>O conteúdo deste dia ainda não foi publicado.</p>' }));
}

function selectDay(id, scroll) {
  activeDay = id;
  DAYS.forEach((d) => {
    const t = $('tab-' + d.id);
    t.setAttribute('aria-selected', String(d.id === id));
    if (d.id === id) t.scrollIntoView({ inline: 'center', block: 'nearest' });
  });
  renderDay(id);
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id + location.search);
  if (scroll) $('daynav').scrollIntoView({ block: 'start' });
}

async function loadLesson(id) {
  try {
    const data = await api(id ? '/api/lessons/' + id : '/api/current');
    lesson = data.lesson;
  } catch { lesson = null; }
  if (!lesson) {
    $('hero').replaceChildren();
    $('daynav').hidden = true;
    $('main').replaceChildren(h('div', { class: 'empty', html: svg('empty') + '<p>Nenhuma lição publicada ainda.<br>Volte em breve!</p>' }));
    return;
  }
  const url = new URL(location.href);
  if (id) url.searchParams.set('licao', id); else url.searchParams.delete('licao');
  history.replaceState(null, '', url.pathname + url.search + location.hash);
  renderHero();
  renderTabs();
  const fromHash = DAYS.find((d) => '#' + d.id === location.hash);
  selectDay(fromHash ? fromHash.id : todayId(), false);
}

(async function init() {
  try { lessonList = (await api('/api/lessons')).lessons; } catch { lessonList = []; }
  const wanted = new URLSearchParams(location.search).get('licao');
  await loadLesson(wanted && lessonList.some((l) => l.id === wanted) ? wanted : null);
  window.addEventListener('hashchange', () => {
    const d = DAYS.find((x) => '#' + x.id === location.hash);
    if (d && lesson && d.id !== activeDay) selectDay(d.id, false);
  });
})();
