import { getWordImageBlob } from '../api/index.js';

/** 只缓存最近使用的两张图，限制长复习会话中的 Blob 内存占用。 */
const MAX_CACHED_BLOBS = 2;

/** 缓存条目过期时间：长会话期间他处（如其他标签页）替换图片后，过期即可重新拉取。 */
export const WORD_IMAGE_CACHE_TTL_MS = 5 * 60 * 1000;

const blobs = new Map();
const inflight = new Map();

function toWordId(wordId) {
  const id = Number(wordId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function rememberBlob(key, blob) {
  if (blobs.has(key)) blobs.delete(key);
  blobs.set(key, { blob, cachedAt: Date.now() });
  while (blobs.size > MAX_CACHED_BLOBS) {
    const oldest = blobs.keys().next().value;
    blobs.delete(oldest);
  }
}

/** 返回未过期的缓存条目；过期条目就地移除并返回 null。 */
function getFreshEntry(key) {
  const entry = blobs.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > WORD_IMAGE_CACHE_TTL_MS) {
    blobs.delete(key);
    return null;
  }
  return entry;
}

function isJsonBlob(blob) {
  return Boolean(blob?.type && blob.type.includes('application/json'));
}

function cardWordId(record) {
  return toWordId(record?.word?.id || record?.wordId);
}

function cardHasImage(record) {
  return Boolean(record?.word?.hasImage) && !(record.word.imageCount > 1) && cardWordId(record);
}

export function findNextWordImageId(queue, currentIndex) {
  const list = Array.isArray(queue) ? queue : [];
  const start = Number(currentIndex);
  if (!Number.isInteger(start) || start < 0) return null;
  for (let i = start + 1; i < list.length; i += 1) {
    const id = cardHasImage(list[i]);
    if (id) return id;
  }
  return null;
}

export function invalidateWordImageCache(wordId) {
  const id = toWordId(wordId);
  if (!id) return;
  const prefix = `${id}:`;
  for (const key of blobs.keys()) {
    if (key.startsWith(prefix)) blobs.delete(key);
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
}

export function clearWordImageCache() {
  blobs.clear();
  inflight.clear();
}

export async function getCachedWordImageBlob(wordId, imageId) {
  const id = toWordId(wordId);
  if (!id) {
    throw new Error('加载记忆图片失败');
  }
  const key = `${id}:${imageId ?? ''}`;
  const entry = getFreshEntry(key);
  if (entry) {
    // 命中缓存时重新插入以续期 LRU 顺序（TTL 以取图时间戳为准，不因命中刷新）
    blobs.delete(key);
    blobs.set(key, entry);
    return entry.blob;
  }
  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const fetchBlob = imageId ? getWordImageBlob(id, { imageId }) : getWordImageBlob(id);
  const request = fetchBlob
    .then((blob) => {
      if (isJsonBlob(blob)) {
        throw new Error('加载记忆图片失败');
      }
      if (inflight.get(key) === request) {
        rememberBlob(key, blob);
      }
      return blob;
    })
    .finally(() => {
      if (inflight.get(key) === request) {
        inflight.delete(key);
      }
    });

  inflight.set(key, request);
  return request;
}

export function preloadWordImage(wordId) {
  const id = toWordId(wordId);
  if (!id) return;
  void getCachedWordImageBlob(id).catch(() => {});
}

export function preloadNextStudyWordImage(queue, currentIndex) {
  const nextId = findNextWordImageId(queue, currentIndex);
  if (!nextId) return null;
  preloadWordImage(nextId);
  return nextId;
}
