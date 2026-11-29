import { inject, ref, watch } from 'vue';
import { getWordImages } from '../api/index.js';

export const STUDY_WORD_IMAGES = Symbol('study-word-images');

export function useStudyWordImages(props) {
  const { currentIndex, previousDefaults } = inject(STUDY_WORD_IMAGES, {
    currentIndex: ref(0),
    previousDefaults: new Map(),
  });
  const images = ref([]);
  const selectedId = ref();
  const loading = ref(false);

  watch(
    [() => props.wordId, () => props.variant === 'study' && props.imageCount > 1, currentIndex],
    async ([wordId, hasGallery], _, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });
      images.value = [];
      selectedId.value = undefined;
      loading.value = hasGallery;
      if (!wordId || !hasGallery) return;

      try {
        const { data } = await getWordImages(wordId);
        if (!active) return;

        images.value = data.images;
        const previous = previousDefaults.get(wordId);
        const pool =
          data.images.length > 1 ? data.images.filter(({ id }) => id !== previous) : data.images;
        selectedId.value = pool[Math.floor(Math.random() * pool.length)]?.id;
        if (selectedId.value) previousDefaults.set(wordId, selectedId.value);
      } catch {
        // Fall back to the primary-image request if the gallery cannot be loaded.
      } finally {
        if (active) loading.value = false;
      }
    },
    { immediate: true }
  );

  return { images, selectedId, loading };
}
