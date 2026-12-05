// Conta, progresso e vocabulário (Firebase Auth + Firestore)
import { firebaseConfig } from './firebase-config.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const enabled = !!firebaseConfig.apiKey && !/^COLE/.test(firebaseConfig.apiKey);
const TA = window.TA = { enabled, user: null,
  loadProgress: async () => null, saveProgress() {}, saveWord: async () => {} };

let tab = 'prog', err = '', user = null, db, auth, F = {};

function openDialog() { render(); $('prof').showModal(); }
$('acct').onclick = openDialog;
$('pclose').onclick = () => $('prof').close();

const MSG = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/popup-closed-by-user': 'Login cancelado.',
  'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase (Authentication → Configurações → Domínios autorizados).'
};

if (enabled) {
  const v = '10.14.1', base = `https://www.gstatic.com/firebasejs/${v}/`;
  const [app, au, fs] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  F = { ...au, ...fs };
  const a = app.initializeApp(firebaseConfig);
  auth = au.getAuth(a); db = fs.getFirestore(a);

  au.onAuthStateChanged(auth, u => {
    user = TA.user = u;
    $('acct').textContent = u ? (u.displayName || u.email?.split('@')[0] || 'Perfil') : 'Entrar';
    if ($('prof').open) render();
  });

  TA.loadProgress = async id => {
    if (!user) return null;
    try { const s = await F.getDoc(F.doc(db, 'users', user.uid, 'progress', id)); return s.exists() ? s.data() : null; }
    catch { return null; }
  };

  let pend = null, timer = null;
  const flush = async () => {
    if (!pend || !user) return;
    const { id, data } = pend; pend = null;
    try { await F.setDoc(F.doc(db, 'users', user.uid, 'progress', id), { ...data, updatedAt: F.serverTimestamp() }, { merge: true }); }
    catch (e) { console.warn('progresso não salvo', e); }
  };
  TA.saveProgress = (id, data, now) => {
    if (!user) return;
    pend = { id, data }; clearTimeout(timer); timer = setTimeout(flush, now ? 0 : 1500);
  };
  addEventListener('pagehide', flush);

  TA.saveWord = async w => {
    const key = encodeURIComponent(w.word.toLowerCase()).slice(0, 200);
    await F.setDoc(F.doc(db, 'users', user.uid, 'words', key), { ...w, createdAt: F.serverTimestamp() }, { merge: true });
  };
}

async function render() {
  const body = $('pbody');
  if (!enabled) {
    $('ptitle').textContent = 'Conta';
    body.innerHTML = '<p>As contas ainda não estão configuradas. Crie um projeto no Firebase, ative <b>Authentication</b> (E-mail/senha e Google) e <b>Firestore</b>, e cole a configuração em <code>public/firebase-config.js</code>. O passo a passo está no README.</p>';
    return;
  }
  if (!user) {
    $('ptitle').textContent = 'Entrar ou criar conta';
    body.innerHTML = `<input type="email" id="em" placeholder="E-mail" autocomplete="email">
      <input type="password" id="pw" placeholder="Senha (mín. 6 caracteres)" autocomplete="current-password">
      <div class="btns"><button type="button" class="go" data-act="login">Entrar</button>
      <button type="button" data-act="signup">Criar conta</button>
      <button type="button" data-act="google">Entrar com Google</button></div>
      <p class="perr" id="perr">${esc(err)}</p>
      <p class="hint" style="font-size:14px">Com uma conta, o site guarda onde você parou em cada vídeo e as palavras que você salvar.</p>`;
    return;
  }
  $('ptitle').textContent = user.displayName || user.email;
  body.innerHTML = `<div class="tabs"><button type="button" data-act="tab" data-t="prog" class="${tab === 'prog' ? 'on' : ''}">Progresso</button>
    <button type="button" data-act="tab" data-t="words" class="${tab === 'words' ? 'on' : ''}">Palavras</button>
    <button type="button" data-act="out" style="margin-left:auto">Sair</button></div><div id="plist">Carregando…</div>`;
  const list = $('plist');
  try {
    if (tab === 'prog') {
      const s = await F.getDocs(F.query(F.collection(db, 'users', user.uid, 'progress'), F.orderBy('updatedAt', 'desc')));
      list.innerHTML = s.empty ? '<p class="hint">Nenhum vídeo ainda. Seu progresso aparece aqui.</p>' : s.docs.map(d => {
        const p = d.data(), pct = p.done ? 100 : p.total ? Math.round(100 * (p.idx || 0) / p.total) : 0;
        return `<div class="item"><div><b>${esc(p.title || d.id)}</b><small>${p.done ? 'Concluído' : pct + '% · frase ' + ((p.idx || 0) + 1) + ' de ' + (p.total || '?')}${p.good ? ' · ' + Math.round(100 * p.good / ((p.good + p.bad) || 1)) + '% de precisão' : ''}</small></div>
          <button type="button" data-act="resume" data-id="${esc(d.id)}" data-lang="${esc(p.lang || '')}">${p.done ? 'Refazer' : 'Continuar'}</button></div>`;
      }).join('');
    } else {
      const s = await F.getDocs(F.query(F.collection(db, 'users', user.uid, 'words'), F.orderBy('createdAt', 'desc')));
      list.innerHTML = (s.empty ? '<p class="hint">Dê dois cliques numa palavra durante a digitação para salvá-la aqui.</p>'
        : '<div class="btns"><button type="button" data-act="csv">Exportar CSV</button></div>') + s.docs.map(d => {
        const w = d.data();
        return `<div class="item"><div><b>${esc(w.word)}</b>${w.tr ? ' — ' + esc(w.tr) : ''}<small>${esc(w.context)}</small>${w.contextTr ? `<small>${esc(w.contextTr)}</small>` : ''}</div>
          <button type="button" data-act="delw" data-id="${esc(d.id)}">Remover</button></div>`;
      }).join('');
      list.dataset.rows = JSON.stringify(s.docs.map(d => { const w = d.data(); return [w.word, w.tr || '', w.context || '']; }));
    }
  } catch (e) { list.innerHTML = '<p class="perr">Não foi possível carregar. Confira as regras do Firestore (README).</p>'; }
}

$('pbody').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, em = $('em')?.value.trim(), pw = $('pw')?.value;
  try {
    err = '';
    if (act === 'login') await F.signInWithEmailAndPassword(auth, em, pw);
    else if (act === 'signup') await F.createUserWithEmailAndPassword(auth, em, pw);
    else if (act === 'google') await F.signInWithPopup(auth, new F.GoogleAuthProvider());
    else if (act === 'out') await F.signOut(auth);
    else if (act === 'tab') { tab = b.dataset.t; render(); }
    else if (act === 'delw') { await F.deleteDoc(F.doc(db, 'users', user.uid, 'words', b.dataset.id)); render(); }
    else if (act === 'resume') {
      $('url').value = 'https://youtu.be/' + b.dataset.id;
      if ([...$('lang').options].some(o => o.value === b.dataset.lang)) $('lang').value = b.dataset.lang;
      $('prof').close(); $('f').requestSubmit();
    } else if (act === 'csv') {
      const rows = JSON.parse($('plist').dataset.rows || '[]');
      const q = s => '"' + String(s).replace(/"/g, '""') + '"';
      const csv = '\uFEFF' + rows.map(r => r.map(q).join(',')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = 'palavras.csv'; a.click();
    }
  } catch (ex) {
    err = MSG[ex.code] || 'Não foi possível concluir (' + (ex.code || ex.message) + ').';
    if ($('perr')) $('perr').textContent = err;
  }
});
