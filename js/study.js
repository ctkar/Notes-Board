/* Notes-Board Study Engine: Offline FSRS-6, HC Queue, HQ&A, Sentence TTS & 60s Static Timer */
export const DAY_MS = 86400000;
export const DESIRED_RETENTION = 0.90;
export const DAILY_CAP_PER_BOARD = 15;
export const TTS_LANGS = Object.freeze(['zh-HK', 'zh-TW', 'en-US']);
export const TIMER_MODES = Object.freeze(['off', '15m', '25m', 'flow']);
export const FSRS6_W = Object.freeze([
  0.212, 1.2931, 2.3065, 8.2956,
  6.4133, 0.8334, 3.0194, 0.001,
  1.8722, 0.1666, 0.796, 1.4835,
  0.0614, 0.2629, 1.6483, 0.6014,
  1.8729, 0.5425, 0.0912, 0.0658,
  0.1542
]);

const DECAY = -FSRS6_W[20];
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

export function getLocalDayKey(now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

export function sanitizeSrsState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const s = Number(raw.s);
  const d = Number(raw.d);
  const due = Number(raw.due);
  const last = Number(raw.last);
  const reps = Number(raw.reps);
  const lapses = Number(raw.lapses);
  const lastGrade = Number(raw.lastGrade);
  const lastDay = typeof raw.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastDay) ? raw.lastDay : '';
  return {
    s: Number.isFinite(s) && s > 0 ? round4(clamp(s, 0.01, 36500)) : 0,
    d: Number.isFinite(d) && d > 0 ? round4(clamp(d, 1, 10)) : 0,
    due: Number.isFinite(due) && due > 0 ? Math.round(due) : 0,
    last: Number.isFinite(last) && last > 0 ? Math.round(last) : 0,
    reps: Number.isFinite(reps) && reps > 0 ? Math.floor(reps) : 0,
    lapses: Number.isFinite(lapses) && lapses > 0 ? Math.floor(lapses) : 0,
    hc: Boolean(raw.hc),
    lastGrade: (lastGrade === 1 || lastGrade === 3) ? lastGrade : 0,
    lastDay
  };
}

export function sanitizeStudyLog(raw) {
  if (!raw || typeof raw !== 'object') return { day: '', count: 0 };
  const day = typeof raw.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.day) ? raw.day : '';
  const count = Number(raw.count);
  return {
    day,
    count: day && Number.isFinite(count) && count > 0 ? Math.min(999, Math.floor(count)) : 0
  };
}

export function mergeStudyLog(localLog, remoteLog) {
  const a = sanitizeStudyLog(localLog);
  const b = sanitizeStudyLog(remoteLog);
  if (!a.day) return b;
  if (!b.day) return a;
  if (a.day === b.day) return { day: a.day, count: Math.max(a.count, b.count) };
  return b.day > a.day ? b : a;
}

export function sanitizeHqas(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < raw.length && out.length < 20; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const q = String(item.q || '').trim().slice(0, 160);
    const a = String(item.a || '').trim().slice(0, 600);
    if (!q && !a) continue;
    let id = String(item.id || '').trim().slice(0, 40);
    if (!id || seen.has(id)) id = 'hq_' + (i + 1);
    seen.add(id);
    out.push({ id, q, a });
  }
  return out;
}

export function initDifficulty(grade) {
  return clamp(FSRS6_W[4] - Math.exp(FSRS6_W[5] * (grade - 1)) + 1, 1, 10);
}

export function nextDifficulty(prevD, grade) {
  const d0Easy = initDifficulty(4);
  const delta = -FSRS6_W[6] * (grade - 3);
  const damped = delta <= 0 ? (prevD + delta) : (prevD + delta * (10 - prevD) / 9);
  return clamp(FSRS6_W[7] * d0Easy + (1 - FSRS6_W[7]) * damped, 1, 10);
}

export function fsrsRetrievability(elapsedDays, stability) {
  if (!Number.isFinite(stability) || stability <= 0) return 0;
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) return 1;
  return Math.pow(1 + FACTOR * (elapsedDays / stability), DECAY);
}

export function fsrsIntervalDays(stability, retention = DESIRED_RETENTION) {
  if (!Number.isFinite(stability) || stability <= 0) return 1;
  const r = clamp(Number(retention) || DESIRED_RETENTION, 0.7, 0.97);
  return Math.max(1, Math.round((stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1)));
}

export function reviewNodeFsrs(prevSrs, grade, opts = {}) {
  const g = grade === 1 ? 1 : 3;
  const now = Number.isFinite(opts.now) ? Math.round(opts.now) : Date.now();
  const retention = Number.isFinite(opts.retention) ? opts.retention : DESIRED_RETENTION;
  const today = getLocalDayKey(now);
  const prev = sanitizeSrsState(prevSrs);
  let s = 0;
  let d = 0;
  let reps = 0;
  let lapses = 0;
  if (!prev || !prev.reps || prev.s <= 0) {
    s = FSRS6_W[g - 1];
    d = initDifficulty(g);
    reps = 1;
    lapses = g === 1 ? 1 : 0;
  } else {
    const elapsedDays = Math.max(0, (now - (prev.last || now)) / DAY_MS);
    const sameDay = prev.lastDay === today || elapsedDays < 1;
    d = nextDifficulty(prev.d || initDifficulty(3), g);
    if (sameDay) {
      let sInc = Math.exp(FSRS6_W[17] * (g - 3 + FSRS6_W[18])) * Math.pow(Math.max(0.01, prev.s), -FSRS6_W[19]);
      if (g === 3 && sInc < 1) sInc = 1;
      s = clamp(prev.s * sInc, 0.01, 36500);
    } else {
      const r = fsrsRetrievability(elapsedDays, prev.s);
      if (g === 3) {
        const mult = Math.exp(FSRS6_W[8]) * (11 - d) * Math.pow(prev.s, -FSRS6_W[9]) * (Math.exp(FSRS6_W[10] * (1 - r)) - 1) + 1;
        s = clamp(prev.s * Math.max(1, mult), 0.01, 36500);
      } else {
        const sf = FSRS6_W[11] * Math.pow(d, -FSRS6_W[12]) * (Math.pow(prev.s + 1, FSRS6_W[13]) - 1) * Math.exp(FSRS6_W[14] * (1 - r));
        const sMin = prev.s / Math.exp(FSRS6_W[17] * FSRS6_W[18]);
        s = clamp(Math.min(sf, prev.s, sMin > 0.01 ? sMin : prev.s), 0.01, 36500);
      }
    }
    reps = prev.reps + 1;
    lapses = prev.lapses + (g === 1 ? 1 : 0);
  }
  const hc = g === 1 ? (opts.hc !== undefined ? Boolean(opts.hc) : Boolean(prev && prev.hc)) : false;
  const intervalDays = g === 1 ? 0 : fsrsIntervalDays(s, retention);
  const due = g === 1 ? (now + 10 * 60 * 1000) : (now + intervalDays * DAY_MS);
  const suggestedMastery = g === 1 ? 'red' : (s >= 7 ? 'green' : 'yellow');
  return {
    srs: {
      s: round4(s),
      d: round4(d),
      due,
      last: now,
      reps,
      lapses,
      hc,
      lastGrade: g,
      lastDay: today
    },
    intervalDays,
    suggestedMastery
  };
}

export function buildStudyQueue(board, opts = {}) {
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const cap = Number.isFinite(opts.cap) && opts.cap > 0 ? Math.floor(opts.cap) : DAILY_CAP_PER_BOARD;
  const today = getLocalDayKey(now);
  const log = sanitizeStudyLog(board && board.studyLog);
  const doneToday = log.day === today ? log.count : 0;
  const remaining = Math.max(0, cap - doneToday);
  const nodes = Object.values((board && board.nodes) || {}).filter((n) => n && !n.deletedAt);
  const scoped = opts.frameId ? nodes.filter((n) => n.frameId === opts.frameId) : nodes;
  const eligible = [];
  for (const n of scoped) {
    const srs = sanitizeSrsState(n.srs);
    const isHc = Boolean(srs && srs.hc);
    const isDue = !srs || !srs.due || srs.due <= now;
    const isRed = n.mastery === 'red';
    if (!opts.includeAll && !isHc && !isDue && !isRed) continue;
    let rank = 4;
    if (isHc) rank = 0;
    else if (srs && srs.lastGrade === 1 && srs.due <= now) rank = 1;
    else if (isRed) rank = 2;
    else if (srs && srs.due <= now) rank = 3;
    const rScore = srs && srs.s > 0 ? fsrsRetrievability(Math.max(0, (now - (srs.last || now)) / DAY_MS), srs.s) : 0.5;
    eligible.push({ node: n, rank, rScore, updatedAt: Number(n.updatedAt) || 0 });
  }
  eligible.sort((a, b) => a.rank - b.rank || a.rScore - b.rScore || a.updatedAt - b.updatedAt);
  const queue = opts.ignoreCap ? eligible.map((x) => x.node) : eligible.slice(0, remaining).map((x) => x.node);
  return {
    today,
    doneToday,
    cap,
    remaining,
    totalEligible: eligible.length,
    queue
  };
}

export function splitSpeechSentences(rawText, opts = {}) {
  let text = String(rawText || '');
  const lang = TTS_LANGS.includes(opts.lang) ? opts.lang : 'zh-HK';
  if (opts.maskCloze) {
    text = text.replace(/\{\{[^}]+\}\}/g, lang === 'en-US' ? ' blank ' : ' 空格 ');
  } else {
    text = text.replace(/\{\{([^}]+)\}\}/g, '$1');
  }
  text = text.replace(/^\s*[-*]\s+/gm, '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  const maxLen = Number.isFinite(opts.maxLen) ? Math.max(16, opts.maxLen) : (lang === 'en-US' ? 120 : 52);
  const tokens = text.split(/([。！？；.!?;]+|\n+)/);
  const rawSentences = [];
  let cur = '';
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (!tk) continue;
    if (/^([。！？；.!?;]+|\n+)$/.test(tk)) {
      cur = (cur + tk).trim();
      if (cur) rawSentences.push(cur);
      cur = '';
    } else {
      if (cur) rawSentences.push(cur);
      cur = tk.trim();
    }
  }
  if (cur) rawSentences.push(cur);
  const chunks = [];
  for (const s of rawSentences) {
    let clean = s.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    while (clean.length > maxLen) {
      let cut = -1;
      for (let idx = maxLen; idx >= Math.floor(maxLen * 0.45); idx--) {
        if (/[，,、：:\s]/.test(clean[idx])) { cut = idx + 1; break; }
      }
      if (cut === -1) cut = maxLen;
      const head = clean.slice(0, cut).trim();
      if (head) chunks.push(head);
      clean = clean.slice(cut).trim();
    }
    if (clean) chunks.push(clean);
  }
  return chunks;
}

export function createSpeechQueue(win = (typeof window !== "undefined" ? window : null)) {
  let sessionId = 0;
  let speaking = false;
  const hasSpeech = () => Boolean(win && win.speechSynthesis && typeof win.SpeechSynthesisUtterance === "function");
  const stop = (onState) => {
    sessionId++;
    speaking = false;
    if (hasSpeech()) {
      try { win.speechSynthesis.cancel(); } catch (_) {}
    }
    if (onState) onState({ speaking: false, index: -1, total: 0 });
  };
  const speak = (text, opts = {}) => {
    const lang = TTS_LANGS.includes(opts.lang) ? opts.lang : 'zh-HK';
    const chunks = splitSpeechSentences(text, { lang, maskCloze: Boolean(opts.maskCloze) });
    stop();
    if (!chunks.length || !hasSpeech()) {
      if (opts.onState) opts.onState({ speaking: false, index: -1, total: 0, unsupported: !hasSpeech() });
      return { ok: false, count: chunks.length, unsupported: !hasSpeech() };
    }
    const mySession = ++sessionId;
    const rate = Number.isFinite(opts.rate) ? clamp(opts.rate, 0.7, 1.3) : 0.96;
    speaking = true;
    let idx = 0;
    const runNext = () => {
      if (mySession !== sessionId) return;
      if (idx >= chunks.length) {
        speaking = false;
        if (opts.onState) opts.onState({ speaking: false, index: chunks.length, total: chunks.length });
        return;
      }
      const utter = new win.SpeechSynthesisUtterance(chunks[idx]);
      utter.lang = lang;
      utter.rate = rate;
      const curIdx = idx;
      utter.onstart = () => {
        if (mySession === sessionId && opts.onState) opts.onState({ speaking: true, index: curIdx, total: chunks.length });
      };
      utter.onend = () => {
        if (mySession !== sessionId) return;
        idx++;
        runNext();
      };
      utter.onerror = () => {
        if (mySession !== sessionId) return;
        idx++;
        runNext();
      };
      try { win.speechSynthesis.speak(utter); } catch (_) { stop(opts.onState); }
    };
    runNext();
    return { ok: true, count: chunks.length, unsupported: false };
  };
  return { speak, stop, isSpeaking: () => speaking, isSupported: hasSpeech };
}

export function createStaticStudyTimer(opts = {}) {
  const nowFn = typeof opts.nowFn === "function" ? opts.nowFn : () => Date.now();
  const setIntFn = typeof opts.setIntervalFn === "function" ? opts.setIntervalFn : (fn, ms) => setInterval(fn, ms);
  const clrIntFn = typeof opts.clearIntervalFn === "function" ? opts.clearIntervalFn : (id) => clearInterval(id);
  const onChange = typeof opts.onChange === "function" ? opts.onChange : null;
  let mode = 'off';
  let running = false;
  let startedAt = 0;
  let elapsedMin = 0;
  let done = false;
  let timerId = 0;
  const getTarget = () => (mode === "15m" ? 15 : mode === "25m" ? 25 : 0);
  const snapshot = () => {
    const target = getTarget();
    const liveMin = running ? elapsedMin + Math.max(0, Math.floor((nowFn() - startedAt) / 60000)) : elapsedMin;
    let label = "計時";
    if (mode !== "off") {
      if (done) label = "夠鐘唞下";
      else if (target > 0) label = Math.max(0, target - liveMin) + "m";
      else label = "+" + liveMin + "m";
    }
    return { mode, running, done, elapsedMin: liveMin, targetMin: target, label };
  };
  const clearTick = () => {
    if (timerId) { clrIntFn(timerId); timerId = 0; }
  };
  const emit = () => { if (onChange) onChange(snapshot()); };
  const tick = () => {
    if (!running) return snapshot();
    const snap = snapshot();
    if (snap.targetMin > 0 && snap.elapsedMin >= snap.targetMin) {
      elapsedMin = snap.targetMin;
      running = false;
      done = true;
      clearTick();
    }
    emit();
    return snapshot();
  };
  const start = (nextMode = mode) => {
    mode = TIMER_MODES.includes(nextMode) ? nextMode : 'off';
    clearTick();
    done = false;
    elapsedMin = 0;
    if (mode === "off") { running = false; emit(); return snapshot(); }
    startedAt = nowFn();
    running = true;
    timerId = setIntFn(tick, 60000);
    emit();
    return snapshot();
  };
  const pause = () => {
    if (!running) return snapshot();
    elapsedMin += Math.max(0, Math.floor((nowFn() - startedAt) / 60000));
    running = false;
    clearTick();
    emit();
    return snapshot();
  };
  const resume = () => {
    if (running || mode === "off" || done) return snapshot();
    startedAt = nowFn();
    running = true;
    timerId = setIntFn(tick, 60000);
    emit();
    return snapshot();
  };
  const reset = () => {
    clearTick();
    running = false;
    done = false;
    elapsedMin = 0;
    emit();
    return snapshot();
  };
  return { start, pause, resume, reset, tick, snapshot };
}
