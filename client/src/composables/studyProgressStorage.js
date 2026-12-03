import { getReviewCards } from '../api/index.js';

const LEGACY_KEY = 'study-session-progress';

export function studyProgressKey() {
  try {
    const id = JSON.parse(localStorage.getItem('user'))?.id;
    return Number.isSafeInteger(id) ? `${LEGACY_KEY}:${id}` : null;
  } catch {
    return null;
  }
}

function read(key) {
  try {
    return key ? JSON.parse(localStorage.getItem(key)) : null;
  } catch {
    return null;
  }
}

export function readStudyProgress(key = studyProgressKey()) {
  const data = read(key);
  return validProgress(data) ? data : null;
}

function validProgress(data) {
  return (
    Array.isArray(data?.wordIds) &&
    data.wordIds.every((id) => Number.isSafeInteger(id) && id > 0) &&
    Number.isInteger(data.index) &&
    data.index >= 0 &&
    data.index < data.wordIds.length &&
    ['flashcard', 'choice', 'spelling', 'listening', 'autoRead'].includes(data.mode)
  );
}

export async function fetchStudyCards(wordIds) {
  const ids = [...new Set(wordIds)];
  const cards = new Map();
  for (let i = 0; i < ids.length; i += 250) {
    const res = await getReviewCards(ids.slice(i, i + 250));
    for (const card of res.data) cards.set(card.wordId, card);
  }
  return cards;
}

// 旧存档只有词 ID 串。确认这些词属于当前账号后，将队列连同回插次数迁入账号存档。
export async function loadStudyProgress() {
  const key = studyProgressKey();
  const saved = readStudyProgress(key);
  if (!key || saved) return saved;
  const legacy = read(LEGACY_KEY);
  if (typeof legacy?.queueIds !== 'string') return null;
  const wordIds = legacy.queueIds.split(',').map(Number);
  const data = {
    index: legacy.index,
    stats: legacy.stats,
    againMap: legacy.againMap,
    mode: legacy.mode,
    scope: legacy.scope || 'due',
    wordIds,
  };
  if (!validProgress(data)) return null;
  try {
    const cards = await fetchStudyCards(wordIds);
    if (cards.size !== new Set(wordIds).size || studyProgressKey() !== key) return null;
    const latest = readStudyProgress(key);
    if (latest) return latest;
    const followUpMap = {};
    for (const id of wordIds) followUpMap[id] = (followUpMap[id] ?? -1) + 1;
    data.followUpMap = followUpMap;
    localStorage.setItem(key, JSON.stringify(data));
    localStorage.removeItem(LEGACY_KEY);
    return data;
  } catch {
    return null;
  }
}
