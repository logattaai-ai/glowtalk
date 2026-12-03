import { PHRASES, SCENARIOS, SHADOW } from './data.js';
import { capability, inArtifact, withTimeout } from './env.js';

const STATE_KEY = 'glowtalk_state';
const DEVICE_KEY = 'glowtalk_device';
const UNSYNCED_KEY = 'glowtalk_unsynced';
const DOC_LIMIT = 240 * 1024;
const DAY_MS = 86400000;
const MAX_RECORDING = 5 * 1024 * 1024;
export const BACKUP_LIMIT = 80 * 1024 * 1024;
const MODEL_IDS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const MILESTONES = [1, 30, 60, 90];
const warnings = new Set();
let saveTimer;
let audioDatabase;

export function dateKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, i) => String(part).padStart(i === 0 ? 4 : 2, '0')).join('-');
}

export function shiftDate(key, days) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

export function cardId(en) {
  const normalized = en.normalize('NFKC').replace(/[‘’]/g, "'").toLowerCase()
    .replace(/[.!?]+$/, '').trim().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (const character of normalized) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  }
  return 'c-' + (hash >>> 0).toString(16).padStart(8, '0');
}

export const STANDARD_CARDS = PHRASES.map(([cat, en, ja]) => ({
  id: cardId(en), cat, en, ja, src: 'standard',
}));
export const SHADOW_CARDS = SHADOW.map(([cat, en, ja]) => ({ id: cardId(en), cat, en, ja }));

export function curriculum(dayNo) {
  const phase = Math.floor((dayNo - 1) / 30);
  const cat = ['daily', 'beauty', 'salon'][phase];
  const offset = (dayNo - 1) % 30;
  const scenarios = SCENARIOS.filter(item => item.cat === cat);
  const shadows = SHADOW_CARDS.filter(item => item.cat === cat);
  const finalPractice = [0, 3, 5, 7, 9, 11];
  return {
    cat, dayNo, week: Math.ceil(dayNo / 7),
    scenario: scenarios[offset < 24 ? Math.floor(offset / 2) : finalPractice[offset - 24]],
    mode: offset < 24 ? ['script', 'japanese'][offset % 2] : 'audio',
    shadows: Array.from({ length: 5 }, (_, i) => shadows[(offset * 5 + i) % shadows.length]),
  };
}

function newDay(date, dayNo) {
  return { date, dayNo, shadow: [], talk: false, review: [], ai: 0, done: false };
}

function freshState(date = dateKey()) {
  return {
    v: 1, createdAt: date, streak: 0, bestStreak: 0, lastStudy: null,
    curDay: 1, daysDone: {}, day: newDay(date, 1), log: {}, attempts: [], srs: {},
    weak: {}, myPhrases: [], aiHist: [], benchmarks: [], shadowAudio: {},
    settings: { name: '', voice: '', speed: 1, autoSpeak: true, showJa: true, newLimit: 10 },
  };
}

function freshDevice(date = dateKey()) {
  return { theme: 'auto', ai: {
    key: '', model: MODEL_IDS[0], limit: 100,
    usage: { date, calls: 0, inTok: 0, outTok: 0, models: {} },
  } };
}

function warn(message) {
  if (warnings.has(message)) return;
  warnings.add(message);
  window.dispatchEvent(new Event('glowtalk-warning'));
}

function unwarn(message) {
  if (warnings.delete(message)) window.dispatchEvent(new Event('glowtalk-warning'));
}

export function storageWarnings() {
  return [...warnings];
}

function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    if (!inArtifact) warn('ブラウザの保存データを読み込めません。保存できない場合は、この画面を閉じると変更が失われます。');
    return null;
  }
}

function writeLocal(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function hydrate(saved, date) {
  const defaults = freshState(date);
  const merged = { ...defaults, ...saved,
    settings: { ...defaults.settings, ...saved?.settings },
    day: { ...newDay(date, saved?.curDay || 1), ...saved?.day },
  };
  for (const [key, value] of Object.entries(defaults)) {
    const stored = merged[key];
    if (stored === undefined || (value !== null && (stored === null || Array.isArray(stored) !== Array.isArray(value)
      || typeof stored !== typeof value))) merged[key] = value;
  }
  if (!Number.isInteger(merged.curDay) || merged.curDay < 1 || merged.curDay > 90) merged.curDay = 1;
  merged.day.dayNo = merged.curDay;
  if (!Array.isArray(merged.day.shadow)) merged.day.shadow = [];
  if (!Array.isArray(merged.day.review)) merged.day.review = [];
  merged.attempts = merged.attempts.slice(-500);
  merged.aiHist = merged.aiHist.slice(-30);
  return merged;
}

const savedDevice = readLocal(DEVICE_KEY);
const defaultDevice = freshDevice();
export const device = {
  theme: savedDevice?.theme ?? defaultDevice.theme,
  ai: { ...defaultDevice.ai, ...savedDevice?.ai,
    usage: { ...defaultDevice.ai.usage, ...savedDevice?.ai?.usage } },
};
export const state = hydrate(readLocal(STATE_KEY), dateKey());

export function flush() {
  clearTimeout(saveTimer);
  if (!writeLocal(DEVICE_KEY, device) && !inArtifact) warn('APIキーやテーマなど、このブラウザの設定を保存できません。');
  if (!writeLocal(STATE_KEY, state) && !inArtifact) {
    warn('ブラウザに保存されません。画面を閉じる前に、設定からバックアップを書き出してください。');
  }
  if (remote && remoteBehind(remote)) {
    writeLocal(UNSYNCED_KEY, { base: remote.seen });
    queueRemote();
  }
}

export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}

window.addEventListener('pagehide', () => {
  flush();
  pushRemote();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    flush();
    pushRemote();
  } else {
    refreshRemote();
  }
});

// ---- claude.ai 版：Claude アカウント（db）への保存 ----
// 学習データ（会話履歴以外）は data/users/<id>/state に 1 件、
// AI 会話は 1 会話 1 件で data/users/<id>/state/conversations/<会話id> に保存する。

const WRITER = newId();
const REMOTE_OFF = 'この表示ではClaudeアカウントに保存できません。学習の記録はこの端末のブラウザにだけ保存されます。';
const REMOTE_LOAD = 'Claudeアカウントの学習データを読み込めませんでした。この端末に残っている内容で表示しています（この状態での変更はアカウントに保存されません）。ページを開き直すと、もう一度読み込みます。';
const REMOTE_RETRY = 'Claudeアカウントへの保存に失敗しました。次に記録が変わったときに、もう一度保存します。';
const REMOTE_FULL = 'Claudeアカウントに保存できる容量を超えました。不要なマイフレーズを減らすか、設定からバックアップをコピーしてください。';
const REMOTE_GONE = 'Claudeアカウントへの保存が使えなくなりました。学習の記録はこの端末のブラウザにだけ保存されます。';
let remote = null;
let remoteTimer;
let pumping = false;
let pumpAgain = false;
let lastAt = 0;

const mainJson = () => {
  const { aiHist, ...rest } = state;
  return JSON.stringify(rest);
};
// この端末の記録に、まだアカウントへ保存していない変更があるか。
const remoteBehind = target => mainJson() !== target.main || state.aiHist.length !== target.conversations.size
  || state.aiHist.some(item => target.conversations.get(item.id) !== JSON.stringify(item));
const bytes = text => text.length * 3 <= DOC_LIMIT ? text.length : new TextEncoder().encode(text).length;
const plain = value => JSON.parse(JSON.stringify(value));

function queueRemote(delay = 1500) {
  if (!remote) return;
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(pushRemote, delay);
}

async function pushRemote() {
  clearTimeout(remoteTimer);
  const target = remote;
  if (!target) return;
  if (pumping) {
    pumpAgain = true;
    return;
  }
  pumping = true;
  try {
    do {
      pumpAgain = false;
      const main = mainJson();
      if (main !== target.main) {
        if (bytes(main) > DOC_LIMIT) throw { code: 'too_large' };
        const savedAt = new Date().toISOString();
        await withTimeout(target.mainRef.set({ app: 'GlowTalk', v: 1, writer: WRITER, savedAt, state: JSON.parse(main) }), 20000);
        target.main = main;
        target.seen = savedAt;
      }
      const keep = new Set();
      for (const conversation of state.aiHist) {
        keep.add(conversation.id);
        const json = JSON.stringify(conversation);
        if (target.conversations.get(conversation.id) === json || bytes(json) > DOC_LIMIT) continue;
        lastAt = Math.max(Date.now(), lastAt + 1);
        await withTimeout(target.collection.doc(conversation.id).set({ v: 1, at: lastAt, conversation: JSON.parse(json) }), 20000);
        target.conversations.set(conversation.id, json);
      }
      for (const id of [...target.conversations.keys()]) {
        if (keep.has(id)) continue;
        await withTimeout(target.collection.doc(id).delete(), 20000);
        target.conversations.delete(id);
      }
    } while (pumpAgain && remote === target);
    target.retried = false;
    unwarn(REMOTE_RETRY);
    unwarn(REMOTE_FULL);
    if (remote === target && !pumpAgain) writeLocal(UNSYNCED_KEY, null);
  } catch (error) {
    remoteFailed(error, target);
  } finally {
    pumping = false;
  }
}

function remoteFailed(error, target) {
  const code = error?.code;
  if (['revoked', 'not_granted', 'capability_disabled', 'capability_removed'].includes(code)) {
    if (remote === target) remote = null;
    warn(REMOTE_GONE);
  } else if (['quota_exceeded', 'too_large', 'invalid_argument'].includes(code)) {
    warn(REMOTE_FULL);
  } else if (!target.retried) {
    target.retried = true;
    queueRemote(2000 + Math.random() * 2000);
  } else {
    warn(REMOTE_RETRY);
  }
}

async function readRemote(target) {
  const [snap, list] = await withTimeout(Promise.all([target.mainRef.get(), target.collection.get()]), 10000);
  const data = snap.exists ? snap.data() : null;
  const conversations = list.docs.map(doc => doc.data())
    .filter(item => item?.conversation && typeof item.conversation.id === 'string' && Array.isArray(item.conversation.turns))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  return {
    savedAt: typeof data?.savedAt === 'string' ? data.savedAt : null,
    state: data?.state && typeof data.state === 'object' && !Array.isArray(data.state) ? plain(data.state) : null,
    conversations: conversations.map(item => plain(item.conversation)),
    lastAt: conversations.reduce((max, item) => Math.max(max, Number(item.at) || 0), 0),
  };
}

function useRemote(target, loaded) {
  replaceState(hydrate({ ...loaded.state, aiHist: loaded.conversations }, dateKey()));
  target.main = mainJson();
  target.conversations = new Map(loaded.conversations.map(item => [item.id, JSON.stringify(item)]));
  target.seen = loaded.savedAt;
  lastAt = Math.max(lastAt, loaded.lastAt);
}

async function connectRemote() {
  const [db, user] = await Promise.all([capability('db'), capability('user')]);
  const uid = user ? await user.id().catch(() => null) : null;
  if (!db || !uid) {
    warn(REMOTE_OFF);
    return;
  }
  const mainRef = db.doc('data/users/' + uid + '/state');
  const target = {
    mainRef, collection: mainRef.collection('conversations'),
    main: null, conversations: new Map(), seen: null, retried: false,
  };
  let loaded;
  try {
    loaded = await readRemote(target);
  } catch {
    warn(REMOTE_LOAD);
    return;
  }
  const unsynced = readLocal(UNSYNCED_KEY);
  const localNewer = readLocal(STATE_KEY) && unsynced && unsynced.base === loaded.savedAt;
  if (loaded.state && !localNewer) {
    useRemote(target, loaded);
  } else {
    // アカウントにまだ記録がない（または、この端末の変更がまだ届いていない）。
    target.conversations = new Map(loaded.conversations.map(item => [item.id, JSON.stringify(item)]));
    target.seen = loaded.savedAt;
    lastAt = Math.max(lastAt, loaded.lastAt);
  }
  remote = target;
  syncDay();
  queueRemote(0);
}

let refreshing = false;
async function refreshRemote() {
  const target = remote;
  if (!target || refreshing || pumping) return;
  refreshing = true;
  try {
    const loaded = await readRemote(target);
    // 別の端末で保存された新しい記録があり、この端末に未保存の変更がなければ読み込む。
    if (remote !== target || pumping || !loaded.state || loaded.savedAt === target.seen
      || mainJson() !== target.main) return;
    clearTimeout(saveTimer);
    clearTimeout(remoteTimer);
    useRemote(target, loaded);
    writeLocal(STATE_KEY, state);
    syncDay();
    window.dispatchEvent(new Event('glowtalk-remote'));
  } catch {
    // 次に画面へ戻ったときに、もう一度確認する。
  } finally {
    refreshing = false;
  }
}

export const ready = inArtifact ? connectRemote().catch(() => warn(REMOTE_LOAD)) : Promise.resolve();

export function syncDay(date = dateKey()) {
  if (date !== state.day.date) {
    const finishedOn = state.daysDone[state.curDay];
    if (date > state.day.date && finishedOn && finishedOn < date && state.curDay < 90) state.curDay++;
    state.day = newDay(date, state.curDay);
    save();
  }
  if (date !== device.ai.usage.date) {
    device.ai.usage = freshDevice(date).ai.usage;
    save();
  }
  completeDay();
}

export function advanceDay(date = dateKey()) {
  syncDay(date);
  if (!state.day.done || state.curDay === 90) return false;
  state.curDay++;
  state.day = newDay(date, state.curDay);
  completeDay();
  save();
  return true;
}

export function allCards() {
  const cards = new Map(STANDARD_CARDS.map(card => [card.id, card]));
  for (const item of state.myPhrases) {
    const original = cards.get(item.id);
    cards.set(item.id, { ...original, ...item, ja: item.ja || original?.ja || '', mine: true,
      ai: item.src === 'ai' || Boolean(item.ai), own: item.src === 'mine' || Boolean(item.own),
      standard: original?.src === 'standard' });
  }
  for (const [id, item] of Object.entries(state.weak)) {
    cards.set(id, { ...item, ...cards.get(id), id, weak: true });
  }
  return [...cards.values()];
}

const isStandardOnly = card => card.src === 'standard' && !card.weak;

function remainingNewStandard(cards, date) {
  const introduced = cards.filter(card => {
    const repetition = state.srs[card.id];
    return repetition?.first === date && (repetition.firstStandard ?? isStandardOnly(card));
  }).length;
  return Math.max(0, state.settings.newLimit - introduced);
}

export function dueCards(deck = 'all', date = dateKey(), activeCat = curriculum(state.curDay).cat) {
  const cards = allCards();
  const known = [];
  const unseenWeak = [];
  const unseenAdded = [];
  const unseenStandard = [];
  for (const card of cards) {
    if (deck === 'standard' && card.src !== 'standard' && !card.standard) continue;
    if (deck === 'weak' && !card.weak) continue;
    if (deck === 'mine' && !card.own) continue;
    if (deck === 'ai' && !card.ai) continue;
    const repetition = state.srs[card.id];
    if (repetition) {
      if (repetition.due <= date) known.push(card);
    } else if (card.weak) {
      unseenWeak.push(card);
    } else if (isStandardOnly(card)) {
      unseenStandard.push(card);
    } else {
      unseenAdded.push(card);
    }
  }
  unseenStandard.sort((a, b) => Number(b.cat === activeCat) - Number(a.cat === activeCat));
  known.sort((a, b) => state.srs[a.id].due.localeCompare(state.srs[b.id].due));
  return [...known, ...unseenWeak, ...unseenAdded, ...unseenStandard.slice(0, remainingNewStandard(cards, date))];
}

export function reviewGoal() {
  if (state.day.done) return state.day.reviewTarget ?? Math.min(10, state.day.review.length);
  const unique = new Set(state.day.review);
  for (const card of dueCards('all', state.day.date)) unique.add(card.id);
  return Math.min(10, unique.size);
}

function completeDay() {
  if (state.day.done) return;
  if (state.day.shadow.length >= 5 && state.day.talk && state.day.review.length >= reviewGoal()) {
    state.day.reviewTarget = reviewGoal();
    state.day.done = true;
    state.daysDone[state.curDay] ||= state.day.date;
    save();
  }
}

function logFor(date) {
  return state.log[date] ||= {
    shadow: 0, shadowScoreSum: 0, shadowScored: 0, talk: [], review: 0, ai: 0, sec: 0, xp: 0, speech: 0,
  };
}

function studied(date) {
  if (state.lastStudy && date <= state.lastStudy) return;
  state.streak = state.lastStudy && shiftDate(state.lastStudy, 1) === date ? state.streak + 1 : 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  state.lastStudy = date;
}

export function currentStreak(date = dateKey()) {
  if (!state.lastStudy || date > shiftDate(state.lastStudy, 1)) return 0;
  return state.streak;
}

export function addStudyTime(seconds, date = dateKey()) {
  if (seconds < 1) return;
  const entry = logFor(date);
  entry.sec += seconds;
  save();
}

export function record(type, result = {}, dayNo = state.curDay, date = dateKey()) {
  syncDay(date);
  const entry = logFor(date);
  if (type === 'shadow') {
    entry.shadow++;
    if (result.score !== null && result.score !== undefined) {
      entry.shadowScoreSum += result.score;
      entry.shadowScored = (entry.shadowScored || 0) + 1;
    }
    if (!state.day.shadow.includes(result.id)) state.day.shadow.push(result.id);
  }
  if (type === 'talk') {
    const scenario = SCENARIOS.find(item => item.id === result.id);
    entry.talk.push(scenario?.title || 'ロールプレイ');
    state.day.talk = true;
  }
  if (type === 'review') {
    entry.review++;
    if (!state.day.review.includes(result.id)) state.day.review.push(result.id);
  }
  if (type === 'ai') {
    entry.ai++;
    state.day.ai++;
  }
  entry.speech = (entry.speech || 0) + (result.speech || 0);
  entry.xp++;
  state.attempts.push({ type, date, dayNo, ...result });
  state.attempts = state.attempts.slice(-500);
  studied(date);
  completeDay();
  save();
}

export function putWeak(en, ja, src, cat) {
  const id = cardId(en);
  state.weak[id] ||= { en, ja, src, addedAt: dateKey(), cat };
  save();
  return id;
}

export function removeWeak(id) {
  delete state.weak[id];
  completeDay();
  save();
}

export function addPhrase(en, ja, src = 'mine') {
  en = en.trim();
  ja = ja.trim();
  if (!en || en.length > 2000 || ja.length > 2000) return false;
  const id = cardId(en);
  const old = state.myPhrases.find(card => card.id === id);
  if (old) {
    old.ja ||= ja;
    old.ai ||= src === 'ai';
    old.own ||= src === 'mine';
  } else {
    state.myPhrases.push({ id, en, ja, src, ai: src === 'ai', own: src === 'mine' });
  }
  save();
  return true;
}

export function grade(card, rating, dayNo, speech = 0, date = dateKey()) {
  const previous = state.srs[card.id];
  const firstStandard = isStandardOnly(card);
  if (!previous && firstStandard && !remainingNewStandard(allCards(), date)) return false;
  const item = previous || {
    ease: 2.3, interval: 0, reps: 0, lapses: 0, due: date, last: date, first: date, firstStandard,
  };
  if (rating === 'again') {
    item.ease = Math.max(1.3, Math.round((item.ease - 0.2) * 100) / 100);
    item.interval = 0;
    item.lapses++;
  } else {
    if (rating === 'hard') {
      item.ease = Math.max(1.3, Math.round((item.ease - 0.05) * 100) / 100);
      item.interval = Math.max(1, Math.ceil(item.interval * 1.2));
    } else {
      item.ease = Math.min(3.5, Math.round((item.ease + 0.05) * 100) / 100);
      item.interval = item.interval > 0 ? Math.max(3, Math.round(item.interval * item.ease)) : 3;
    }
    item.interval = Math.min(180, item.interval);
    item.reps++;
  }
  item.last = date;
  item.due = shiftDate(date, item.interval);
  state.srs[card.id] = item;
  record('review', { id: card.id, rating, speech }, dayNo, date);
  return true;
}

export function saveHistory(conversation) {
  state.aiHist = [...state.aiHist.filter(item => item.id !== conversation.id), structuredClone(conversation)].slice(-30);
  save();
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
}

function openAudio() {
  if (!audioDatabase) audioDatabase = new Promise((resolve, reject) => {
    const request = indexedDB.open('glowtalk_audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('audio');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(new Error('録音の保存領域を開けません。'));
  }).catch(error => {
    audioDatabase = null;
    throw error;
  });
  return audioDatabase;
}

async function audioWrite(apply) {
  try {
    const db = await openAudio();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('audio', 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
      apply(transaction.objectStore('audio'));
    });
  } catch {
    if (!inArtifact) warn('録音をブラウザに保存できません。録音の保存領域や空き容量を確認してください。');
    throw new Error('録音を保存できませんでした。');
  }
}

export async function putAudio(key, blob) {
  if (blob.size === 0) throw new Error('録音データが空でした。');
  if (blob.size > MAX_RECORDING) throw new Error('録音は1件5MBまで保存できます。');
  await audioWrite(store => store.put(blob, key));
}

export async function getAudio(key) {
  try {
    const db = await openAudio();
    return await new Promise((resolve, reject) => {
      const request = db.transaction('audio').objectStore('audio').get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    if (!inArtifact) warn('録音を読み込めません。学習の記録は引き続き確認できます。');
    return null;
  }
}

function audioKeys(data) {
  return new Set([...Object.values(data.shadowAudio), ...data.benchmarks.map(item => item.audioKey)]);
}

export async function exportBackup(includeAudio) {
  const snapshot = structuredClone(state);
  const audio = [];
  let encodedSize = 0;
  if (includeAudio) {
    for (const key of audioKeys(snapshot)) {
      const blob = await getAudio(key);
      if (!blob || blob.size > MAX_RECORDING) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 16384) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
      }
      const data = btoa(binary);
      encodedSize += data.length;
      if (encodedSize > BACKUP_LIMIT) throw new Error('バックアップが80MBを超えました。録音を含めずに書き出してください。');
      audio.push({ key, mime: blob.type, data });
    }
  }
  const contents = new Blob([JSON.stringify({ app: 'GlowTalk', v: 1, state: snapshot, audio })],
    { type: 'application/json' });
  if (contents.size > BACKUP_LIMIT) throw new Error('バックアップが80MBを超えました。');
  return contents;
}

// 録音を含まないバックアップ（コピー用）。クリック直後に同期的に作る。
export function backupText() {
  return JSON.stringify({ app: 'GlowTalk', v: 1, state, audio: [] });
}

const has = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min = 0, max = 1e8) => Number.isInteger(value) && value >= min && value <= max;
const finite = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const string = (value, max = 2000) => typeof value === 'string' && value.length <= max;
const boolean = value => typeof value === 'boolean';
const array = (value, max, check) => Array.isArray(value) && value.length <= max && value.every(check);
const enumeration = (...values) => value => values.includes(value);
const date = value => {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const time = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+time) && time.toISOString().slice(0, 10) === value;
};
const id = value => typeof value === 'string' && /^[a-z0-9-]{1,90}$/.test(value);
const cid = value => typeof value === 'string' && /^c-[0-9a-f]{8}$/.test(value);
const dayNo = value => integer(value, 1, 90);
const cat = enumeration('daily', 'beauty', 'salon');
const rating = enumeration('again', 'hard', 'easy');
const score = value => value === null || integer(value, 0, 100);
const strings = (value, max) => array(value, max, item => string(item));
const optional = check => value => value === undefined || check(value);
const shape = (value, fields) => object(value)
  && Object.keys(value).every(key => has(fields, key))
  && Object.entries(fields).every(([key, check]) => check(has(value, key) ? value[key] : undefined));
const dictionary = (value, max, keyCheck, check) => object(value)
  && Object.keys(value).length <= max && Object.entries(value).every(([key, item]) => keyCheck(key) && check(item));

const aiText = value => string(value, 8000);

function validReview(value) {
  return shape(value, {
    scores: scores => shape(scores, Object.fromEntries(
      ['fluency', 'grammar', 'vocabulary', 'communication'].map(key => [key, item => integer(item, 1, 5)]))),
    summary_ja: aiText, good_ja: item => array(item, 20, aiText),
    fixes: item => array(item, 30, fix => shape(fix, { you: aiText, better: aiText, why_ja: aiText })),
    phrases: item => array(item, 20, phrase => shape(phrase, { en: aiText, ja: aiText })),
  });
}

function validTurn(value) {
  return shape(value, {
    reply: aiText, reply_ja: aiText, feedback: item => shape(item, { better: aiText, note_ja: aiText }),
    hints: item => array(item, 4, aiText), end: boolean,
  });
}

function validHistory(value) {
  return shape(value, {
    id, date, dayNo, title: string, role: id, level: id, custom: string,
    turns: item => array(item, 30, turn => shape(turn, { user: string, ai: validTurn })),
    review: item => item === null || validReview(item),
  });
}

function validAttempt(value) {
  if (!object(value)) return false;
  const base = { type: enumeration('shadow', 'talk', 'review', 'ai'), date, dayNo, speech: optional(integer) };
  switch (value.type) {
    case 'shadow':
      return shape(value, { ...base, id: cid, score });
    case 'talk':
      return shape(value, { ...base, id, score });
    case 'review':
      return shape(value, { ...base, id: cid, rating });
    case 'ai':
      return shape(value, { ...base, id });
    default:
      return false;
  }
}

function validateState(input) {
  if (!object(input) || input.v !== 1) return false;
  const checks = {
    v: value => value === 1, createdAt: date, streak: integer, bestStreak: integer,
    lastStudy: value => value === null || date(value), curDay: dayNo,
    daysDone: value => dictionary(value, 90, key => /^[1-9]\d?$/.test(key) && dayNo(Number(key)), date),
    day: value => shape(value, {
      date, dayNo, shadow: item => array(item, 120, cid), talk: boolean,
      review: item => array(item, 12000, cid), ai: integer, done: boolean,
      reviewTarget: optional(value => integer(value, 0, 10)),
    }),
    log: value => dictionary(value, 40000, date, item => shape(item, {
      shadow: integer, shadowScoreSum: integer, shadowScored: optional(integer), talk: titles => strings(titles, 5000),
      review: integer, ai: integer, sec: integer, xp: integer, speech: optional(integer),
    })),
    attempts: value => array(value, 500, validAttempt),
    srs: value => dictionary(value, 12000, cid, item => shape(item, {
      ease: number => finite(number, 1.3, 3.5), interval: number => integer(number, 0, 180),
      reps: integer, lapses: integer, due: date, last: date, first: optional(date), firstStandard: optional(boolean),
    })),
    weak: value => dictionary(value, 12000, cid, item => shape(item, {
      en: string, ja: string, src: enumeration('shadow', 'talk'), addedAt: date, cat,
    })),
    myPhrases: value => array(value, 12000, item => shape(item, {
      id: cid, en: string, ja: string, src: enumeration('mine', 'ai'), ai: optional(boolean), own: optional(boolean),
    })),
    aiHist: value => array(value, 30, validHistory),
    benchmarks: value => array(value, 2000, item => shape(item, {
      id, label: number => MILESTONES.includes(number), dayNo, date, audioKey: id,
      cat,
    })),
    shadowAudio: optional(value => dictionary(value, 120, cid, id)),
    settings: value => shape(value, {
      name: item => string(item, 60), voice: item => string(item, 300), speed: item => finite(item, 0.5, 1.5),
      autoSpeak: boolean, showJa: boolean, newLimit: item => integer(item, 0, 100),
    }),
  };
  return shape(input, checks) && input.day.dayNo === input.curDay && input.streak <= input.bestStreak
    && new Set(input.day.shadow).size === input.day.shadow.length
    && new Set(input.day.review).size === input.day.review.length
    && new Set(input.myPhrases.map(card => card.id)).size === input.myPhrases.length
    && input.myPhrases.every(card => cardId(card.en) === card.id)
    && Object.entries(input.weak).every(([key, card]) => cardId(card.en) === key);
}

function replaceState(replacement) {
  clearTimeout(saveTimer);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, replacement);
}

function applyState(replacement) {
  replaceState(replacement);
  syncDay();
  flush();
}

export function validateBackup(contents) {
  let backup;
  try {
    backup = JSON.parse(contents);
    if (!shape(backup, { app: value => value === 'GlowTalk', v: value => value === 1,
      state: validateState, audio: value => Array.isArray(value) && value.length <= 2120 })) throw new Error();
    const replacement = hydrate(backup.state, dateKey());
    const allowed = audioKeys(replacement);
    const audio = new Map();
    for (const item of backup.audio) {
      const mime = value => typeof value === 'string'
        && /^(?:|audio\/(?:webm|mp4|ogg|wav|mpeg|aac|x-m4a|3gpp)(?:;\s*codecs=[a-z0-9., "'-]+)?)$/i.test(value);
      if (!shape(item, { key: id, mime, data: value => string(value, Math.ceil(MAX_RECORDING / 3) * 4) })
        || !allowed.has(item.key) || audio.has(item.key)
        || !item.data || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.data)) throw new Error();
      const bytes = Uint8Array.from(atob(item.data), char => char.charCodeAt(0));
      if (bytes.length > MAX_RECORDING) throw new Error();
      audio.set(item.key, new Blob([bytes], { type: item.mime }));
    }
    return { replacement, audio };
  } catch {
    throw new Error('GlowTalkのバックアップ形式に合わないか、保存できる範囲を超えています。データは変更されていません。');
  }
}

export async function importBackup({ replacement, audio }) {
  // claude.ai 版は録音を扱えないため、録音データは読み込まない。
  if (!inArtifact && (audio.size || audioKeys(state).size)) {
    await audioWrite(store => {
      store.clear();
      for (const [key, blob] of audio) store.put(blob, key);
    });
  }
  applyState(replacement);
}

export async function erase() {
  try {
    if (audioKeys(state).size || globalThis.indexedDB) await audioWrite(store => store.clear());
  } catch (error) {
    if (!inArtifact) throw error;
  }
  Object.assign(device, freshDevice());
  applyState(freshState());
}

syncDay();
