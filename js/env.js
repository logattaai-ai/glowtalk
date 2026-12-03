// claude.ai のアーティファクトとして開かれたときだけ window.claude.use がある。
const host = globalThis.claude;
export const inArtifact = Boolean(host && typeof host.use === 'function');

const loaded = new Map();

// claude.ai の機能（db・user・sample など）を取り出す。使えない表示では null。
export function capability(name) {
  if (!inArtifact) return Promise.resolve(null);
  if (!loaded.has(name)) {
    loaded.set(name, Promise.resolve().then(() => host.use(name)).catch(() => null));
  }
  return loaded.get(name);
}

export function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject({ code: 'timeout' }), ms); }),
  ]).finally(() => clearTimeout(timer));
}
