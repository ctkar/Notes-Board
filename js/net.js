import { FIREBASE_CONFIG, FIRESTORE_ROOT, isFirebaseReady } from './firebase-config.js?v=v5';
import { stripBinaryForCloud } from './data.js?v=v5';

const LOCAL_KEY = 'notes_board_v1_state';
let fb = null;
let currentUser = null;

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    return true;
  } catch (_) {
    return false;
  }
}

export function getCurrentUser() {
  return currentUser;
}

async function ensureFirebase() {
  if (!isFirebaseReady()) return null;
  if (fb) return fb;
  const appMod = await import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js');
  const authMod = await import('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js');
  const fsMod = await import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js');
  const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(FIREBASE_CONFIG);
  const auth = authMod.getAuth(app);
  const db = fsMod.getFirestore(app);
  fb = { app, auth, db, authMod, fsMod };
  return fb;
}

export async function signInGoogle() {
  const mod = await ensureFirebase();
  if (!mod) return { ok: false, reason: "未填 Firebase 設定（離線模式）" };
  const provider = new mod.authMod.GoogleAuthProvider();
  const cred = await mod.authMod.signInWithPopup(mod.auth, provider);
  currentUser = cred.user;
  return { ok: true, user: currentUser };
}

export async function syncWithCloud(engine) {
  saveLocalState(engine.exportState());
  const mod = await ensureFirebase();
  if (!mod || !currentUser) return { ok: false, localSaved: true, reason: "已本機儲存" };
  const { collection, getDocs, doc, setDoc } = mod.fsMod;
  const colRef = collection(mod.db, FIRESTORE_ROOT, currentUser.uid, "boards");
  const snap = await getDocs(colRef);
  const remoteBoards = {};
  snap.forEach((d) => { remoteBoards[d.id] = d.data(); });
  const merged = engine.mergeRemoteState(remoteBoards);
  saveLocalState(merged);
  for (const [bid, board] of Object.entries(merged.boards)) {
    const safeBoard = stripBinaryForCloud(board);
    await setDoc(doc(colRef, bid), safeBoard, { merge: true });
  }
  return { ok: true, count: Object.keys(merged.boards).length };
}
