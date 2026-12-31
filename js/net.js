import { FIREBASE_CONFIG, FIRESTORE_ROOT, isFirebaseReady } from './firebase-config.js?v=v11';
import { stripBinaryForCloud } from './data.js?v=v11';

const LOCAL_KEY = 'notes_board_v1_state';
let fb = null;
let fbPromise = null;
let lastInitErr = null;
let currentUser = null;
let authInitDone = false;

export function isCloudConfigured() {
  return isFirebaseReady();
}

export function getCloudProjectId() {
  return FIREBASE_CONFIG && FIREBASE_CONFIG.projectId ? String(FIREBASE_CONFIG.projectId) : '';
}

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

export function formatFirebaseError(err, fallback = '雲端操作失敗') {
  const code = String((err && err.code) || '').trim();
  const msg = String((err && err.message) || err || '').trim();
  const low = msg.toLowerCase();
  if (code === 'auth/unauthorized-domain') {
    const host = (typeof location !== 'undefined' && location.hostname) ? location.hostname : '目前網域';
    return { ok: false, code, reason: '網域未授權：請喺 Firebase 已授權網域加 ' + host };
  }
  if (code === 'auth/operation-not-allowed') {
    return { ok: false, code, reason: 'Firebase 未開啟 Google 登入（請去 Authentication 啟用）' };
  }
  if (code === 'auth/popup-blocked') {
    return { ok: false, code, reason: '瀏覽器封鎖彈窗，請允許彈窗或改用跳轉登入' };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return { ok: false, code, reason: '已取消 Google 登入視窗' };
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return { ok: false, code, reason: '此模式唔支援彈窗登入，請改用跳轉登入' };
  }
  if (code === 'auth/network-request-failed') {
    return { ok: false, code, reason: '網絡連線失敗，請檢查 Wi-Fi 或防火牆' };
  }
  if (code === 'permission-denied') {
    return { ok: false, code, reason: 'Firestore 權限被拒：請核對 notes_boards Rules 已發布' };
  }
  if (code === 'unavailable') {
    return { ok: false, code, reason: '雲端暫時無回應，筆記已存本機' };
  }
  if (low.includes('dynamically imported module') || low.includes('failed to fetch') || low.includes('load failed')) {
    return { ok: false, code: code || 'cdn-blocked', reason: '無法載入 Firebase SDK（請檢查網絡或停用廣告攔截）' };
  }
  const shortMsg = msg.slice(0, 72);
  return { ok: false, code: code || 'unknown', reason: fallback + (code ? ' [' + code + ']' : '') + (shortMsg ? '：' + shortMsg : '') };
}

function ensureFirebase() {
  if (!isFirebaseReady()) return Promise.resolve(null);
  if (fb) return Promise.resolve(fb);
  if (fbPromise) return fbPromise;
  fbPromise = Promise.all([
    import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js')
  ]).then(([appMod, authMod, fsMod]) => {
    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(FIREBASE_CONFIG);
    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);
    fb = { app, auth, db, authMod, fsMod };
    lastInitErr = null;
    return fb;
  }).catch((err) => {
    fbPromise = null;
    lastInitErr = err;
    throw err;
  });
  return fbPromise;
}

export function preloadFirebase() {
  return ensureFirebase().catch((err) => {
    lastInitErr = err;
    return null;
  });
}

export function initAuthState(onChange, onRedirectResult) {
  if (!isFirebaseReady() || authInitDone) return;
  authInitDone = true;
  ensureFirebase().then((mod) => {
    if (!mod) return;
    if (typeof mod.authMod.onAuthStateChanged === 'function') {
      mod.authMod.onAuthStateChanged(mod.auth, (user) => {
        currentUser = user || null;
        if (typeof onChange === 'function') onChange(currentUser);
      });
    }
    if (typeof mod.authMod.getRedirectResult === 'function') {
      mod.authMod.getRedirectResult(mod.auth).then((cred) => {
        if (cred && cred.user) {
          currentUser = cred.user;
          if (typeof onRedirectResult === 'function') onRedirectResult({ ok: true, user: currentUser });
        }
      }).catch((err) => {
        if (typeof onRedirectResult === 'function') onRedirectResult(formatFirebaseError(err, '跳轉登入失敗'));
      });
    }
  }).catch((err) => {
    lastInitErr = err;
  });
}

export async function signInGoogle() {
  if (!isFirebaseReady()) {
    return { ok: false, code: 'no-config', reason: '未填 Firebase 設定（離線模式）' };
  }
  let mod = fb;
  if (!mod) {
    try {
      mod = await ensureFirebase();
    } catch (err) {
      return formatFirebaseError(err, '無法載入 Google 登入模組');
    }
  }
  if (!mod) {
    return formatFirebaseError(lastInitErr || new Error('Firebase unavailable'), '無法載入 Google 登入模組');
  }
  try {
    const provider = new mod.authMod.GoogleAuthProvider();
    if (typeof provider.setCustomParameters === 'function') {
      provider.setCustomParameters({ prompt: 'select_account' });
    }
    const cred = await mod.authMod.signInWithPopup(mod.auth, provider);
    currentUser = cred.user;
    return { ok: true, user: currentUser };
  } catch (err) {
    return formatFirebaseError(err, 'Google 登入失敗');
  }
}

export async function signInGoogleRedirect() {
  if (!isFirebaseReady()) {
    return { ok: false, code: 'no-config', reason: '未填 Firebase 設定（離線模式）' };
  }
  try {
    const mod = fb || await ensureFirebase();
    if (!mod) return { ok: false, code: 'unavailable', reason: '無法載入 Google 登入模組' };
    const provider = new mod.authMod.GoogleAuthProvider();
    if (typeof provider.setCustomParameters === 'function') {
      provider.setCustomParameters({ prompt: 'select_account' });
    }
    await mod.authMod.signInWithRedirect(mod.auth, provider);
    return { ok: true, redirected: true };
  } catch (err) {
    return formatFirebaseError(err, '跳轉登入失敗');
  }
}

export async function signOutGoogle() {
  try {
    if (fb && fb.auth) await fb.authMod.signOut(fb.auth);
    currentUser = null;
    return { ok: true };
  } catch (err) {
    return formatFirebaseError(err, '登出失敗');
  }
}

export async function syncWithCloud(engine) {
  saveLocalState(engine.exportState());
  if (!isFirebaseReady()) {
    return { ok: false, localSaved: true, code: 'no-config', reason: '已本機儲存（離線模式）' };
  }
  if (!currentUser) {
    return { ok: false, localSaved: true, code: 'no-auth', reason: '已本機儲存（尚未登入）' };
  }
  try {
    const mod = fb || await ensureFirebase();
    if (!mod) return { ok: false, localSaved: true, code: 'unavailable', reason: '已本機儲存（雲端未就緒）' };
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
  } catch (err) {
    const res = formatFirebaseError(err, '雲端同步失敗（已存本機）');
    return { ok: false, localSaved: true, code: res.code, reason: res.reason };
  }
}
