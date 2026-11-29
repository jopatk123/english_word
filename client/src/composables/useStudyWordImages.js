import { inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { getWordImages } from '../api/index.js';

export const STUDY_WORD_IMAGES = Symbol('study-word-images');

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(target?.isContentEditable);
}

export function cycleStudyImage(images, selectedId, delta) {
  const list = images.value;
  if (list.length < 2) return;
  const index = list.findIndex(({ id }) => id === selectedId.value);
  const from = index < 0 ? 0 : index;
  selectedId.value = list[(from + delta + list.length) % list.length].id;
}

export function useStudyWordImages(props) {
  const { currentIndex, previousDefaults } = inject(STUDY_WORD_IMAGES, {
    currentIndex: ref(0),
    previousDefaults: new Map(),
  });
  const images = ref([]);
  const selectedId = ref();
  const loading = ref(false);

  watch(
    [
      () => props.wordId,
      () => props.variant === 'study' && props.hasImage,
      () => props.imageCount > 1,
      currentIndex,
    ],
    async ([wordId, showSwitcher, hasGallery], _, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });
      images.value = [];
      selectedId.value = undefined;
      loading.value = Boolean(showSwitcher && hasGallery);
      if (!wordId || !showSwitcher) return;
      if (!hasGallery) {
        images.value = [{ id: props.imageId }];
        selectedId.value = props.imageId;
        return;
      }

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
        images.value = [{ id: props.imageId }];
        selectedId.value = props.imageId;
      } finally {
        if (active) loading.value = false;
      }
    },
    { immediate: true }
  );

  function onKeyDown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (isTypingTarget(event.target)) return;
    event.preventDefault();
    cycleStudyImage(images, selectedId, event.key === 'ArrowRight' ? 1 : -1);
  }

  onMounted(() => {
    if (props.variant === 'study') window.addEventListener('keydown', onKeyDown);
  });
  onUnmounted(() => window.removeEventListener('keydown', onKeyDown));

  return { images, selectedId, loading };
}
