import { computed, watch, onUnmounted } from 'vue';
import {
  clearWordImageCache,
  getCachedWordImageBlob,
  getCachedWordImages,
  setStudyWordImageWindow,
} from '../utils/wordImageCache.js';

function imageWordId(card) {
  return card?.word?.hasImage ? Number(card.word.id ?? card.wordId) : null;
}

export function useStudyImagePreload({ queue, currentIndex, modeSelected, finished }) {
  const currentId = computed(() => imageWordId(queue.value[currentIndex.value]));
  const nextId = computed(() => imageWordId(queue.value[currentIndex.value + 1]));

  watch(
    [currentId, nextId, modeSelected, finished],
    async ([current, next, started, done], _, onCleanup) => {
      if (!started || done) {
        clearWordImageCache();
        return;
      }

      let active = true;
      onCleanup(() => {
        active = false;
      });
      setStudyWordImageWindow(current, next);

      const load = (wordId, { id, revision }) =>
        getCachedWordImageBlob(wordId, id, revision).catch(() => {});
      const gallery = (wordId) => getCachedWordImages(wordId).catch(() => [{}]);

      if (current) {
        const images = await gallery(current);
        if (!active) return;
        await Promise.all(images.map((image) => load(current, image)));
      }
      if (!active || !next || next === current) return;
      const images = await gallery(next);
      for (const image of images) {
        if (!active) return;
        await load(next, image);
      }
    },
    { immediate: true }
  );

  onUnmounted(() => {
    clearWordImageCache();
  });
}
