import { AI_LEVELS, AI_ROLES, BENCHMARK, CATEGORIES, SCENARIOS } from './data.js';
import * as store from './store.js';
import * as voice from './speech.js';
import * as claude from './ai.js';
import { inArtifact } from './env.js';

const { state, device } = store;
const screen = document.querySelector('#screen');
const nav = document.querySelector('#nav');
const toast = document.querySelector('#toast');
const announcer = document.querySelector('#announcer');
const ROUTES = { today: '今日', practice: '練習', ai: 'AI会話', review: '復習', records: '記録', options: '設定' };
const MODES = { script: '台本あり', japanese: '日本語だけ見て', audio: '音声だけで' };
const DECKS = { all: 'すべて', standard: '標準フレーズ', weak: '苦手', mine: 'マイフレーズ', ai: 'AI添削' };
const MILESTONES = [1, 30, 60, 90];

const paths = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  practice: '<path d="M4 13v-1a8 8 0 0 1 16 0v1M4 13h2v7H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 1-2Zm16 0h-2v7h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-1-2Z"/>',
  ai: '<path d="M12 4c5 0 9 3 9 7.5s-4 7.5-9 7.5c-1.3 0-2.5-.2-3.6-.6L4 20l1.2-3.3C3.8 15.4 3 13.6 3 11.5 3 7 7 4 12 4Z"/><path d="M8 12h1m2.5 0h1m2.5 0h1"/>',
  review: '<path d="M5 5h12a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2zm0 13a2 2 0 0 1 2-2h12M9 9h6m-6 3h4"/>',
  records: '<path d="M4 4v16h16M8 16v-3m5 3V9m5 7V6"/>',
  options: '<path d="m10 3-.6 2.2-2 .9-2-.9-2 3.5L5 10.3v2.4l-1.6 1.6 2 3.6 2.2-.9 2 .9.6 2.1h4l.6-2.1 2-.9 2.2.9 2-3.6-1.6-1.6v-2.4l1.6-1.6-2-3.5-2.2.9-2-.9L14 3z"/><circle cx="12" cy="11.5" r="3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  calendar: '<rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M7.5 3.5v4m9-4v4M4 10h16m-12 4h1m3 0h1m3 0h1m-9 3h1m3 0h1"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1"/>',
  sparkle: '<path d="M12 3c1 5 4 8 9 9-5 1-8 4-9 9-1-5-4-8-9-9 5-1 8-4 9-9Z"/>',
};

const icon = name => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const button = (label, act, { value, kind = '', disabled = false, sym, pressed } = {}) =>
  '<button type="button" class="button ' + esc(kind) + '" data-act="' + esc(act) + '"' +
  (value === undefined ? '' : ' data-val="' + esc(value) + '"') +
  (pressed === undefined ? '' : ' aria-pressed="' + esc(pressed) + '"') +
  (disabled ? ' disabled' : '') + '>' + (sym ? icon(sym) : '') + esc(label) + '</button>';

const filter = (label, act, value, active) =>
  '<button type="button" class="filter" data-act="' + esc(act) + '" data-val="' + esc(value) +
  '" aria-pressed="' + esc(active) + '">' + esc(label) + '</button>';

const option = (value, label, selected) =>
  '<option value="' + esc(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>';
const select = (label, name, options, selected, id = name) =>
  '<label class="field">' + esc(label) + '<select name="' + esc(name) + '" id="' + esc(id) + '">' +
  options.map(([value, title]) => option(value, title, selected)).join('') + '</select></label>';
const heading = (title, description = '') => '<header class="stack compact"><h1>' + esc(title) + '</h1>' +
  (description ? '<p class="muted">' + esc(description) + '</p>' : '') + '</header>';
const empty = text => '<p class="empty">' + esc(text) + '</p>';
const stat = (value, label) => '<div class="stat"><strong class="tabular">' + esc(value) + '</strong><small>' + esc(label) + '</small></div>';
const soundButton = (label, act, value) => button(label, act, { sym: 'play', value, disabled: !voice.canSpeak() });
const stopButton = () => button('再生を停止', 'stop-audio', { sym: 'stop', kind: 'quiet' });
const speechField = (name, label) => '<label class="field">' + esc(label) +
  '<input name="' + esc(name) + '" id="' + esc(name) + '" maxlength="2000" lang="en" autocapitalize="off" autocomplete="off" spellcheck="false"></label>';
const DICTATION_TIP = '声で入力したいときは、キーボードの音声入力を使えます（iPhone・Android：キーボードのマイク／Mac：fnキーを2回／Windows：Windowsキー＋H）。';
const inputHelp = () => inArtifact ? '<p class="help">' + esc(DICTATION_TIP) + '</p>'
  : voice.canRecognize() ? '' : '<p class="help">このブラウザでは音声認識を使えません。入力欄をお使いください。</p>';
// claude.ai 版ではマイクを使えないため、音声入力のボタンを出さない。
const micButton = (label, act, options) => inArtifact ? '' : button(label, act, options);
const audioHelp = () => voice.canSpeak() ? '' : '<p class="help">英語の読み上げ音声がありません。英文を見て練習できます。</p>';
const dateLabel = date => new Intl.DateTimeFormat('ja-JP', {
  month: 'long', day: 'numeric', weekday: 'short',
}).format(new Date(date + 'T12:00:00'));
const scoreLabel = score => score === null ? '自己評価で完了' : '一致率 ' + score + '%';
const nameLine = line => line.replaceAll('{NAME}', () => state.settings.name || 'Alex');

let route;
let practiceView = 'menu';
let category = 'daily';
let mode = 'script';
let weakOnly = false;
let chosenDay = null;
let shadowSession = null;
let talkSession = null;
let benchmarkLabel = 1;
let benchmarkRecording = null;
let deck = 'all';
let reviewSession = null;
let aiConversation = null;
let historyId = null;
let aiDraft = '';
let aiRole = AI_ROLES[0].id;
let aiLevel = AI_LEVELS[0].id;
let aiCustom = '';
let aiView = 'menu';
let aiPending = false;
let aiError = '';
let translationInput = '';
let translationOptions = [];
let logDate = '';
let toastTimer;
let activeCapture = null;
let activeListening = false;
let currentRecordings = new Map();
let loadedAudio = new Map();
let timingLast = Date.now();
let timingSeconds = 0;
let settingsBusy = false;
let started = false;
let confirmation = null;
let copiedBackup = '';

function tell(message) {
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 5000);
}

function refreshWarnings() {
  const box = document.querySelector('#warnings');
  const warnings = store.storageWarnings();
  box.textContent = warnings.join(' ');
  box.hidden = !warnings.length;
}

function playedText(text, rate = 1, repeat = false) {
  stopPlayback();
  return voice.speak(text, { voice: state.settings.voice, rate: state.settings.speed * rate, repeat });
}

function stopPlayback() {
  voice.stopSpeech();
  for (const element of screen.querySelectorAll('audio')) element.pause();
}

function releaseMedia() {
  stopPlayback();
  voice.stopRecognition();
  if (activeCapture) activeCapture.cancelled = true;
  activeCapture = null;
  benchmarkRecording = null;
  voice.stopRecording();
  for (const objectUrl of loadedAudio.values()) URL.revokeObjectURL(objectUrl);
  loadedAudio = new Map();
}

function go(destination) {
  if (route !== destination) {
    location.hash = '#' + destination;
    onRoute();
  } else {
    render();
  }
}

function onRoute() {
  if (!started) return;
  const hash = location.hash.slice(1);
  if (hash === 'main' && route) return;
  const raw = hash === 'settings' ? 'options' : hash;
  const next = Object.prototype.hasOwnProperty.call(ROUTES, raw) ? raw : 'today';
  if (hash !== next) history.replaceState(null, '', '#' + next);
  if (next === route) return;
  const previous = route;
  tick();
  releaseMedia();
  if (previous === 'practice') {
    shadowSession = null;
    talkSession = null;
    practiceView = 'menu';
    chosenDay = null;
  }
  if (previous === 'review') reviewSession = null;
  if (previous === 'records') historyId = null;
  if (previous === 'options') {
    confirmation = null;
    copiedBackup = '';
  }
  if (previous === 'ai' && aiView === 'history') {
    aiView = 'menu';
    historyId = null;
  }
  route = next;
  store.syncDay();
  render();
  if (previous) {
    window.scrollTo(0, 0);
    document.querySelector('#main').focus({ preventScroll: true });
  }
}

function drawNav() {
  const due = store.dueCards().length;
  nav.innerHTML = Object.entries(ROUTES).map(([key, label]) =>
    '<a class="tab" href="#' + esc(key) + '"' + (route === key ? ' aria-current="page"' : '') + '>' +
    '<span class="tab-icon">' + icon(key) + (key === 'review' && due ?
      '<span class="badge" aria-hidden="true">' + esc(due > 99 ? '99+' : due) + '</span>' : '') +
    '</span><span>' + esc(label) + (key === 'review' && due ? '<span class="sr-only"> 復習待ち' + esc(due) + '枚</span>' : '') +
    '</span></a>').join('');
}

function render() {
  if (!route) return;
  const previous = document.activeElement;
  const action = screen.contains(previous) ? previous.dataset.act : null;
  const value = previous?.dataset.val;
  for (const element of screen.querySelectorAll('audio')) element.pause();
  screen.innerHTML = '<div class="view">' + ({
    today: todayView, practice: practicePage, ai: aiPage, review: reviewPage, records: recordsPage,
    options: settingsPage,
  }[route])() + '</div>';
  drawNav();
  refreshWarnings();
  document.querySelector('#header-date').textContent = dateLabel(store.dateKey());
  // claude.ai 版では、claude.ai 側のライト・ダーク設定に合わせる。
  if (!inArtifact) document.documentElement.dataset.theme = device.theme;
  if (action) {
    const next = [...screen.querySelectorAll('[data-act]')]
      .find(element => element.dataset.act === action && element.dataset.val === value);
    next?.focus({ preventScroll: true });
  }
  if (route === 'records') {
    const heatmapScroll = screen.querySelector('.heat-scroll');
    if (heatmapScroll) heatmapScroll.scrollLeft = heatmapScroll.scrollWidth;
  }
  attachAudio();
}

const heroArt = '<div class="hero-art" aria-hidden="true"><svg viewBox="0 0 430 260" preserveAspectRatio="xMaxYMid slice">' +
  '<ellipse cx="306" cy="221" rx="124" ry="181" fill="none" stroke="currentColor"/><ellipse cx="335" cy="225" rx="123" ry="180" fill="none" stroke="currentColor"/>' +
  '<ellipse cx="363" cy="230" rx="120" ry="181" fill="none" stroke="currentColor"/>' +
  '<path d="M231 77q6 34 39 40-33 6-39 39-6-33-40-39 34-6 40-40Zm93-33q3 19 22 22-19 3-22 22-3-19-22-22 19-3 22-22Z" fill="currentColor"/>' +
  '</svg></div>';

function todayView() {
  const { day, curDay } = state;
  const lesson = store.curriculum(curDay);
  const goal = store.reviewGoal();
  const shadowDone = day.shadow.length >= 5;
  const reviewDone = day.review.length >= goal;
  const count = Number(shadowDone) + Number(day.talk) + Number(reviewDone);
  const hours = new Date().getHours();
  const greeting = hours < 11 ? 'おはようございます' : hours < 18 ? 'こんにちは' : 'こんばんは';
  const tasks = [
    ['practice', 'シャドーイング', CATEGORIES[lesson.cat].title + 'の5文', Math.min(5, day.shadow.length) + ' / 5文', shadowDone, 'today-shadow'],
    ['ai', 'ロールプレイ', lesson.scenario.title + '・' + MODES[lesson.mode], (day.talk ? 1 : 0) + ' / 1本', day.talk, 'today-talk'],
    ['review', 'フレーズ復習', goal ? '日本語から英語を思い出す' : '今日は出題できるカードがありません',
      Math.min(goal, day.review.length) + ' / ' + goal + '枚', reviewDone, 'today-review'],
    ['sparkle', 'AI会話', 'ボーナス・自由に会話を練習', Math.min(day.ai, 5) + ' / 5往復', day.ai >= 5, 'today-ai'],
  ];
  const completedNow = day.done && [30, 60, 90].includes(curDay) && !inArtifact;
  return '<section class="hero" aria-labelledby="today-title">' + heroArt +
    '<span class="pill">Day ' + esc(curDay) + ' / 90　·　第' + esc(Math.ceil(curDay / 30)) + '期　·　第' + esc(lesson.week) + '週</span>' +
    '<h1 id="today-title">' + esc(greeting + (state.settings.name ? '、' + state.settings.name + 'さん' : '')) + '</h1>' +
    '<p>今日の練習テーマ　' + esc(CATEGORIES[lesson.cat].title) + '</p>' +
    '<div class="hero-progress"><span>今日の進捗 ' + esc(count) + ' / 3</span>' +
    '<progress aria-label="今日の必須メニューの進捗" max="3" value="' + esc(count) + '"></progress></div></section>' +
    (completedNow ? '<section class="panel soft stack compact"><h2>Day ' + esc(curDay) + ' 達成、おめでとうございます！</h2>' +
      '<p>節目の声を録音して、これまでの自分の声と聞き比べてみましょう。</p>' +
      '<div>' + button('節目の声を録音する', 'open-bench', { value: curDay, kind: 'primary', sym: 'mic' }) + '</div></section>' : '') +
    '<div class="columns today-grid"><section class="panel"><div class="spread section-head"><h2>今日のメニュー</h2>' +
    (day.done ? '<span class="pill good">' + icon('check') + '完了</span>' : '') + '</div><div class="task-list">' +
    tasks.map(([symbol, title, sub, progress, done, act], index) =>
      '<div class="task"><span class="icon-box ' + (done ? 'done' : index % 2 ? 'alt' : '') + '">' + icon(done ? 'check' : symbol) +
      '</span><div><h3>' + esc(title) + '</h3><p class="small muted">' + esc(sub) + '</p><p class="small accent">' + esc(progress) +
      '</p></div>' + button(done ? 'もう一度' : index === 3 ? 'AI会話へ' : '練習する', act,
        { kind: !done && index === (shadowDone ? day.talk ? 2 : 1 : 0) ? 'primary' : '' }) + '</div>').join('') +
    '</div></section><div class="stack"><section class="panel"><h2>積み重ね</h2><div class="today-stats">' +
    stat(store.currentStreak() + '日', '連続学習') + stat(studyDates().length + '日', '学習した日') + stat(store.dueCards().length + '枚', '復習待ち') +
    '</div><a href="#records" class="text-button">記録を見る</a></section>' +
    '<section class="panel stack compact"><div class="spread"><h2>90日カレンダー</h2><span class="icon-box alt">' + icon('calendar') + '</span></div>' +
    '<p class="help">日を選んで、その日の練習メニューを開けます。</p><div>' + button('カレンダーを開く', 'open-calendar') +
    '</div></section></div></div>' +
    (state.daysDone[90] && curDay === 90 ? '<p class="notice">90日間のカリキュラムを完了しました。いつでも好きな練習に戻れます。</p>' :
      '<section class="panel spread"><p class="help">' + esc(day.done ? '次の日の練習に進めます。' : '今日の必須メニューを終えると次の日に進めます。') +
      '</p>' + button('次の Day へ', 'advance-day', { kind: 'primary', disabled: !day.done }) + '</section>');
}

function calendarView() {
  return heading('90日カレンダー', '練習したい日を選んでください。') +
    Object.entries(CATEGORIES).map(([key, info], phase) =>
      '<section class="panel stack"><h2>' + esc(info.phase + '　' + info.title) + '</h2><div class="calendar">' +
      Array.from({ length: 30 }, (_, index) => {
        const day = phase * 30 + index + 1;
        const done = Boolean(state.daysDone[day]);
        return '<button type="button" class="' + (done ? 'complete' : '') + '" data-act="choose-day" data-val="' + esc(day) +
          '" aria-label="Day ' + esc(day) + (done ? ' 完了' : '') + '"' + (day === state.curDay ? ' aria-current="date"' : '') +
          '>' + esc(day) + (done ? '<small aria-hidden="true">✓</small>' : '') + '</button>';
      }).join('') + '</div></section>').join('') +
    '<div>' + button('練習メニューに戻る', 'practice-menu') + '</div>';
}

function lessonView() {
  const lesson = store.curriculum(chosenDay);
  return heading('Day ' + chosenDay + ' の練習', CATEGORIES[lesson.cat].title + '・' + CATEGORIES[lesson.cat].phase) +
    '<section class="panel stack">' +
    [['シャドーイング', 'この日の5文', 'lesson-shadow'], ['ロールプレイ', lesson.scenario.title + '・' + MODES[lesson.mode], 'lesson-talk'],
      ['フレーズ復習', '今日出題できるカードから最大10枚', 'lesson-review']].map(([title, sub, action]) =>
      '<div class="spread"><div><h2>' + esc(title) + '</h2><p class="help">' + esc(sub) + '</p></div>' +
      button('練習する', action, { kind: 'primary' }) + '</div>').join('') + '</section><div>' +
    button('カレンダーに戻る', 'open-calendar') + '</div>';
}

function categoryFilters() {
  return '<div class="filters" aria-label="教材のカテゴリ">' + Object.entries(CATEGORIES)
    .map(([key, item]) => filter(item.title, 'category', key, category === key)).join('') + '</div>';
}

function practiceMenu() {
  return heading('練習', '場面を選んで、英語を口に出してみましょう。') +
    '<div class="columns">' + [
      ['practice', 'シャドーイング', 'お手本を聞いて、同じリズムで声を重ねる。', 'shadow-list', '文を選ぶ'],
      ['ai', 'ロールプレイ', '日常やサロンの場面を、相手役と練習する。', 'talk-list', '場面を選ぶ'],
      ['calendar', '90日カリキュラム', 'その日のメニューをカレンダーで選ぶ。', 'open-calendar', 'カレンダーを開く'],
      ['mic', '成長の聞き比べ録音', '同じ3文を録音して、節目ごとの声を聞く。', 'open-bench', '録音・聞き比べ'],
    ].filter(([, , , act]) => !inArtifact || act !== 'open-bench').map(([symbol, title, sub, act, label]) => '<section class="panel stack"><span class="icon-box">' + icon(symbol) +
      '</span><div><h2>' + esc(title) + '</h2><p class="help">' + esc(sub) + '</p></div><div>' +
      button(label, act, { kind: 'primary' }) + '</div></section>').join('') + '</div>';
}

function shadowList() {
  const items = store.SHADOW_CARDS.filter(card => card.cat === category && (!weakOnly || state.weak[card.id]));
  return heading('シャドーイング', '練習したい文を選べます。') + categoryFilters() +
    '<div class="spread">' + filter('苦手のみ', 'weak-filter', '', weakOnly) + '<span class="help">' + esc(items.length) +
    '文</span></div><section class="panel">' + (items.length ? items.map(card => '<div class="list-row"><div class="grow">' +
      '<div class="english" lang="en">' + esc(card.en) + '</div><p class="help">' + esc(card.ja) + '</p></div>' +
      button('練習する', 'start-shadow-one', { value: card.id }) + '</div>').join('') : empty('このカテゴリに苦手な文はありません。')) +
    '</section><div>' + button('練習メニューに戻る', 'practice-menu') + '</div>';
}

function scoreView(result) {
  if (!result) return '';
  const { score, marked, different } = result;
  return '<div class="score stack compact"><strong>一致率 ' + esc(score) + '%</strong><p class="english" lang="en">' +
    marked.map(({ word, matched }) => matched ? esc(word) : '<mark aria-label="抜けた語 ' + esc(word) + '">' + esc(word) + '</mark>').join(' ') +
    '</p>' + (different.length ? '<p class="help">異なる語 <span lang="en">' + esc(different.join(' ')) + '</span></p>' : '') + '</div>';
}

function shadowPage() {
  const session = shadowSession;
  const card = session.items[session.index];
  if (!card) return heading('シャドーイング完了') +
    '<section class="panel stack"><p>' + esc(session.items.length) + '文の練習を記録しました。</p><div class="actions">' +
    button('別の文を練習', 'shadow-list', { kind: 'primary' }) + '<a class="button" href="#today">今日に戻る</a></div></section>';
  const key = state.shadowAudio[card.id];
  return heading('シャドーイング') +
    '<div class="spread"><span class="pill">Day ' + esc(session.dayNo) + '　·　' + esc(session.index + 1) + ' / ' + esc(session.items.length) +
    '文</span>' + button(state.weak[card.id] ? '苦手から外す' : '苦手に追加', 'shadow-weak') + '</div>' +
    '<section class="panel practice-card stack"><div class="actions">' +
    filter('英文を表示', 'shadow-en', '', session.showEn || !voice.canSpeak()) + filter('日本語訳を表示', 'shadow-ja', '', session.showJa) +
    '</div>' + (session.showEn || !voice.canSpeak() ? '<p class="english" lang="en">' + esc(card.en) + '</p>' : '') +
    (session.showJa ? '<p class="muted">' + esc(card.ja) + '</p>' : '') + audioHelp() + '</section>' +
    '<div class="columns"><section class="panel stack"><h2>① 聞く</h2>' +
    select('お手本の再生速度', 'shadow-speed', [[0.7, '0.7倍'], [0.85, '0.85倍'], [1, '1.0倍'], [1.2, '1.2倍']], session.rate) +
    '<div class="actions">' + soundButton('お手本を再生', 'shadow-play') + soundButton('リピート再生', 'shadow-repeat') + stopButton() +
    '</div></section><section class="panel stack"><h2>② シャドーイング</h2>' +
    '<p class="help">お手本に声を重ねましょう。ここでは録音し、次のステップで採点します。</p>' +
    '<div class="actions">' + button(activeCapture?.kind === 'shadow' ? '録音中…' : voice.canRecord() ? 'シャドーイング開始' : 'お手本だけ再生',
      'shadow-record', { sym: 'mic', disabled: activeCapture?.kind === 'shadow' || (!voice.canSpeak() && !voice.canRecord()) }) +
    (activeCapture?.kind === 'shadow' ? button('録音を停止', 'stop-capture') : '') + '</div>' +
    (!voice.canRecord() ? '<p class="help">' + (inArtifact ? 'claude.ai 版では録音できません。お手本に合わせて声を重ねましょう。'
      : 'このブラウザでは録音を使えません。') + '</p>' : '') +
    (key && !inArtifact ? audioTag(key, '自分の録音') + '<div>' + soundButton('お手本と交互に再生', 'shadow-alternate') + '</div>' : '') +
    '</section></div><section class="panel stack"><h2>③ リピート採点</h2>' +
    '<p class="help">お手本を聞き終えてから、ひとりで言ってみましょう。</p>' +
    (session.result ? scoreView(session.result) : session.graded ? '<p class="success-text">自己評価で練習を記録しました。</p>' : '') +
    '<div class="actions">' + micButton('音声で採点', 'shadow-mic', { sym: 'mic', disabled: !voice.canRecognize() || Boolean(activeCapture) }) +
    button('言えた（自己評価）', 'shadow-self', { disabled: Boolean(activeCapture) }) + '</div>' + inputHelp() +
    '<form class="form" data-form="shadow">' + speechField('shadow-input', 'キーボードで英文を入力') +
    '<div><button class="button" type="submit">入力して採点</button></div></form>' +
    '<div class="actions">' + button(session.index === session.items.length - 1 ? '練習を終える' : '次の文へ', 'shadow-next',
      { kind: 'primary', disabled: !session.graded || Boolean(activeCapture) }) +
    button('文の一覧に戻る', 'shadow-list') + '</div></section>';
}

function talkList() {
  return heading('ロールプレイ', '場面と練習方法を選んで始めましょう。') + categoryFilters() +
    '<div class="filters" aria-label="練習方法">' + Object.entries(MODES)
      .map(([key, title]) => filter(title, 'talk-mode', key, key === mode)).join('') +
    '</div><section class="panel">' + SCENARIOS.filter(item => item.cat === category).map(item =>
      '<div class="list-row"><div class="grow"><h2>' + esc(item.title) + '</h2><p class="help">' + esc(item.sub) +
      '</p></div>' + button('場面を始める', 'start-talk', { value: item.id, kind: 'primary' }) + '</div>').join('') +
    '</section><div>' + button('練習メニューに戻る', 'practice-menu') + '</div>';
}

function talkPage() {
  const session = talkSession;
  const { scenario, index, result, showPartner, showTarget, playing, finished } = session;
  if (finished) return heading('ロールプレイ完了', scenario.title) +
    '<section class="panel stack"><h2>' + esc(session.scores.length ? '平均一致率 ' + session.average + '%' : '自己評価で完了') +
    '</h2><p class="help">' + esc(session.scores.length) + '行を採点しました。結果は記録から確認できます。</p>' +
    '<div class="actions">' + button('場面の一覧に戻る', 'talk-list', { kind: 'primary' }) + '<a class="button" href="#today">今日に戻る</a></div></section>';
  const [who, en, ja] = scenario.lines[index];
  const isPartner = who === 'ai';
  const reveal = !voice.canSpeak() || (isPartner ? session.mode !== 'audio' || showPartner : session.mode === 'script' || showTarget);
  return heading(scenario.title, '相手役　' + scenario.partner + '　·　' + MODES[session.mode]) +
    '<section class="panel practice-card stack"><div class="spread"><span class="pill">Day ' + esc(session.dayNo) + '　·　' +
    esc(index + 1) + ' / ' + esc(scenario.lines.length) + '行</span>' +
    '<strong>' + (isPartner ? '相手の番' : 'あなたの番') + '</strong></div><div class="line active">' +
    (reveal ? '<p class="english" lang="en">' + esc(nameLine(en)) + '</p>' : '') +
    (isPartner && !reveal ? '<p class="help">' + (playing ? '相手の音声を再生しています。' : '相手の音声を聞きましょう。') +
    '</p>' : '<p class="muted">' + esc(nameLine(ja)) + '</p>') + '</div>' + audioHelp() +
    (isPartner ? '<div class="actions">' + soundButton('相手の声を再生', 'talk-play') +
      (session.mode === 'audio' && voice.canSpeak() ? filter('相手の台本を表示', 'show-partner', '', showPartner) : '') +
      (playing ? stopButton() : '') + button('次の行へ', 'talk-next', { kind: 'primary', disabled: playing }) + '</div>' :
      (result ? scoreView(result) : '') + (session.graded && !result ? '<p class="success-text">自己評価で記録しました。</p>' : '') +
      '<div class="actions">' + micButton('音声で答える', 'talk-mic', { sym: 'mic', disabled: !voice.canRecognize() || playing }) +
      button('言えた（自己評価）', 'talk-self') +
      (session.graded || showTarget ? soundButton('お手本を再生', 'talk-example') : '') +
      (session.mode !== 'script' && voice.canSpeak() ? filter('英文を表示', 'show-target', '', showTarget) : '') + '</div>' + inputHelp() +
      '<form class="form" data-form="talk">' + speechField('talk-input', 'キーボードで英文を入力') +
      '<div class="actions"><button class="button" type="submit">入力して採点</button>' +
      button(index === scenario.lines.length - 1 ? '練習を終える' : '次の行へ', 'talk-next',
        { kind: 'primary', disabled: !session.graded }) + '</div></form>') + '</section><div>' +
    button('場面の一覧に戻る', 'talk-list') + '</div>';
}

function practicePage() {
  return ({
    menu: practiceMenu, calendar: calendarView, lesson: lessonView, 'shadow-list': shadowList,
    shadow: shadowPage, 'talk-list': talkList, talk: talkPage, benchmark: benchmarkPage,
  }[practiceView])();
}

function audioTag(key, label) {
  return '<div class="stack compact"><span class="small muted">' + esc(label) +
    '</span><audio controls preload="none" data-audio="' + esc(key) + '" aria-label="' + esc(label) + '"></audio>' +
    '<p class="help" data-missing hidden>録音データが見つかりません。</p></div>';
}

function attachAudio() {
  for (const element of screen.querySelectorAll('audio[data-audio]')) {
    const key = element.dataset.audio;
    const known = loadedAudio.get(key);
    if (known) element.src = known;
    else {
      const pending = currentRecordings.get(key) || store.getAudio(key);
      currentRecordings.set(key, pending);
      pending.then(blob => {
        currentRecordings.delete(key);
        if (!element.isConnected) return;
        if (!blob) {
          element.hidden = true;
          element.nextElementSibling.hidden = false;
          return;
        }
        if (!loadedAudio.has(key)) loadedAudio.set(key, URL.createObjectURL(blob));
        element.src = loadedAudio.get(key);
      });
    }
    element.addEventListener('play', () => {
      voice.stopSpeech();
      voice.stopRecognition();
      for (const other of screen.querySelectorAll('audio')) if (other !== element) other.pause();
    });
  }
}

function benchmarkPage() {
  return heading('成長の聞き比べ録音', '同じ文を録音して、節目ごとの話し方を聞き比べましょう。') +
    '<div class="filters" aria-label="録音の節目">' + MILESTONES.map(day =>
      filter('Day ' + day, 'bench-label', day, day === benchmarkLabel)).join('') + '</div>' +
    (!voice.canRecord() ? '<p class="notice">このブラウザでは新しい録音を作成できません。</p>' : '') +
    BENCHMARK.map(([cat, en, ja]) => {
      const recordings = state.benchmarks.filter(recording => recording.cat === cat);
      const recording = benchmarkRecording === cat;
      return '<section class="panel stack"><h2>' + esc(CATEGORIES[cat].title) + '</h2><p class="english" lang="en">' + esc(en) +
        '</p><p class="muted">' + esc(ja) + '</p><div class="actions">' +
        soundButton('お手本を再生', 'bench-play', cat) + (recording ? button('停止して保存', 'stop-capture', { kind: 'primary', sym: 'stop' }) :
          button('録音する', 'bench-record', { value: cat, kind: 'primary', sym: 'mic', disabled: !voice.canRecord() || Boolean(activeCapture) })) +
        '</div>' + (recording ? '<p class="help">録音中…　最長45秒で保存します。</p>' : '') + audioHelp() +
        (recordings.length ? '<div class="columns">' + recordings.slice().sort((a, b) => a.label - b.label || a.date.localeCompare(b.date))
          .map(item => audioTag(item.audioKey, 'Day ' + item.label + '　' + item.date)).join('') + '</div>' : '<p class="help">保存した録音はここに表示されます。</p>') +
        '</section>';
    }).join('') + '<div>' + button('練習メニューに戻る', 'practice-menu') + '</div>';
}

function reviewPage() {
  if (reviewSession?.kind === 'weak-list') {
    const weak = Object.entries(state.weak);
    return heading('苦手リスト') + '<div class="actions">' + button('まとめて練習', 'weak-practice', { kind: 'primary', disabled: !weak.length }) +
      button('復習に戻る', 'review-home') + '</div><section class="panel">' +
      (weak.length ? weak.map(([id, card]) => '<div class="list-row"><div class="grow"><p class="english" lang="en">' + esc(card.en) +
        '</p><p class="help">' + esc(card.ja) + '</p></div><div class="actions">' +
        soundButton('読み上げ', 'weak-play', id) + button('苦手から外す', 'weak-remove', { value: id }) + '</div></div>').join('')
        : empty('苦手に登録されたフレーズはありません。')) + '</section>';
  }
  if (reviewSession) return reviewCardView();
  const due = store.dueCards(deck);
  return heading('復習', '日本語を見て、英語でどう言うか思い出してみましょう。') +
    '<div class="filters" aria-label="復習デッキ">' + Object.entries(DECKS).map(([id, label]) =>
      filter(label, 'deck', id, id === deck)).join('') + '</div>' +
    '<section class="panel stack"><div class="spread"><h2>' + esc(DECKS[deck]) + '</h2><span class="pill">復習待ち ' +
    esc(due.length) + '枚</span></div>' + (due.length ? '<p class="help">答えを確認して、思い出せた度合いを選ぶと次の復習日が決まります。</p>' +
      '<div>' + button('復習を始める', 'start-review', { kind: 'primary', sym: 'review' }) + '</div>' :
      empty('このデッキに今出題できるカードはありません。')) + '</section>' +
    '<div class="actions">' + button('苦手リスト', 'weak-list') + button('マイフレーズを追加', 'open-phrases') + '</div>';
}

function reviewCardView() {
  const session = reviewSession;
  const card = session.queue[0];
  if (!card) return heading('フレーズ復習') + '<section class="panel stack"><h2>' +
    esc(session.seen.size ? session.seen.size + '枚の復習が完了しました' : '今出題できるカードはありません') + '</h2>' +
    '<div class="actions">' + button('デッキを選ぶ', 'review-home', { kind: 'primary' }) +
    '<a class="button" href="#today">今日に戻る</a></div></section>';
  return heading('フレーズ復習') + '<div class="spread"><span class="pill">' + esc(session.title) +
    '　·　Day ' + esc(session.dayNo) + '</span><span class="help">評価済み ' + esc(session.seen.size) + '枚</span></div>' +
    '<section class="panel stack"><div class="review-face"><p>' + esc(card.ja || '日本語のヒントなし') + '</p>' +
    (session.revealed ? '<p class="english" lang="en">' + esc(card.en) + '</p>' : '') + '</div>' +
    (session.revealed ? '<div class="actions">' + soundButton('答えを読み上げ', 'card-play') + '</div>' +
      (session.result ? scoreView(session.result) : '') + '<div class="ratings">' +
      button('もう一度', 'card-grade', { value: 'again' }) + button('むずかしい', 'card-grade', { value: 'hard' }) +
      button('かんたん', 'card-grade', { value: 'easy', kind: 'primary' }) + '</div>' :
      '<div class="actions">' + button('答えを表示', 'card-reveal', { kind: 'primary' }) +
      micButton('音声で答える', 'card-mic', { sym: 'mic', disabled: !voice.canRecognize() }) +
      button('言えた（自己評価）', 'card-reveal') + '</div>' +
      '<details><summary>キーボードで答える</summary><form class="form" data-form="review">' +
      speechField('review-input', '英文') + '<div><button type="submit" class="button">入力して採点</button></div></form></details>' +
      inputHelp()) + audioHelp() + '</section><div>' + button('復習を終了', 'review-home') + '</div>';
}

function studyDates() {
  return Object.keys(state.log).filter(key => {
    const item = state.log[key];
    return item.shadow || item.talk.length || item.review || item.ai;
  }).sort();
}

function historyRows(limit) {
  const history = state.aiHist.slice(-limit).reverse();
  return history.length ? history.map(item => '<div class="list-row"><div class="grow"><h3>' +
    esc(item.title) + '</h3><p class="help">' + esc(item.date) + '　·　Day ' + esc(item.dayNo) +
    (item.review ? '　·　レビューあり' : '') + '</p></div>' +
    button('履歴を開く', 'history', { value: item.id }) + '</div>').join('') : empty('保存された会話はまだありません。');
}

function recordsPage() {
  const selected = state.aiHist.find(item => item.id === historyId);
  if (selected) return historyPage(selected);
  const logs = Object.entries(state.log);
  const total = logs.reduce((sum, [, item]) => sum + item.sec, 0);
  const speech = logs.reduce((sum, [, item]) => sum + (item.speech || 0), 0);
  const mastered = Object.values(state.srs).filter(item => item.reps >= 3).length;
  const today = store.dateKey();
  return heading('記録', '練習を重ねた日と、できるようになったこと。') +
    '<section class="panel"><h2>学習サマリー</h2><div class="stats">' +
    stat(store.currentStreak() + '日', '連続学習') + stat(state.bestStreak + '日', '最長連続') +
    stat(Object.keys(state.daysDone).length + ' / 90', '完了したDay') +
    stat(total >= 3600 ? Math.floor(total / 3600) + '時間 ' + Math.floor(total % 3600 / 60) + '分' :
      total < 60 ? total + '秒' : Math.floor(total / 60) + '分', '累計学習時間（概算）') +
    stat(speech + '回', '発話回数') + stat(mastered + '枚', '習得フレーズ') + '</div></section>' +
    '<section class="panel stack"><div class="spread"><h2>学習カレンダー</h2><span class="small muted">直近18週</span></div>' +
    heatmap(today) + '<p class="help">色が濃いほど練習量が多く、日付を選ぶと詳細を表示します。</p></section>' +
    '<div class="columns"><section class="panel stack"><h2>直近14日の練習量</h2>' +
    chart(today, false) + '<p class="help">シャドーイング・ロールプレイ・復習・AI会話の合計回数です。</p></section>' +
    '<section class="panel stack"><h2>シャドーイングの一致率</h2>' + chart(today, true) +
    '<p class="help">直近14日の日別平均です。採点した練習を集計します。</p></section></div>' +
    '<section class="panel stack" id="daily-log">' + logDetails(logDate || today) + '</section>' +
    '<section class="panel stack"><h2>マイルストーン</h2><div class="actions">' +
    MILESTONES.filter(day => day !== 1).map(day => '<span class="pill ' + (state.daysDone[day] ? 'good' : 'subtle') + '">' +
      esc('Day ' + day + (state.daysDone[day] ? ' 達成 ' + state.daysDone[day] : ' 未達成')) + '</span>').join('') + '</div>' +
    (inArtifact ? '' : '<div>' + button('成長の聞き比べ録音', 'open-bench', { sym: 'mic' }) + '</div>') + '</section>' +
    '<section class="panel"><h2 class="section-head">AI会話の履歴</h2>' + historyRows(30) + '</section>';
}

function heatmap(today) {
  const weekday = (new Date(today + 'T12:00:00').getDay() + 6) % 7;
  const start = store.shiftDate(today, -17 * 7 - weekday);
  return '<div class="heat-scroll"><div class="heatmap">' + Array.from({ length: 18 * 7 }, (_, index) => {
    const date = store.shiftDate(start, index);
    const count = state.log[date]?.xp || 0;
    const level = count >= 15 ? 4 : count >= 8 ? 3 : count >= 4 ? 2 : count ? 1 : 0;
    const label = dateLabel(date) + 'の練習 ' + count + '回';
    return '<button type="button" data-act="log-date" data-val="' + esc(date) + '" data-level="' + esc(level) + '" title="' +
      esc(label) + '" aria-label="' + esc(label) + '"' + (date > today ? ' disabled' : '') +
      (date === (logDate || today) ? ' aria-current="date"' : '') + '></button>';
  }).join('') + '</div></div>';
}

function chart(today, scores) {
  const dates = Array.from({ length: 14 }, (_, index) => store.shiftDate(today, index - 13));
  const values = dates.map(date => {
    const item = state.log[date];
    if (!scores) return item?.xp || 0;
    if (!item?.shadowScored) return null;
    return Math.round(item.shadowScoreSum / item.shadowScored);
  });
  if (scores && values.every(value => value === null)) return empty('採点すると平均一致率が表示されます。');
  const maximum = scores ? 100 : Math.max(5, ...values);
  const plot = values.map((value, index) => ({ x: 38 + index * 26, y: 125 - (value || 0) / maximum * 100, value }));
  const marks = plot.map(({ x, y, value }, index) => {
    const date = dates[index];
    const label = dateLabel(date) + (scores ? ' 一致率 ' + value + '%' : ' 練習 ' + value + '回');
    return (value === null ? '' : '<g tabindex="0" role="button" aria-label="' + esc(label) +
      '" data-act="log-date" data-val="' + esc(date) + '"><title>' + esc(label) + '</title>' +
      (scores ? '<circle fill="currentColor" cx="' + esc(x) + '" cy="' + esc(y) + '" r="5"/>' :
        '<rect fill="currentColor" x="' + esc(x - 7) + '" y="' + esc(value ? y : 123) +
        '" width="14" height="' + esc(value ? 125 - y : 2) + '" rx="3"/>') + '</g>') +
      ([0, 4, 8, 13].includes(index) ? '<text x="' + esc(x) + '" y="150" text-anchor="middle">' +
        esc(date.slice(5).replace('-', '/')) + '</text>' : '');
  }).join('');
  const points = plot.filter(item => item.value !== null).map(({ x, y }) => x + ',' + y).join(' ');
  return '<svg class="chart" viewBox="0 0 395 157" role="group" aria-label="' +
    (scores ? '日別の平均一致率' : '日別の練習量') + '"><path d="M26 25H386M26 75H386M26 125H386" fill="none" stroke="var(--border)"/>' +
    '<text x="1" y="29">' + esc(maximum) + '</text><text x="11" y="129">0</text>' +
    (scores ? '<polyline fill="none" stroke="currentColor" stroke-width="2" points="' + esc(points) + '"/>' : '') + marks + '</svg>';
}

function logDetails(date) {
  const item = state.log[date];
  const attempts = state.attempts.filter(attempt => attempt.date === date && attempt.type === 'talk');
  return '<div class="spread"><h2>日別の学習ログ</h2><span class="pill">' + esc(dateLabel(date)) + '</span></div>' +
    (item ? '<div class="stack compact"><p>シャドーイング ' + esc(item.shadow) + '文' + (item.shadowScored ? '　平均一致率 ' +
      esc(Math.round(item.shadowScoreSum / item.shadowScored)) + '%' : '') + '</p><p>復習 ' + esc(item.review) + '枚　・　AI会話 ' +
      esc(item.ai) + '往復</p>' + (item.talk.length ? '<p>ロールプレイ</p><ul>' + item.talk.map((title, index) => {
        const attempt = attempts[index - (item.talk.length - attempts.length)];
        return '<li>' + esc(title) + (attempt ? '　' + esc(scoreLabel(attempt.score)) + '　·　Day ' + esc(attempt.dayNo) : '') + '</li>';
      }).join('') + '</ul>' : '') + '</div>' : '<p class="help">この日の練習記録はありません。</p>');
}

function aiPage() {
  const selected = state.aiHist.find(item => item.id === historyId);
  if (aiView === 'history' && selected) return historyPage(selected);
  if (aiView === 'translate') return phrasesPage();
  if (aiView === 'chat' && aiConversation) return conversationPage();
  return heading('AI会話', '美容や日常の場面で、英語のやりとりを練習できます。') +
    aiNotice() +
    '<section class="panel stack"><h2>会話を始める</h2><form class="form" data-form="ai-start">' +
    select('相手役', 'ai-role', AI_ROLES.map(item => [item.id, item.title]), aiRole) +
    '<p class="help">' + esc(AI_ROLES.find(item => item.id === aiRole).sub) + '</p>' +
    (aiRole === 'custom' ? '<label class="field">シチュエーションを日本語で入力<textarea name="custom" id="ai-custom" required maxlength="2000">' +
      esc(aiCustom) + '</textarea></label>' : '') +
    select('英語のレベル', 'ai-level', AI_LEVELS.map(item => [item.id, item.title + '（' + item.range + '）']), aiLevel) +
    '<p class="help">会話は8往復ほどを目安に進みます。' +
    (inArtifact ? '初めて「会話を始める」を押したときに、このページがClaudeを使うことの許可を確認する画面が出ます。' : '') + '</p>' + aiStatus() +
    '<div><button class="button primary" type="submit"' + (!claude.ready() || aiPending ? ' disabled' : '') +
    '>会話を始める</button></div></form></section><section class="panel spread"><div><h2>マイフレーズ＋AI英訳</h2>' +
    '<p class="help">言いたいことを英語にして、復習カードに保存できます。</p></div>' + button('フレーズを作る', 'open-phrases') +
    '</section><section class="panel"><h2 class="section-head">最近の会話</h2>' + historyRows(5) + '</section>';
}

function aiStatus() {
  if (aiPending) {
    return '<div class="notice stack compact" role="status"><p>Claudeからの返答を待っています…' +
      (inArtifact && !claude.answered() ? '<br>初めて使うときは、このページがClaudeを使うことの許可を確認する画面が出ます。' : '') +
      '</p>' + (inArtifact ? '<div>' + button('中止', 'ai-cancel', { kind: 'quiet' }) + '</div>' : '') + '</div>';
  }
  return aiError ? '<p class="notice error" role="alert">' + esc(aiError) + '</p>' : '';
}

function aiNotice() {
  if (claude.ready()) return '';
  const text = {
    api: '設定でAPIキーを入れると使えます。 <a href="#options">設定を開く</a>',
    checking: 'Claudeとの接続を確認しています…',
    off: 'この表示ではAI機能を使えません。claude.ai にサインインした状態で開くと使えます。',
    denied: 'Claudeの利用が許可されていないため、この表示ではAI機能を使えません。',
  }[claude.status()];
  return '<p class="notice">' + text + '</p>';
}

function transcript(conversation, interactive = false) {
  const latest = conversation.turns.length - 1;
  return '<div class="chat">' + conversation.turns.map(({ user, ai }, index) => {
    const { reply, reply_ja, feedback, hints } = ai;
    return '<div class="chat-row">' + (user ? '<div class="bubble user"><p class="small muted">あなた</p><p class="english" lang="en">' +
      esc(user) + '</p></div>' : '') + '<div class="bubble ai-bubble"><p class="small muted">相手</p><p class="english" lang="en">' + esc(reply) + '</p>' +
      (state.settings.showJa ? '<p class="help">' + esc(reply_ja) + '</p>' : '') +
      '<div>' + soundButton('読み上げ', 'ai-play', index) + '</div></div>' +
      (user && (feedback.better || feedback.note_ja) ? '<div class="fix stack compact"><h3>添削</h3>' +
        (feedback.better ? '<p class="english" lang="en">' + esc(feedback.better) + '</p>' : '') +
        '<p class="help">' + esc(feedback.note_ja) + '</p>' +
        (feedback.better ? '<div>' + button('復習に追加', 'save-feedback', { value: index }) + '</div>' : '') + '</div>' : '') +
      (hints.length && (!interactive || (index === latest && !ai.end && !conversation.review)) ?
        '<div class="hints"><h3>次に言えるヒント</h3>' + hints.map((hint, hintIndex) => '<div class="actions">' +
        (interactive ? '<button type="button" class="button hint-button" data-act="use-hint" data-val="' + esc(index + ':' + hintIndex) +
          '" lang="en">' + esc(hint) + '</button>' : '<span lang="en">' + esc(hint) + '</span>') +
        button('復習に追加', 'save-hint', { value: index + ':' + hintIndex, kind: 'quiet' }) + '</div>').join('') + '</div>' : '') +
      '</div>';
  }).join('') + '</div>';
}

function conversationPage() {
  const conversation = aiConversation;
  const end = conversation.turns.at(-1)?.ai.end || conversation.turns.length >= 13;
  const status = conversation.review ? 'レビュー済み' : end ? '会話が終了しました' : Math.max(0, conversation.turns.length - 1) + '往復';
  return heading(conversation.title) + '<div class="spread"><span class="pill">' + esc(status) + '</span><div class="actions">' +
    filter('和訳を表示', 'ai-ja', '', state.settings.showJa) + stopButton() + '</div></div>' +
    (conversation.review ? aiReviewView(conversation.review) : '') + '<section class="panel stack">' +
    transcript(conversation, true) + aiStatus() +
    (!end && !conversation.review ? '<form class="form reply-form" data-form="ai-reply"><label class="field">英語で返信する' +
      '<textarea name="reply" id="ai-reply" required maxlength="2000" lang="en"' + (aiPending ? ' readonly' : '') + '>' +
      esc(aiDraft) + '</textarea></label><div class="actions">' +
      '<button type="submit" class="button primary"' + (aiPending || !claude.ready() ? ' disabled' : '') + '>送信</button>' +
      micButton('マイクで入力', 'ai-mic', { disabled: !voice.canRecognize() || aiPending, sym: 'mic' }) + '</div>' + inputHelp() + '</form>' : '') +
    '<div class="actions">' + (!conversation.review ? button('会話を終えてレビュー', 'ai-review',
      { kind: end ? 'primary' : '', disabled: aiPending || !claude.ready() }) : '') +
    button('AI会話のメニューに戻る', 'ai-home', { disabled: aiPending }) + '</div></section>';
}

function aiReviewView(review) {
  const labels = { fluency: '流暢さ', grammar: '文法', vocabulary: '語彙', communication: '伝わりやすさ' };
  return '<section class="panel stack"><h2>会話全体のレビュー</h2><div class="stats">' +
    Object.entries(labels).map(([key, label]) => stat(review.scores[key] + ' / 5', label)).join('') +
    '</div><div><h3>総評</h3><p>' + esc(review.summary_ja) + '</p></div>' +
    (review.good_ja.length ? '<div><h3>良かった点</h3><ul>' + review.good_ja.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul></div>' : '') +
    (review.fixes.length ? '<div class="stack compact"><h3>直すと良くなる点</h3>' + review.fixes.map((item, index) =>
      '<div class="fix"><p class="help">あなたの文</p><p lang="en">' + esc(item.you) +
      '</p><p class="help">改善文</p><p class="english" lang="en">' + esc(item.better) + '</p><p>' + esc(item.why_ja) +
      '</p><div>' + button('復習に追加', 'save-ai-fix', { value: index }) + '</div></div>').join('') + '</div>' : '') +
    (review.phrases.length ? '<div class="stack compact"><h3>この場面で使えるフレーズ</h3>' + review.phrases.map((item, index) =>
      '<div class="list-row"><div class="grow"><p class="english" lang="en">' + esc(item.en) + '</p><p class="help">' + esc(item.ja) +
      '</p></div>' + button('復習に追加', 'save-ai-phrase', { value: index }) + '</div>').join('') +
    '</div>' : '') + (review.fixes.length || review.phrases.length ?
      '<div>' + button('まとめて復習に追加', 'save-ai-all', { kind: 'primary' }) + '</div>' : '') + '</section>';
}

function historyPage(conversation) {
  return heading(conversation.title, '会話の履歴　' + conversation.date + '　·　Day ' + conversation.dayNo) +
    '<div class="actions">' + filter('和訳を表示', 'ai-ja', '', state.settings.showJa) + button('履歴一覧に戻る', 'history-back') + '</div>' +
    (conversation.review ? aiReviewView(conversation.review) : '<p class="notice">この会話のレビューはありません。</p>') +
    '<section class="panel stack"><h2>会話全文</h2>' + transcript(conversation) + '</section>';
}

function phrasesPage() {
  return heading('マイフレーズ＋AI英訳') + '<div class="columns">' +
    '<section class="panel stack"><h2>AIで英訳</h2><form class="form" data-form="translate">' +
    '<label class="field">言いたいことを日本語で入力<textarea id="translate-input" name="japanese" required maxlength="2000">' + esc(translationInput) +
    '</textarea></label>' + aiNotice() +
    '<div><button class="button primary" type="submit"' + (!claude.ready() || aiPending ? ' disabled' : '') + '>英訳する</button></div></form>' +
    aiStatus() + translationOptions.map((item, index) => '<div class="fix stack compact"><p class="english" lang="en">' +
      esc(item.en) + '</p><p class="help">' + esc(item.nuance_ja) + '</p><div>' +
      button('復習に追加', 'save-translation', { value: index }) + '</div></div>').join('') +
    '</section><section class="panel stack"><h2>自分で英語を入力</h2><form class="form" data-form="my-phrase">' +
    '<label class="field">英文<input name="english" lang="en" required maxlength="2000"></label>' +
    '<label class="field">日本語訳・ヒント（任意）<input name="japanese" maxlength="2000"></label>' +
    '<div><button class="button primary" type="submit">復習に追加</button></div></form></section></div><div>' +
    button('AI会話のメニューに戻る', 'ai-home', { disabled: aiPending }) + '</div>';
}

function voiceOptions() {
  const options = [['', '端末の既定（米国英語を優先）'],
    ...voice.voices().map(item => [item.voiceURI, item.name + '（' + (/^en[-_]us$/i.test(item.lang) ? '米国英語' : '英国英語') + '）'])];
  const current = state.settings.voice;
  if (current && !options.some(([id]) => id === current)) options.push([current, '保存済みの音声（現在は利用できません）']);
  return options;
}

function settingsPage() {
  const { settings } = state;
  return heading('設定') + '<div class="columns"><section class="panel stack"><h2>学習の設定</h2>' +
    '<form class="form" data-form="settings">' +
    '<label class="field">あなたの英語名<input name="name" maxlength="60" lang="en" value="' + esc(settings.name) +
    '" placeholder="例　Alex"></label>' + select('読み上げ音声', 'voice', voiceOptions(), settings.voice, 'settings-voice') + audioHelp() +
    '<label class="field">読み上げ速度（倍）<input name="speed" type="number" min="0.5" max="1.5" step="0.05" required value="' +
    esc(settings.speed) + '"></label>' +
    '<label class="check"><input name="autoSpeak" type="checkbox"' + (settings.autoSpeak ? ' checked' : '') + '>AIの返答を自動で読み上げる</label>' +
    '<label class="check"><input name="showJa" type="checkbox"' + (settings.showJa ? ' checked' : '') + '>AIの返答の和訳を表示する</label>' +
    (inArtifact ? '' : select('テーマ', 'theme', [['auto', '自動'], ['light', 'ライト'], ['dark', 'ダーク']], device.theme)) +
    '<label class="field">1日の新規カード上限<input name="newLimit" type="number" min="0" max="100" step="1" required value="' +
    esc(settings.newLimit) + '"></label><div><button class="button primary" type="submit">学習設定を保存</button></div></form></section>' +
    (inArtifact ? planSection() : apiSection()) + '</div>' + dataSection();
}

function planSection() {
  const status = {
    checking: '確認しています…', ready: '使えます', off: 'この表示では使えません（claude.ai にサインインして開いてください）',
    denied: 'Claudeの利用が許可されていないため使えません',
  }[claude.status()];
  return '<section class="panel stack"><h2>Claude（AI機能）</h2>' +
    '<p class="help">claude.ai 版では、あなたのClaudeのプランでAIが動きます。APIキーや料金の設定は要りません（プランの利用上限にはカウントされます）。</p>' +
    '<p class="help">初めてAIを使うときに、このページがClaudeを使うことの許可を確認する画面が出ます。</p>' +
    '<p class="help">Claudeには練習で使う会話文・場面設定・英訳の入力を送信します。学習記録は送信しません。</p>' +
    '<div class="notice">AI機能：' + esc(status) + '</div></section>';
}

function apiSection() {
  return '<section class="panel stack"><h2>Claude API</h2><p class="help">APIキーはこのブラウザ内に保存され、バックアップには含まれません。共用端末では使用をお控えください。</p>' +
    '<p class="help">Claudeには練習で使う会話文・場面設定・英訳の入力を送信します。録音や学習記録は送信しません。</p>' +
    '<p><a href="https://console.anthropic.com/" target="_blank" rel="noopener noreferrer">AnthropicでAPIキーを発行する</a></p>' +
    '<form class="form" data-form="api-settings"><label class="field">APIキー<input name="apiKey" id="api-key" type="password" autocomplete="off" maxlength="500"' +
    (device.ai.key ? ' placeholder="設定済み・入力すると更新"' : '') + '></label>' +
    select('モデル', 'model', Object.entries(claude.MODELS).map(([id, model]) => [id, model.label]), device.ai.model) +
    '<label class="field">1日の利用上限回数<input name="limit" type="number" min="1" max="10000" step="1" required value="' +
    esc(device.ai.limit) + '"></label><div class="actions"><button class="button primary" type="submit">API設定を保存</button>' +
    button('キーを削除', 'delete-key', { disabled: !device.ai.key || aiPending }) + '</div></form>' +
    '<div class="notice tabular">今日の利用 ' + esc(device.ai.usage.calls) + ' / ' + esc(device.ai.limit) +
    '回　·　概算 ' + esc(claude.estimate().toFixed(5)) + ' USD</div><div>' +
    button('接続テスト', 'test-api', { disabled: !device.ai.key || aiPending }) + '</div>' + aiStatus() + '</section>';
}

const CONFIRMATIONS = {
  import: ['現在の学習データ' + (inArtifact ? '' : 'と録音') + 'を、バックアップの内容で置き換えますか？', '置き換える'],
  erase: [inArtifact ? 'Claudeアカウントに保存された学習記録と設定を消去しますか？' : 'このブラウザの学習記録・録音・設定・APIキーを消去しますか？', '消去する'],
  erase2: ['消去すると、バックアップがないデータは元に戻せません。本当に消去しますか？', '本当に消去する'],
};

function confirmView() {
  if (!confirmation) return '';
  const [message, label] = CONFIRMATIONS[confirmation.kind];
  return '<div class="notice stack compact" role="alertdialog" aria-labelledby="confirm-text"><p id="confirm-text"><strong>' + esc(message) +
    '</strong></p><div class="actions">' + button(label, 'confirm-yes', { kind: 'danger', disabled: settingsBusy }) +
    button('やめる', 'confirm-no', { disabled: settingsBusy }) + '</div></div>';
}

function dataSection() {
  return '<section class="panel stack"><h2>データ</h2>' + (inArtifact ?
    '<p class="help">学習の記録はClaudeアカウントに保存されます。同じアカウントなら、スマホやパソコンなど別の端末でも続きから練習できます。</p>' +
    '<p class="help">ブラウザ版（ホーム画面アプリ）とは記録が別です。移したいときは、バックアップのコピーと読み込みを使ってください。claude.ai 版では録音は読み込まれません。</p>' :
    '<p class="help">データはブラウザ（およびホーム画面アプリ）ごとに保存されます。iOSのSafariとホーム画面版では、別々に保存されます。</p>' +
    '<label class="check"><input type="checkbox" id="with-audio">バックアップに録音を含める</label>') +
    '<div class="actions">' +
    (inArtifact ? button('バックアップをコピー', 'copy-backup', { disabled: settingsBusy })
      : button('バックアップを書き出す', 'export', { disabled: settingsBusy })) +
    button('バックアップから読み込む', 'pick-backup', { disabled: settingsBusy }) +
    '<input type="file" id="backup-file" accept=".json,application/json" hidden>' +
    button('全データを消去', 'erase', { kind: 'danger', disabled: settingsBusy || aiPending }) + '</div>' + confirmView() +
    (copiedBackup ? '<label class="field">バックアップの内容（全選択してコピーし、メモなどに保存してください）' +
      '<textarea id="backup-copy" readonly rows="5">' + esc(copiedBackup) + '</textarea></label>' : '') +
    '<details><summary>コピーしたバックアップを貼り付けて読み込む</summary><div class="form">' +
    '<label class="field">バックアップの内容<textarea id="backup-text" rows="5" spellcheck="false" autocomplete="off"></textarea></label>' +
    '<div>' + button('貼り付けた内容を読み込む', 'paste-backup', { disabled: settingsBusy }) + '</div></div></details></section>';
}

function setPractice(view) {
  releaseMedia();
  practiceView = view;
  if (view !== 'shadow') shadowSession = null;
  if (view !== 'talk') talkSession = null;
  go('practice');
  window.scrollTo(0, 0);
}

function startShadow(items, dayNo = state.curDay) {
  shadowSession = {
    items, dayNo, index: 0, showEn: true, showJa: true, rate: 1, graded: false, result: null,
  };
  setPractice('shadow');
}

function submitShadow(input, spoken = false) {
  const session = shadowSession;
  const card = session?.items[session.index];
  if (!card || activeCapture) return;
  if (input === '') { tell('英文を入力してください。'); return; }
  voice.stopRecognition();
  stopPlayback();
  const result = input === null ? null : voice.compare(card.en, input);
  if (result && result.score < 70) store.putWeak(card.en, card.ja, 'shadow', card.cat);
  store.record('shadow', { id: card.id, score: result?.score ?? null, speech: Number(spoken || input === null) }, session.dayNo);
  session.graded = true;
  session.result = result;
  render();
  announcer.textContent = scoreLabel(result?.score ?? null);
}

function startTalk(scenario, chosenMode, dayNo = state.curDay) {
  talkSession = {
    scenario, mode: chosenMode, dayNo, index: 0, showPartner: false, showTarget: false,
    graded: false, result: null, scores: [], speech: 0, playing: false, finished: false,
  };
  setPractice('talk');
  if (scenario.lines[0][0] === 'ai') playTalk();
}

async function playTalk(example = false) {
  const session = talkSession;
  const index = session.index;
  const [who, line] = session.scenario.lines[index];
  if ((example && who !== 'user') || (!example && who !== 'ai') || !voice.canSpeak() || session.playing) return;
  session.playing = true;
  const playback = playedText(nameLine(line));
  render();
  const played = await playback;
  if (session !== talkSession || index !== session.index || route !== 'practice') return;
  session.playing = false;
  render();
  if (!played) announcer.textContent = '再生を停止しました。もう一度再生できます。';
}

function submitTalk(input, spoken = false) {
  const session = talkSession;
  if (!session || session.scenario.lines[session.index][0] !== 'user' || session.playing) return;
  if (input === '') { tell('英文を入力してください。'); return; }
  voice.stopRecognition();
  stopPlayback();
  const [, en, ja] = session.scenario.lines[session.index];
  const result = input === null ? null : voice.compare(nameLine(en), input);
  if (result && result.score < 70) store.putWeak(nameLine(en), nameLine(ja), 'talk', session.scenario.cat);
  session.result = result;
  session.graded = true;
  if (spoken || input === null) session.speech++;
  render();
  announcer.textContent = scoreLabel(result?.score ?? null);
}

function nextTalk() {
  const session = talkSession;
  if (!session || session.finished || session.playing) return;
  const who = session.scenario.lines[session.index][0];
  if (who === 'user') {
    if (!session.graded) return;
    if (session.result) session.scores.push(session.result.score);
  }
  voice.stopRecognition();
  stopPlayback();
  if (session.index + 1 === session.scenario.lines.length) {
    session.finished = true;
    session.average = session.scores.length ? Math.round(session.scores.reduce((a, b) => a + b, 0) / session.scores.length) : null;
    store.record('talk', { id: session.scenario.id, score: session.average, speech: session.speech }, session.dayNo);
    render();
    window.scrollTo(0, 0);
    return;
  }
  session.index++;
  session.showPartner = false;
  session.showTarget = false;
  session.graded = false;
  session.result = null;
  render();
  if (session.scenario.lines[session.index][0] === 'ai') playTalk();
}

async function capture(kind, cat) {
  if (activeCapture) return;
  const session = shadowSession;
  const card = session?.items[session.index];
  const capturedDay = state.curDay;
  const label = benchmarkLabel;
  const date = store.dateKey();
  if (kind === 'shadow' && !voice.canRecord()) {
    if (card) playedText(card.en, session.rate);
    return;
  }
  if (!voice.canRecord()) return;
  stopPlayback();
  voice.stopRecognition();
  const job = { kind, controller: null, cancelled: false };
  activeCapture = job;
  if (kind === 'benchmark') benchmarkRecording = cat;
  render();
  try {
    const recording = await voice.startRecording();
    job.controller = recording;
    if (job.cancelled) {
      recording.stop();
      return;
    }
    if (kind === 'shadow' && card && voice.canSpeak()) {
      playedText(card.en, session.rate).then(played => {
        if (played && activeCapture === job) recording.stop();
      });
    }
    const blob = await recording.done;
    if (job.cancelled) return;
    const id = kind === 'shadow' ? 'shadow-' + card.id : 'bench-' + store.newId();
    await store.putAudio(id, blob);
    if (kind === 'shadow') {
      state.shadowAudio[card.id] = id;
      if (loadedAudio.has(id)) URL.revokeObjectURL(loadedAudio.get(id));
      loadedAudio.delete(id);
    } else {
      state.benchmarks.push({ id, label, dayNo: capturedDay, date, audioKey: id, cat });
    }
    store.save();
    tell('録音を保存しました。');
  } catch (error) {
    if (!job.cancelled) {
      tell(error.message);
      if (kind === 'shadow' && card) playedText(card.en, session.rate);
    }
  } finally {
    if (activeCapture === job) {
      activeCapture = null;
      benchmarkRecording = null;
      render();
    }
  }
}

async function alternateShadow() {
  const session = shadowSession;
  const card = session.items[session.index];
  const key = state.shadowAudio[card.id];
  if (!key || activeCapture) return;
  const element = [...screen.querySelectorAll('audio')].find(item => item.dataset.audio === key);
  if (!element?.getAttribute('src')) { tell('録音データが見つかりません。'); return; }
  const played = await playedText(card.en, session.rate);
  if (!played || !element.isConnected || shadowSession !== session) return;
  element.currentTime = 0;
  try { await element.play(); } catch { tell('録音の再生ボタンを押してください。'); }
}

async function listenFor(field, target) {
  const input = document.getElementById(field);
  if (!input || activeListening || activeCapture) return;
  const details = input.closest('details');
  if (details) details.open = true;
  if (!voice.canRecognize()) {
    input.focus();
    return;
  }
  stopPlayback();
  const button = document.activeElement;
  activeListening = true;
  if (button?.tagName === 'BUTTON') button.setAttribute('aria-busy', 'true');
  announcer.textContent = '音声を聞いています。';
  tell('音声を聞いています。');
  try {
    const text = await voice.recognize(value => {
      const current = document.getElementById(field);
      if (!current?.isConnected) return;
      current.value = value;
      announcer.textContent = '認識中　' + value;
    });
    const current = document.getElementById(field);
    if (!text || !current?.isConnected) return;
    if (target === 'shadow') submitShadow(text, true);
    if (target === 'talk') submitTalk(text, true);
    if (target === 'review') revealReview(text, true);
    if (target === 'ai') {
      aiDraft = text;
      aiSpokenDraft = true;
      current.value = text;
    }
    tell('音声を認識しました。');
  } catch (error) {
    const current = document.getElementById(field);
    if (current?.isConnected) {
      tell(error.message + ' キーボードで入力できます。');
      if (current.closest('details')) current.closest('details').open = true;
      current.focus();
    }
  } finally {
    activeListening = false;
    button?.removeAttribute('aria-busy');
  }
}

function startReview(chosenDeck, dayNo = state.curDay, daily = false, allWeak = false) {
  let queue;
  if (allWeak) {
    const known = store.allCards().filter(card => card.weak && state.srs[card.id]);
    const ids = new Set(known.map(card => card.id));
    queue = [...known, ...store.dueCards('weak').filter(card => !ids.has(card.id))];
  } else {
    queue = store.dueCards(chosenDeck, store.dateKey(), store.curriculum(dayNo).cat);
  }
  if (daily) {
    const already = new Set(state.day.review);
    queue = queue.filter(card => !already.has(card.id)).slice(0, Math.max(0, store.reviewGoal() - already.size));
  }
  reviewSession = {
    kind: 'cards', queue, dayNo, seen: new Set(), revealed: false, result: null, spoke: false,
    title: daily ? '毎日のフレーズ' : DECKS[chosenDeck],
  };
  go('review');
  window.scrollTo(0, 0);
}

function revealReview(input = null, spoken = false, self = false) {
  const session = reviewSession;
  const card = session?.queue?.[0];
  if (!card || session.revealed) return;
  if (input === '') { tell('英文を入力してください。'); return; }
  session.revealed = true;
  session.result = input === null ? null : voice.compare(card.en, input);
  session.spoke = spoken || self;
  voice.stopRecognition();
  render();
  announcer.textContent = session.result ? scoreLabel(session.result.score) : '答えを表示しました。';
  playedText(card.en);
  screen.querySelector('[data-act="card-grade"]')?.focus({ preventScroll: true });
}

function rateCard(rating) {
  const session = reviewSession;
  const card = session?.queue?.[0];
  if (!card || !session.revealed) return;
  stopPlayback();
  session.queue.shift();
  if (store.grade(card, rating, session.dayNo, Number(session.spoke))) {
    session.seen.add(card.id);
    if (rating === 'again') session.queue.push(card);
  } else {
    tell('今日の新規カード上限に達しました。');
  }
  session.revealed = false;
  session.result = null;
  session.spoke = false;
  render();
  screen.querySelector('[data-act="card-reveal"]')?.focus({ preventScroll: true });
}

function selectedConversation() {
  return ((route === 'records' || aiView === 'history') && state.aiHist.find(item => item.id === historyId)) || aiConversation;
}

function savePhrase(en, ja, source = 'ai') {
  if (typeof en !== 'string' || !store.addPhrase(en, ja || '', source)) {
    tell('保存できる英文を入力してください。');
    return false;
  }
  drawNav();
  tell('復習カードに保存しました。');
  return true;
}

async function withAI(work, completed) {
  if (aiPending) return;
  const context = route;
  aiError = '';
  aiPending = true;
  render();
  try {
    const result = await work();
    completed(result, route === context);
  } catch (error) {
    if (error.cancelled) tell('Claudeへの問い合わせを中止しました。');
    // AI機能が使えなくなったときは、画面上部の案内だけを出す。
    else if (route === context) aiError = claude.ready() ? error.message : '';
    else tell(error.message);
  } finally {
    aiPending = false;
    if (route === context || route === 'options' || route === 'ai') render();
    else drawNav();
  }
}

function scrollToReply() {
  requestAnimationFrame(() => {
    if (route === 'ai' && aiView === 'chat') {
      const reply = document.querySelector('.reply-form') || screen.querySelector('[data-act="ai-review"]');
      reply?.scrollIntoView({ block: 'nearest' });
    }
  });
}

function openPhrases() {
  aiView = 'translate';
  aiError = '';
  go('ai');
  window.scrollTo(0, 0);
}

function tick() {
  const now = Date.now();
  const elapsed = Math.min(20, Math.max(0, (now - timingLast) / 1000));
  if (route === 'practice' && ['shadow', 'talk', 'benchmark'].includes(practiceView) ||
    route === 'review' && reviewSession?.kind === 'cards' ||
    route === 'ai' && aiView === 'chat' && aiConversation && !aiConversation.review) {
    if (timingVisible) timingSeconds += elapsed;
    const seconds = Math.floor(timingSeconds);
    if (seconds) {
      store.addStudyTime(seconds);
      timingSeconds -= seconds;
    }
  }
  timingLast = now;
  timingVisible = !document.hidden;
}

let timingVisible = !document.hidden;

const actions = {
  'today-shadow': () => {
    const items = store.curriculum(state.curDay).shadows;
    const remaining = items.filter(card => !state.day.shadow.includes(card.id));
    startShadow(remaining.length ? remaining : items);
  },
  'today-talk': () => {
    const lesson = store.curriculum(state.curDay);
    startTalk(lesson.scenario, lesson.mode);
  },
  'today-review': () => startReview('all', state.curDay, state.day.review.length < store.reviewGoal()),
  'today-ai': () => go('ai'),
  'advance-day': () => { if (store.advanceDay()) render(); },
  'practice-menu': () => setPractice('menu'),
  'open-calendar': () => setPractice('calendar'),
  'choose-day': value => { chosenDay = Number(value); setPractice('lesson'); },
  'lesson-shadow': () => startShadow(store.curriculum(chosenDay).shadows, chosenDay),
  'lesson-talk': () => {
    const lesson = store.curriculum(chosenDay);
    startTalk(lesson.scenario, lesson.mode, chosenDay);
  },
  'lesson-review': () => startReview('all', chosenDay, true),
  'shadow-list': () => setPractice('shadow-list'),
  'talk-list': () => setPractice('talk-list'),
  category: value => { category = value; render(); },
  'weak-filter': () => { weakOnly = !weakOnly; render(); },
  'talk-mode': value => { mode = value; render(); },
  'start-talk': value => startTalk(SCENARIOS.find(item => item.id === value), mode),
  'start-shadow-one': value => startShadow([store.SHADOW_CARDS.find(card => card.id === value)]),
  'shadow-en': () => { shadowSession.showEn = !shadowSession.showEn; render(); },
  'shadow-ja': () => { shadowSession.showJa = !shadowSession.showJa; render(); },
  'shadow-weak': () => {
    const card = shadowSession.items[shadowSession.index];
    if (state.weak[card.id]) store.removeWeak(card.id);
    else store.putWeak(card.en, card.ja, 'shadow', card.cat);
    render();
  },
  'shadow-play': () => { if (!activeCapture) playedText(shadowSession.items[shadowSession.index].en, shadowSession.rate); },
  'shadow-repeat': () => { if (!activeCapture) playedText(shadowSession.items[shadowSession.index].en, shadowSession.rate, true); },
  'stop-audio': stopPlayback,
  'shadow-record': () => capture('shadow'),
  'stop-capture': () => {
    if (!activeCapture?.controller) { tell('マイクへの接続を待っています。'); return; }
    stopPlayback();
    activeCapture.controller.stop();
  },
  'shadow-alternate': alternateShadow,
  'shadow-mic': () => {
    if (voice.isSpeaking()) {
      tell('再生が終わってから採点します。リピート中は再生を停止してください。');
      return;
    }
    listenFor('shadow-input', 'shadow');
  },
  'shadow-self': () => submitShadow(null),
  'shadow-next': () => {
    if (!shadowSession.graded) return;
    stopPlayback();
    voice.stopRecognition();
    shadowSession.index++;
    shadowSession.result = null;
    shadowSession.graded = false;
    render();
    window.scrollTo(0, 0);
  },
  'talk-play': () => playTalk(),
  'talk-next': nextTalk,
  'talk-mic': () => listenFor('talk-input', 'talk'),
  'talk-example': () => playTalk(true),
  'talk-self': () => submitTalk(null),
  'show-partner': () => { talkSession.showPartner = !talkSession.showPartner; render(); },
  'show-target': () => { talkSession.showTarget = !talkSession.showTarget; render(); },
  'open-bench': value => {
    const day = Number(value) || state.curDay;
    benchmarkLabel = MILESTONES.filter(label => label <= day).at(-1);
    setPractice('benchmark');
  },
  'bench-label': value => { benchmarkLabel = Number(value); render(); },
  'bench-play': value => {
    if (!activeCapture) playedText(BENCHMARK.find(([cat]) => cat === value)[1]);
  },
  'bench-record': value => capture('benchmark', value),
  deck: value => { deck = value; render(); },
  'start-review': () => startReview(deck),
  'review-home': () => {
    stopPlayback(); voice.stopRecognition();
    reviewSession = null; render();
  },
  'weak-list': () => { reviewSession = { kind: 'weak-list' }; render(); },
  'weak-practice': () => startReview('weak', state.curDay, false, true),
  'weak-play': value => playedText(state.weak[value].en),
  'weak-remove': value => { store.removeWeak(value); render(); },
  'card-play': () => playedText(reviewSession.queue[0].en),
  'card-reveal': (_, element) => revealReview(null, false, element.textContent.includes('自己評価')),
  'card-mic': () => listenFor('review-input', 'review'),
  'card-grade': rateCard,
  'log-date': value => {
    logDate = value;
    render();
    document.querySelector('#daily-log').scrollIntoView({ block: 'nearest' });
    announcer.textContent = dateLabel(value) + 'の学習ログを表示しました。';
  },
  history: value => {
    aiView = route === 'ai' ? 'history' : aiView;
    historyId = value;
    render();
    window.scrollTo(0, 0);
  },
  'history-back': () => {
    stopPlayback();
    historyId = null;
    if (route === 'ai') aiView = 'menu';
    render();
    window.scrollTo(0, 0);
  },
  'ai-home': () => {
    releaseMedia();
    aiView = 'menu'; aiError = ''; aiConversation = null; aiDraft = '';
    render(); window.scrollTo(0, 0);
  },
  'ai-ja': () => { state.settings.showJa = !state.settings.showJa; store.save(); render(); },
  'ai-mic': () => listenFor('ai-reply', 'ai'),
  'ai-play': value => playedText(selectedConversation().turns[Number(value)].ai.reply),
  'use-hint': value => {
    const [turn, hint] = value.split(':').map(Number);
    const input = document.querySelector('#ai-reply');
    if (!input) return;
    aiDraft = aiConversation.turns[turn].ai.hints[hint];
    aiSpokenDraft = false;
    input.value = aiDraft;
    input.focus();
  },
  'save-feedback': value => {
    const { better, note_ja } = selectedConversation().turns[Number(value)].ai.feedback;
    savePhrase(better, note_ja);
  },
  'save-hint': value => {
    const [turn, hint] = value.split(':').map(Number);
    savePhrase(selectedConversation().turns[turn].ai.hints[hint], '');
  },
  'save-ai-fix': value => {
    const fix = selectedConversation().review.fixes[Number(value)];
    savePhrase(fix.better, fix.why_ja);
  },
  'save-ai-phrase': value => {
    const phrase = selectedConversation().review.phrases[Number(value)];
    savePhrase(phrase.en, phrase.ja);
  },
  'save-ai-all': () => {
    const { fixes, phrases } = selectedConversation().review;
    fixes.forEach(item => store.addPhrase(item.better, item.why_ja, 'ai'));
    phrases.forEach(item => store.addPhrase(item.en, item.ja, 'ai'));
    drawNav();
    tell('改善文とフレーズを復習カードに保存しました。');
  },
  'ai-review': () => {
    const conversation = aiConversation;
    return withAI(() => claude.review(conversation), (review, visible) => {
      conversation.review = review;
      store.saveHistory(conversation);
      if (visible) window.scrollTo(0, 0);
    });
  },
  'open-phrases': openPhrases,
  'save-translation': value => {
    const item = translationOptions[Number(value)];
    savePhrase(item.en, item.source);
  },
  'delete-key': () => {
    device.ai.key = '';
    aiError = '';
    store.flush();
    render();
    tell('APIキーを削除しました。');
  },
  'test-api': () => withAI(claude.testConnection, () => tell('Claudeに接続できました。')),
  'ai-cancel': () => claude.cancel(),
  export: exportData,
  'copy-backup': copyBackup,
  'pick-backup': () => document.querySelector('#backup-file').click(),
  'paste-backup': () => {
    const text = document.querySelector('#backup-text')?.value.trim();
    if (!text) { tell('バックアップの内容を貼り付けてください。'); return; }
    return prepareImport(text);
  },
  erase: eraseData,
  'confirm-yes': confirmYes,
  'confirm-no': () => { confirmation = null; render(); },
};

const forms = {
  shadow: data => submitShadow(data.get('shadow-input').trim()),
  talk: data => submitTalk(data.get('talk-input').trim()),
  review: data => revealReview(data.get('review-input').trim()),
  'ai-start': data => {
    const role = AI_ROLES.find(item => item.id === data.get('ai-role'));
    const level = AI_LEVELS.find(item => item.id === data.get('ai-level'));
    const custom = role.id === 'custom' ? data.get('custom').trim() : '';
    if (role.id === 'custom' && !custom) { tell('場面設定を入力してください。'); return; }
    const conversation = {
      id: store.newId(), title: role.title, role: role.id, level: level.id, custom,
      date: store.dateKey(), dayNo: state.curDay, turns: [], review: null,
    };
    return withAI(() => claude.turn(conversation, role, level), (reply, visible) => {
      conversation.turns.push({ user: '', ai: reply });
      store.saveHistory(conversation);
      aiConversation = conversation;
      aiDraft = '';
      aiSpokenDraft = false;
      aiView = 'chat';
      if (visible && state.settings.autoSpeak) playedText(reply.reply);
      if (visible) scrollToReply();
    });
  },
  'ai-reply': data => {
    const input = data.get('reply').trim();
    if (!input) { tell('返信の英文を入力してください。'); return; }
    aiDraft = input;
    const spoken = aiSpokenDraft;
    const conversation = aiConversation;
    const role = AI_ROLES.find(item => item.id === conversation.role);
    const level = AI_LEVELS.find(item => item.id === conversation.level);
    return withAI(() => claude.turn(conversation, role, level, input), (reply, visible) => {
      conversation.turns.push({ user: input, ai: reply });
      store.record('ai', { id: conversation.id, speech: Number(spoken) }, conversation.dayNo);
      store.saveHistory(conversation);
      aiDraft = '';
      aiSpokenDraft = false;
      if (visible && state.settings.autoSpeak) playedText(reply.reply);
      if (visible) scrollToReply();
    });
  },
  translate: data => {
    const input = data.get('japanese').trim();
    if (!input) { tell('英訳したい日本語を入力してください。'); return; }
    translationInput = input;
    return withAI(() => claude.translate(input), result => {
      translationOptions = result.options.map(option => ({ ...option, source: input }));
    });
  },
  'my-phrase': (data, form) => {
    if (savePhrase(data.get('english'), data.get('japanese'), 'mine')) form.reset();
  },
  settings: data => {
    state.settings.name = data.get('name').trim();
    state.settings.speed = Number(data.get('speed'));
    state.settings.voice = data.get('voice');
    state.settings.autoSpeak = data.has('autoSpeak');
    state.settings.showJa = data.has('showJa');
    state.settings.newLimit = Number(data.get('newLimit'));
    if (data.has('theme')) device.theme = data.get('theme');
    store.syncDay();
    store.flush();
    render();
    tell('学習設定を保存しました。');
  },
  'api-settings': data => {
    const key = data.get('apiKey').trim();
    if (key) device.ai.key = key;
    device.ai.model = data.get('model');
    device.ai.limit = Number(data.get('limit'));
    aiError = '';
    store.flush();
    render();
    tell('API設定を保存しました。');
  },
};

let aiSpokenDraft = false;

async function exportData() {
  if (settingsBusy) return;
  const withAudio = document.querySelector('#with-audio').checked;
  settingsBusy = true;
  try {
    const backup = await store.exportBackup(withAudio);
    const address = URL.createObjectURL(backup);
    const link = document.createElement('a');
    link.href = address;
    link.download = 'glowtalk-backup-' + store.dateKey() + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(address), 10000);
    tell('バックアップを書き出しました。');
  } finally {
    settingsBusy = false;
  }
}

function resetAfterDataChange() {
  releaseMedia();
  aiConversation = null;
  aiView = 'menu';
  aiError = '';
  aiDraft = '';
  aiSpokenDraft = false;
  historyId = null;
  reviewSession = null;
  logDate = '';
  render();
}

function copyBackup() {
  if (settingsBusy) return;
  // クリックの直後にコピーする必要があるため、バックアップは同期的に作る。
  const text = store.backupText();
  let request;
  try {
    request = navigator.clipboard?.writeText(text);
  } catch {
    request = null;
  }
  const fallback = () => {
    copiedBackup = text;
    render();
    const area = document.querySelector('#backup-copy');
    area?.focus();
    area?.select();
    tell('自動でコピーできませんでした。表示された内容を全選択してコピーしてください。');
  };
  if (!request) { fallback(); return; }
  return request.then(() => {
    copiedBackup = '';
    render();
    tell('バックアップをコピーしました。メモなどに貼り付けて保存してください。');
  }, fallback);
}

async function importData(file) {
  if (!file || settingsBusy) return;
  if (file.size > store.BACKUP_LIMIT) { tell('80MBを超えるバックアップは読み込めません。'); return; }
  try {
    await prepareImport(await file.text());
  } finally {
    const input = document.querySelector('#backup-file');
    if (input) input.value = '';
  }
}

function prepareImport(text) {
  if (settingsBusy) return;
  try {
    confirmation = { kind: 'import', valid: store.validateBackup(text) };
  } catch (error) {
    confirmation = null;
    tell(error.message);
  }
  render();
  screen.querySelector('[data-act="confirm-yes"]')?.focus();
}

function eraseData() {
  if (settingsBusy || aiPending) return;
  confirmation = { kind: 'erase' };
  render();
  screen.querySelector('[data-act="confirm-yes"]')?.focus();
}

async function confirmYes() {
  const current = confirmation;
  if (!current || settingsBusy) return;
  if (current.kind === 'erase') {
    confirmation = { kind: 'erase2' };
    render();
    screen.querySelector('[data-act="confirm-no"]')?.focus();
    return;
  }
  if (current.kind === 'erase2' && aiPending) return;
  settingsBusy = true;
  render();
  try {
    if (current.kind === 'import') {
      await store.importBackup(current.valid);
      confirmation = null;
      resetAfterDataChange();
      tell('バックアップを読み込みました。');
    } else {
      await store.erase();
      confirmation = null;
      resetAfterDataChange();
      tell('全データを消去しました。');
    }
  } catch (error) {
    confirmation = null;
    tell(error.message || '操作を完了できませんでした。');
  } finally {
    settingsBusy = false;
    if (route === 'options') render();
  }
}

function run(action, ...args) {
  try {
    Promise.resolve(action(...args)).catch(error => tell(error.message || '操作を完了できませんでした。'));
  } catch (error) {
    tell(error.message || '操作を完了できませんでした。');
  }
}

screen.addEventListener('click', event => {
  const control = event.target.closest('[data-act]');
  if (!control || control.disabled) return;
  const action = actions[control.dataset.act];
  if (!action) return;
  tick();
  store.syncDay();
  run(action, control.dataset.val, control);
});

screen.addEventListener('keydown', event => {
  if (event.target.matches('g[data-act]') && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    run(actions[event.target.dataset.act], event.target.dataset.val);
  }
});

screen.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const action = forms[form.dataset.form];
  if (!action) return;
  tick();
  store.syncDay();
  run(action, new FormData(form), form);
});

screen.addEventListener('change', event => {
  const field = event.target;
  if (field.id === 'shadow-speed') shadowSession.rate = Number(field.value);
  if (field.id === 'ai-role') { aiRole = field.value; render(); }
  if (field.id === 'ai-level') aiLevel = field.value;
  if (field.id === 'backup-file') importData(field.files[0]);
});

screen.addEventListener('input', event => {
  const field = event.target;
  if (field.id === 'ai-custom') aiCustom = field.value;
  if (field.id === 'ai-reply') { aiDraft = field.value; aiSpokenDraft = false; }
  if (field.id === 'translate-input') translationInput = field.value;
});

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#main').focus();
});
window.addEventListener('hashchange', onRoute);
window.addEventListener('glowtalk-warning', refreshWarnings);
// 入力中の文字とカーソル位置を保ったまま、画面を描き直す。
function refreshView() {
  if (!route || activeCapture || activeListening) return;
  const input = document.activeElement;
  if (screen.contains(input) && input.matches('input[type="text"], input:not([type]), textarea')) {
    const { id, value, selectionStart, selectionEnd } = input;
    render();
    const restored = id && document.getElementById(id);
    if (restored) {
      restored.value = value;
      restored.focus({ preventScroll: true });
      restored.setSelectionRange(selectionStart, selectionEnd);
    }
  } else render();
}

window.addEventListener('glowtalk-voices', () => {
  const select = document.querySelector('#settings-voice');
  if (select) {
    const current = select.value;
    select.innerHTML = voiceOptions().map(([value, label]) => option(value, label, current)).join('');
    return;
  }
  refreshView();
});
window.addEventListener('glowtalk-ai', () => {
  if (route === 'ai' || route === 'options') refreshView();
});
window.addEventListener('glowtalk-remote', () => {
  if (!route) return;
  confirmation = null;
  resetAfterDataChange();
  tell('ほかの端末で練習した記録を読み込みました。');
});
document.addEventListener('visibilitychange', () => {
  tick();
  if (document.hidden) store.flush();
  else if (state.day.date !== store.dateKey()) { store.syncDay(); render(); }
});
window.addEventListener('pagehide', () => { tick(); store.flush(); releaseMedia(); });
setInterval(() => {
  tick();
  if (!document.hidden && state.day.date !== store.dateKey()) { store.syncDay(); render(); }
}, 10000);

async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    const update = document.querySelector('#update');
    let reloading = false;
    let hadController = Boolean(navigator.serviceWorker.controller);
    const offerUpdate = () => { update.hidden = !(registration.waiting && navigator.serviceWorker.controller); };
    offerUpdate();
    registration.addEventListener('updatefound', () => {
      const next = registration.installing;
      next?.addEventListener('statechange', offerUpdate);
    });
    update.addEventListener('click', () => {
      if (!registration.waiting) return;
      reloading = true;
      registration.waiting.postMessage('glowtalk-activate');
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || hadController) {
        store.flush();
        location.reload();
      } else {
        hadController = Boolean(navigator.serviceWorker.controller);
        offerUpdate();
      }
    });
  } catch {
    tell('オフライン用のアプリデータを保存できませんでした。');
  }
}

store.ready.then(() => {
  started = true;
  onRoute();
  // claude.ai のページでは Service Worker（オフライン用）を使えない。
  if (!inArtifact) registerWorker();
});
