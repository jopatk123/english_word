import { inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { getCachedWordImages } from '../utils/wordImageCache.js';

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
      () => props.imageCount,
      currentIndex,
    ],
    async ([wordId, showSwitcher], _, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });
      images.value = [];
      selectedId.value = undefined;
      loading.value = Boolean(wordId && showSwitcher);
      if (!wordId || !showSwitcher) return;

      try {
        const gallery = await getCachedWordImages(wordId);
        if (!active) return;

        images.value = gallery;
        const previous = previousDefaults.get(wordId);
        const pool = gallery.length > 1 ? gallery.filter(({ id }) => id !== previous) : gallery;
        selectedId.value = pool[Math.floor(Math.random() * pool.length)]?.id;
        if (selectedId.value) previousDefaults.set(wordId, selectedId.value);
      } catch {
        if (!active) return;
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
