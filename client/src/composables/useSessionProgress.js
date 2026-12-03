import { getStudySessionSyncChannel } from './studySessionHelpers.js';
import { fetchStudyCards, readStudyProgress, studyProgressKey } from './studyProgressStorage.js';

export function useSessionProgress({
  getScope,
  queue,
  originalQueue,
  currentIndex,
  studyMode,
  modeSelected,
  sessionStats,
  againCountMap,
  followUpCountMap,
  finished,
  showAnswer,
  resumeInfo,
  submitting,
  resetAllModes,
  initModeCard,
}) {
  const storageKey = studyProgressKey();
  const channel = getStudySessionSyncChannel();

  function publish(event) {
    if (storageKey) channel.publish({ ...event, storageKey, scope: getScope() });
  }

  function clearProgress(completed = false) {
    const saved = readStudyProgress(storageKey);
    if (saved?.scope === getScope()) localStorage.removeItem(storageKey);
    publish({
      type: 'cleared',
      completed,
      stats: sessionStats.value,
      againMap: againCountMap.value,
      originalIds: originalQueue.value.map((r) => r.wordId),
    });
  }

  function saveProgress(index = currentIndex.value) {
    if (!storageKey) return;
    if (index >= queue.value.length) return clearProgress(true);
    const data = {
      index,
      stats: sessionStats.value,
      againMap: againCountMap.value,
      followUpMap: followUpCountMap.value,
      mode: studyMode.value,
      scope: getScope(),
      wordIds: queue.value.map((card) => card.wordId),
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      // 浏览器存储不可写时，本轮仍可继续。
    }
    publish({ type: 'progress', data });
  }

  function restore(data, cardsById) {
    const ids = data.wordIds;
    const retained = ids.filter((id) => cardsById.has(id));
    const index = ids.slice(0, data.index).filter((id) => cardsById.has(id)).length;
    if (index >= retained.length) return false;
    originalQueue.value = [...new Set(retained)].map((id) => cardsById.get(id));
    queue.value = retained.map((id) => ({ ...cardsById.get(id) }));
    currentIndex.value = index;
    studyMode.value = data.mode;
    sessionStats.value = data.stats || sessionStats.value;
    againCountMap.value = Object.fromEntries(
      Object.entries(data.againMap || {}).filter(([id]) => cardsById.has(Number(id)))
    );
    followUpCountMap.value = data.followUpMap || {};
    finished.value = false;
    showAnswer.value = false;
    modeSelected.value = true;
    resumeInfo.value = null;
    resetAllModes();
    initModeCard(studyMode.value);
    return true;
  }

  async function restoreSavedProgress(data) {
    const cards = await fetchStudyCards(data.wordIds);
    const restored = restore(data, cards);
    if (restored) saveProgress();
    return restored;
  }

  function handleStudySessionSync(event, meta) {
    if (
      meta?.via === 'local' ||
      !storageKey ||
      event?.storageKey !== storageKey ||
      event.scope !== getScope() ||
      submitting.value
    )
      return;
    const cards = new Map(originalQueue.value.map((card) => [card.wordId, card]));
    const originalIds =
      event.type === 'progress' ? [...new Set(event.data.wordIds)] : event.originalIds;
    if (event.type === 'cleared') resumeInfo.value = null;
    if (originalIds?.join(',') !== [...cards.keys()].join(',')) return;
    if (event.type === 'progress') restore(event.data, cards);
    if (event.type === 'cleared' && event.completed && modeSelected.value) {
      sessionStats.value = event.stats;
      againCountMap.value = event.againMap;
      finished.value = true;
      currentIndex.value = queue.value.length;
    }
  }

  return { saveProgress, clearProgress, restoreSavedProgress, handleStudySessionSync };
}
