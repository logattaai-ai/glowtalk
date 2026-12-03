import { inArtifact } from './env.js';

const synthesis = globalThis.speechSynthesis;
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
let speechRun;
let recognitionRun;
let recordingRun;
let availableVoices = [];

export function voices() {
  return availableVoices;
}

function refreshVoices() {
  availableVoices = (synthesis?.getVoices() || []).filter(voice => /^en[-_](us|gb)$/i.test(voice.lang));
  window.dispatchEvent(new Event('glowtalk-voices'));
}

synthesis?.addEventListener('voiceschanged', refreshVoices);
refreshVoices();

export const canSpeak = () => Boolean(synthesis && availableVoices.length);
export const isSpeaking = () => Boolean(speechRun);
// claude.ai のページではマイクを使えないため、音声認識と録音はオフにする。
export const canRecognize = () => !inArtifact && Boolean(Recognition);
export const canRecord = () => !inArtifact && Boolean(globalThis.MediaRecorder && navigator.mediaDevices?.getUserMedia);

export function stopSpeech() {
  const run = speechRun;
  speechRun = undefined;
  if (run) {
    clearInterval(run.keepAlive);
    clearTimeout(run.timeout);
    run.resolve(false);
  }
  synthesis?.cancel();
}

export function speak(text, { voice: voiceId = '', rate = 1, repeat = false } = {}) {
  stopSpeech();
  if (!canSpeak() || !text.trim()) return Promise.resolve(false);
  stopRecognition();
  const voice = availableVoices.find(item => item.voiceURI === voiceId)
    || availableVoices.find(item => /^en[-_]us$/i.test(item.lang) && item.default)
    || availableVoices.find(item => /^en[-_]us$/i.test(item.lang)) || availableVoices[0];
  const chunks = text.match(/[^.!?…]+(?:[.!?…]+|$)/gu)?.map(part => part.trim()).filter(Boolean) || [text];
  return new Promise(resolve => {
    const run = { resolve };
    speechRun = run;
    const finish = played => {
      if (speechRun !== run) return;
      clearInterval(run.keepAlive);
      clearTimeout(run.timeout);
      speechRun = undefined;
      if (!played) synthesis.cancel();
      resolve(played);
    };
    const play = (index = 0) => {
      if (speechRun !== run) return;
      if (index === chunks.length) {
        if (repeat) run.timeout = setTimeout(play, 550);
        else finish(true);
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = Math.min(2, Math.max(0.4, rate));
      utterance.onend = () => {
        clearTimeout(run.timeout);
        play(index + 1);
      };
      utterance.onerror = () => finish(false);
      run.timeout = setTimeout(() => finish(false), Math.max(12000, chunks[index].length * 200 / utterance.rate));
      synthesis.speak(utterance);
    };
    run.keepAlive = setInterval(() => {
      if (synthesis.speaking && !synthesis.paused) {
        synthesis.pause();
        synthesis.resume();
      }
    }, 9000);
    play();
  });
}

const recognitionErrors = {
  'not-allowed': 'マイクの使用が許可されていません。',
  'service-not-allowed': 'このブラウザでは音声認識サービスを使えません。',
  'audio-capture': 'マイクから音声を取得できません。',
  'no-speech': '声を検出できませんでした。',
  network: '音声認識サービスに接続できません。',
  aborted: '音声認識を中断しました。',
  'language-not-supported': 'このブラウザで英語の音声認識を使えません。',
};

export function stopRecognition() {
  recognitionRun?.cancel();
}

export function recognize(onInterim = () => {}) {
  if (!Recognition) return Promise.reject(new Error('このブラウザでは音声認識を使えません。'));
  stopSpeech();
  stopRecognition();
  return new Promise((resolve, reject) => {
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;
    let preview = '';
    let timer;
    let settled = false;
    const finish = (value, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (recognitionRun === run) recognitionRun = undefined;
      try { recognition.abort(); } catch { /* The service has already stopped. */ }
      if (error) reject(new Error(error));
      else resolve(value);
    };
    const quiet = () => finish('', recognitionErrors['no-speech']);
    const run = { cancel: () => finish('') };
    recognitionRun = run;
    recognition.onresult = event => {
      preview = Array.from(event.results, result => result[0].transcript).join(' ').trim();
      onInterim(preview);
      if (event.results[event.results.length - 1]?.isFinal && preview) finish(preview);
      else {
        clearTimeout(timer);
        timer = setTimeout(quiet, 8000);
      }
    };
    recognition.onerror = event => finish('', recognitionErrors[event.error] || '音声認識に失敗しました。');
    recognition.onend = () => preview ? finish(preview) : quiet();
    timer = setTimeout(quiet, 8000);
    try {
      recognition.start();
    } catch {
      finish('', '音声認識を開始できませんでした。');
    }
  });
}

export async function startRecording() {
  if (!canRecord()) throw new Error('このブラウザでは録音できません。');
  if (recordingRun) throw new Error('録音はすでに始まっています。');
  const run = { cancelled: false };
  recordingRun = run;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (run.cancelled) throw new Error('録音を中止しました。');
    const mime = ['audio/webm;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported?.(type));
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks = [];
    let timeout;
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || '' }));
      recorder.onerror = () => reject(new Error('録音に失敗しました。'));
    });
    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop();
      return done;
    };
    run.stop = stop;
    recorder.start();
    timeout = setTimeout(stop, 45000);
    const cleanup = () => {
      clearTimeout(timeout);
      stream.getTracks().forEach(track => track.stop());
      if (recordingRun === run) recordingRun = undefined;
    };
    done.then(cleanup, cleanup);
    return { stop, done };
  } catch (error) {
    stream?.getTracks().forEach(track => track.stop());
    if (recordingRun === run) recordingRun = undefined;
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      throw new Error('マイクの使用が許可されていません。');
    }
    if (error.name === 'NotFoundError') throw new Error('録音に使えるマイクが見つかりません。');
    throw new Error(run.cancelled ? '録音を中止しました。' : '録音を開始できませんでした。');
  }
}

export function stopRecording() {
  if (!recordingRun) return;
  recordingRun.cancelled = true;
  recordingRun.stop?.();
}

const contractions = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is', "what's": 'what is',
  "there's": 'there is', "who's": 'who is', "here's": 'here is', "where's": 'where is',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'd": 'i would', "you'd": 'you would', "he'd": 'he would', "she'd": 'she would',
  "we'd": 'we would', "they'd": 'they would', "it'd": 'it would', "that'd": 'that would',
  "i'll": 'i will', "you'll": 'you will', "he'll": 'he will', "she'll": 'she will',
  "we'll": 'we will', "they'll": 'they will', "it'll": 'it will', "that'll": 'that will',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "isn't": 'is not',
  "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
  "can't": 'can not', cannot: 'can not', "won't": 'will not', "wouldn't": 'would not',
  "couldn't": 'could not', "shouldn't": 'should not', "haven't": 'have not',
  "hasn't": 'has not', "hadn't": 'had not', "let's": 'let us',
};

const numbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
  'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function spellNumber(token) {
  const number = Number(token);
  if (!/^\d{1,3}$/.test(token)) return token;
  if (number < 20) return numbers[number];
  if (number < 100) return tens[Math.floor(number / 10)] + (number % 10 ? ' ' + numbers[number % 10] : '');
  return numbers[Math.floor(number / 100)] + ' hundred' + (number % 100 ? ' ' + spellNumber(String(number % 100)) : '');
}

function words(text) {
  return (text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, hour, minute) => hour + (minute === '00' ? '' : ' ' + minute))
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [])
    .flatMap(word => (Object.prototype.hasOwnProperty.call(contractions, word) ? contractions[word] : spellNumber(word)).split(' '));
}

export function compare(expected, spoken) {
  const target = words(expected).slice(0, 250);
  const actual = words(spoken).slice(0, 350);
  const matrix = Array.from({ length: target.length + 1 }, () => new Uint16Array(actual.length + 1));
  for (let i = target.length - 1; i >= 0; i--) {
    for (let j = actual.length - 1; j >= 0; j--) {
      matrix[i][j] = target[i] === actual[j] ? matrix[i + 1][j + 1] + 1
        : Math.max(matrix[i + 1][j], matrix[i][j + 1]);
    }
  }
  let j = 0;
  const different = [];
  const marked = target.map((word, i) => {
    while (j < actual.length && word !== actual[j] && matrix[i][j + 1] === matrix[i][j]) {
      different.push(actual[j++]);
    }
    const matched = word === actual[j];
    if (matched) j++;
    return { word, matched };
  });
  different.push(...actual.slice(j));
  return {
    score: Math.round(100 * matrix[0][0] / Math.max(target.length, actual.length, 1)),
    marked, missing: marked.filter(item => !item.matched).map(item => item.word), different,
  };
}
