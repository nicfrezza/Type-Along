import { TA, ready } from './account.js';

const $ = id => document.getElementById(id), app = $('app');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const thumb = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;
const pct = p => p.done ? 100 : p.total ? Math.round(100 * (p.idx || 0) / p.total) : 0;
const acc = p => (p.good + p.bad) ? Math.round(100 * p.good / (p.good + p.bad)) : null;
const wpm = p => p.activeMs > 6000 ? Math.round(p.good / 5 / (p.activeMs / 60000)) : null;
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); };

let prog = [], words = [], mode = 'login', err = '', q = '', titles = {};

function authView() {
  const login = mode === 'login';
  app.innerHTML = `<section class="auth">
    <div class="pitch"><h1>Aprenda idiomas digitando</h1>
      <ul><li>Continue cada vídeo de onde parou</li><li>Salve palavras com contexto e tradução</li><li>Acompanhe sua velocidade e precisão</li></ul></div>
    <form class="card form" id="af">
      <h2>${login ? 'Entrar' : 'Criar conta'}</h2>
      <button type="button" class="btn google wide" data-act="google"><b class="g">G</b>Continuar com Google</button>
      <div class="or">ou</div>
      <label>E-mail<input type="email" id="em" required autocomplete="email"></label>
      <label>Senha<input type="password" id="pw" required minlength="6" autocomplete="${login ? 'current-password' : 'new-password'}"></label>
      <p class="err" role="alert">${esc(err)}</p>
      <button class="btn primary wide">${login ? 'Entrar' : 'Criar conta'}</button>
      <p class="swap">${login ? 'Não tem conta?' : 'Já tem conta?'} <a href="#" data-act="swap">${login ? 'Criar conta' : 'Entrar'}</a></p>
    </form></section>`;
}

const vcard = (p, cls = '') => {
  const a = acc(p), w = wpm(p);
  return `<article class="card vcard ${cls}"><a class="thumb" href="/?v=${esc(p.id)}&lang=${esc(p.lang || '')}"><img src="${thumb(p.id)}" alt="" loading="lazy"><span class="pill">${pct(p)}%</span></a>
    <div class="vbody"><h3>${esc(p.title || p.id)}</h3><div class="bar"><i style="width:${pct(p)}%"></i></div>
    <p>${p.done ? 'Concluído' : `Frase ${(p.idx || 0) + 1} de ${p.total || '?'}`}${a != null ? ` · ${a}% precisão` : ''}${w ? ` · ${w} WPM` : ''}</p>
    <div><a class="btn ${p.done ? '' : 'primary'}" href="/?v=${esc(p.id)}&lang=${esc(p.lang || '')}">${p.done ? 'Refazer' : 'Continuar'}</a></div></div></article>`;
};

const wcard = w => {
  const ctx = esc(w.context).replace(new RegExp(escRe(esc(w.word)), 'i'), m => `<mark>${m}</mark>`);
  return `<article class="card wcard"><div class="wtop"><b>${esc(w.word)}</b>${w.lang ? `<span class="tag">${esc(w.lang)}</span>` : ''}</div>
    ${w.tr ? `<p class="wtr">${esc(w.tr)}</p>` : ''}
    ${w.context ? `<blockquote>${ctx}${w.contextTr ? `<br><small>${esc(w.contextTr)}</small>` : ''}</blockquote>` : ''}
    <div class="wfoot">${w.videoId ? `<img src="${thumb(w.videoId)}" alt=""><span>${esc(titles[w.videoId] || '')}</span>` : '<span></span>'}
    <button type="button" data-act="delw" data-id="${esc(w.id)}">Remover</button></div></article>`;
};

const empty = (t, link, label) => `<div class="card empty">${t}<br><a class="btn primary" href="${link}">${label}</a></div>`;

function wordsList() {
  const f = q.trim().toLowerCase();
  const l = words.filter(w => !f || (w.word + ' ' + (w.tr || '') + ' ' + (w.context || '')).toLowerCase().includes(f));
  $('wlist').innerHTML = l.length ? l.map(wcard).join('') : '<p class="muted">Nenhuma palavra encontrada.</p>';
}

function dash() {
  const u = TA.user, name = u.displayName || u.email.split('@')[0], tab = location.hash.slice(1) || 'overview';
  const g = prog.reduce((s, p) => s + (p.good || 0), 0), b = prog.reduce((s, p) => s + (p.bad || 0), 0);
  const phrases = prog.reduce((s, p) => s + (p.done ? p.total || 0 : p.idx || 0), 0);
  const ws = prog.map(wpm).filter(Boolean), avgW = ws.length ? Math.round(ws.reduce((a, c) => a + c, 0) / ws.length) : 0;
  const feat = prog.find(p => !p.done);
  let main = '';
  if (tab === 'videos') main = prog.length ? `<div class="grid">${prog.map(p => vcard(p)).join('')}</div>` : empty('Nenhum vídeo ainda.', '/', 'Começar a praticar');
  else if (tab === 'words') main = words.length ? `<div class="tools"><input type="search" id="wq" placeholder="Buscar palavra, tradução ou frase" value="${esc(q)}"><button type="button" data-act="csv">Exportar CSV</button></div><div class="grid" id="wlist"></div>` : empty('Dê dois cliques numa palavra durante a prática para salvá-la aqui.', '/', 'Praticar agora');
  else {
    main = (feat ? `<div class="sec"><h2>Continue de onde parou</h2></div>${vcard(feat, 'feat')}` : '') +
      (prog.length ? `<div class="sec"><h2>Vídeos recentes</h2><a href="#videos">Ver todos →</a></div><div class="grid">${prog.filter(p => p !== feat).slice(0, 3).map(p => vcard(p)).join('')}</div>`
        : empty('Seu progresso aparece aqui assim que você começar um vídeo.', '/', 'Começar a praticar')) +
      (words.length ? `<div class="sec"><h2>Palavras recentes</h2><a href="#words">Ver todas →</a></div><div class="grid">${words.slice(0, 6).map(wcard).join('')}</div>` : '');
  }
  app.innerHTML = `<div class="hero"><div class="av">${esc(name[0].toUpperCase())}</div><div class="sp"><h1>${esc(name)}</h1><span class="muted">${esc(u.email || '')}</span></div><button type="button" data-act="out">Sair</button></div>
    <div class="kpis"><div class="card kpi"><b>${prog.length}</b><span>vídeos</span></div><div class="card kpi"><b>${phrases}</b><span>frases digitadas</span></div>
    <div class="card kpi"><b>${g + b ? Math.round(100 * g / (g + b)) + '%' : '—'}</b><span>precisão média${avgW ? ` · ${avgW} WPM` : ''}</span></div><div class="card kpi"><b>${words.length}</b><span>palavras salvas</span></div></div>
    <nav class="tabs"><a href="#" class="${tab === 'overview' ? 'on' : ''}">Visão geral</a><a href="#videos" class="${tab === 'videos' ? 'on' : ''}">Vídeos</a><a href="#words" class="${tab === 'words' ? 'on' : ''}">Palavras</a></nav>${main}`;
  if ($('wlist')) wordsList();
}

async function render() {
  if (!TA.enabled) { app.innerHTML = '<div class="card empty">As contas ainda não estão configuradas.<br>Preencha <code>public/firebase-config.js</code> (passo a passo no README).</div>'; return; }
  if (!TA.user) return authView();
  app.innerHTML = '<p class="muted">Carregando…</p>';
  try {
    [prog, words] = await Promise.all([TA.listProgress(), TA.listWords()]);
    titles = Object.fromEntries(prog.map(p => [p.id, p.title]));
    dash();
  } catch (ex) { app.innerHTML = `<div class="card empty">Não foi possível carregar seus dados (${esc(ex.code || ex.message)}).<br>Confira se as regras do Firestore foram publicadas (README).</div>`; }
}

app.addEventListener('submit', async e => {
  e.preventDefault(); err = '';
  try { await (mode === 'login' ? TA.login : TA.signup)($('em').value.trim(), $('pw').value); }
  catch (ex) { err = TA.errMsg(ex); authView(); }
});
app.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'swap') { e.preventDefault(); mode = mode === 'login' ? 'signup' : 'login'; err = ''; authView(); }
  else if (act === 'google') { try { await TA.google(); } catch (ex) { err = TA.errMsg(ex); authView(); } }
  else if (act === 'out') await TA.logout();
  else if (act === 'delw') { await TA.deleteWord(b.dataset.id); words = words.filter(w => w.id !== b.dataset.id); toast('Palavra removida'); dash(); }
  else if (act === 'csv') {
    const qt = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + words.map(w => [w.word, w.tr, w.context].map(qt).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'palavras.csv'; a.click();
  }
});
app.addEventListener('input', e => { if (e.target.id === 'wq') { q = e.target.value; wordsList(); } });
addEventListener('hashchange', () => TA.user && dash());

await ready;
TA.subscribe(() => render());
render();
