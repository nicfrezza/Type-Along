// Firebase: login, progresso e vocabulário (sem interface; usado por index.html e profile.html)
import { firebaseConfig } from './firebase-config.js';

const enabled = !!firebaseConfig.apiKey && !/^COLE/.test(firebaseConfig.apiKey);
const subs = [];
let user = null, db, auth, F = {}, done;
export const ready = new Promise(r => (done = r));
export const TA = window.TA = {
  enabled, user: null, subscribe: f => subs.push(f),
  loadProgress: async () => null, saveProgress() {}, saveWord: async () => {},
  listProgress: async () => [], listWords: async () => [], deleteWord: async () => {},
  login: async () => {}, signup: async () => {}, google: async () => {}, logout: async () => {},
  errMsg: ex => ({
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/email-already-in-use': 'Já existe uma conta com esse e-mail.',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/popup-closed-by-user': 'Login cancelado.',
    'auth/unauthorized-domain': 'Domínio não autorizado no Firebase (Authentication → Configurações → Domínios autorizados).'
  }[ex.code] || `Não foi possível concluir (${ex.code || ex.message}).`)
};

if (!enabled) done();
else {
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [app, au, fs] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  F = { ...au, ...fs };
  const a = app.initializeApp(firebaseConfig);
  auth = au.getAuth(a); db = fs.getFirestore(a);

  au.onAuthStateChanged(auth, u => {
    user = TA.user = u;
    const b = document.getElementById('acct');
    if (b) b.textContent = u ? (u.displayName || u.email?.split('@')[0] || 'Perfil') : 'Entrar';
    subs.forEach(f => f(u));
    done();
  });

  const col = (n) => F.collection(db, 'users', user.uid, n);
  const arr = s => s.docs.map(d => ({ id: d.id, ...d.data() }));

  TA.login = (e, p) => F.signInWithEmailAndPassword(auth, e, p);
  TA.signup = (e, p) => F.createUserWithEmailAndPassword(auth, e, p);
  TA.google = () => F.signInWithPopup(auth, new F.GoogleAuthProvider());
  TA.logout = () => F.signOut(auth);

  TA.loadProgress = async id => {
    await ready; if (!user) return null;
    try { const s = await F.getDoc(F.doc(db, 'users', user.uid, 'progress', id)); return s.exists() ? s.data() : null; }
    catch { return null; }
  };
  TA.listProgress = async () => user ? arr(await F.getDocs(F.query(col('progress'), F.orderBy('updatedAt', 'desc')))) : [];
  TA.listWords = async () => user ? arr(await F.getDocs(F.query(col('words'), F.orderBy('createdAt', 'desc')))) : [];
  TA.deleteWord = id => F.deleteDoc(F.doc(db, 'users', user.uid, 'words', id));

  let pend = null, timer = null, warned = false, okShown = false;
  const note = m => window.toast?.(m);
  const flush = async () => {
    if (!pend || !user) return;
    const { id, data } = pend; pend = null;
    try {
      await F.setDoc(F.doc(db, 'users', user.uid, 'progress', id), { ...data, updatedAt: F.serverTimestamp() }, { merge: true });
      if (!okShown) { okShown = true; note('Progresso salvo na sua conta ✓'); }
    } catch (e) {
      console.warn('progresso não salvo', e);
      if (!warned) { warned = true; note('Não foi possível salvar o progresso: ' + (e.code || e.message)); }
    }
  };
  TA.saveProgress = (id, data, now) => {
    if (!user) { if (!warned) { warned = true; note('Entre na sua conta para salvar o progresso e as palavras.'); } return; }
    pend = { id, data }; clearTimeout(timer); timer = setTimeout(flush, now ? 0 : 1500); };
  addEventListener('pagehide', flush);

  TA.saveWord = w => F.setDoc(F.doc(db, 'users', user.uid, 'words', encodeURIComponent(w.word.toLowerCase()).slice(0, 200)),
    { ...w, createdAt: F.serverTimestamp() }, { merge: true });
}
