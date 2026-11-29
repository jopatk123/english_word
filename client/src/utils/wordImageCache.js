import { getWordImageBlob, getWordImages } from '../api/index.js';

const MAX_CACHED_ENTRIES = 2;

/** 缓存条目过期时间：长会话期间他处（如其他标签页）替换图片后，过期即可重新拉取。 */
export const WORD_IMAGE_CACHE_TTL_MS = 5 * 60 * 1000;

const entries = new Map();
const inflight = new Map();
let studyWordIds = null;

function toWordId(wordId) {
  const id = Number(wordId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function remember(key, value) {
  if (studyWordIds && !studyWordIds.has(key.split(':', 1)[0])) return;
  entries.set(key, { value, cachedAt: Date.now() });
  while (!studyWordIds && entries.size > MAX_CACHED_ENTRIES) {
    entries.delete(entries.keys().next().value);
  }
}

/** 返回未过期的缓存条目；过期条目就地移除并返回 null。 */
function getFreshEntry(key) {
  const entry = entries.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > WORD_IMAGE_CACHE_TTL_MS) {
    entries.delete(key);
    return null;
  }
  return entry;
}

function isJsonBlob(blob) {
  return Boolean(blob?.type && blob.type.includes('application/json'));
}

export function setStudyWordImageWindow(currentId, nextId) {
  studyWordIds = new Set([currentId, nextId].filter(Boolean).map(String));
  for (const cache of [entries, inflight]) {
    for (const key of cache.keys()) {
      if (!studyWordIds.has(key.split(':', 1)[0])) cache.delete(key);
    }
  }
}

export function invalidateWordImageCache(wordId) {
  const id = toWordId(wordId);
  if (!id) return;
  const prefix = `${id}:`;
  for (const cache of [entries, inflight]) {
    for (const key of cache.keys()) {
      if (key.startsWith(prefix)) cache.delete(key);
    }
  }
}

export function clearWordImageCache() {
  studyWordIds = null;
  entries.clear();
  inflight.clear();
}

function getCached(key, load) {
  const entry = getFreshEntry(key);
  if (entry) {
    // 命中缓存时重新插入以续期 LRU 顺序（TTL 以取图时间戳为准，不因命中刷新）
    entries.delete(key);
    entries.set(key, entry);
    return Promise.resolve(entry.value);
  }
  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const request = load()
    .then((value) => {
      if (inflight.get(key) === request) {
        remember(key, value);
      }
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === request) {
        inflight.delete(key);
      }
    });

  inflight.set(key, request);
  return request;
}

export async function getCachedWordImages(wordId) {
  const id = toWordId(wordId);
  if (!id) throw new Error('加载记忆图片失败');
  return getCached(`${id}:gallery`, async () => (await getWordImages(id)).data.images);
}

export async function getCachedWordImageBlob(wordId, imageId, revision) {
  const id = toWordId(wordId);
  if (!id) throw new Error('加载记忆图片失败');
  return getCached(`${id}:image:${imageId ?? ''}:${revision ?? ''}`, async () => {
    const options = revision ? { imageId, revision } : { imageId };
    const blob = imageId ? await getWordImageBlob(id, options) : await getWordImageBlob(id);
    if (isJsonBlob(blob)) throw new Error('加载记忆图片失败');
    return blob;
  });
}
