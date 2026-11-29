import { nextTick, ref, watch, onUnmounted, toValue } from 'vue';
import { getCachedWordImageBlob } from '../utils/wordImageCache.js';

export async function readApiErrorMessage(err, fallback = '操作失败') {
  const data = err?.response?.data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      return parsed.msg || fallback;
    } catch {
      return fallback;
    }
  }
  return data?.msg || err?.message || fallback;
}

export function useWordImage(
  wordIdRef,
  hasImageRef,
  imageIdRef = () => undefined,
  revisionRef = () => undefined
) {
  const objectUrl = ref('');
  const loading = ref(false);
  const loadError = ref('');
  // 递增序号用于丢弃过期的加载结果：快速切换卡片时旧请求可能后返回，
  // 避免旧单词的图片覆盖当前卡片，也避免覆盖或卸载后产生无法回收的 objectURL。
  let loadSeq = 0;
  let displayedWordId;

  const revoke = () => {
    if (objectUrl.value) {
      URL.revokeObjectURL(objectUrl.value);
      objectUrl.value = '';
      displayedWordId = undefined;
    }
  };

  const load = async () => {
    const seq = ++loadSeq;
    const wordId = toValue(wordIdRef);
    const hasImage = toValue(hasImageRef);
    loadError.value = '';
    if (!wordId || !hasImage) {
      revoke();
      loading.value = false;
      return;
    }

    if (displayedWordId !== wordId) revoke();
    loading.value = !objectUrl.value;
    let pendingUrl;
    try {
      const blob = await getCachedWordImageBlob(wordId, toValue(imageIdRef), toValue(revisionRef));
      if (seq !== loadSeq) return;
      pendingUrl = URL.createObjectURL(blob);
      const image = new Image();
      image.src = pendingUrl;
      // 文件下载完成后，等浏览器解码完成再换图，保留当前画面直到新图可以绘制。
      await image.decode?.();
      if (seq !== loadSeq) return;

      const previousUrl = objectUrl.value;
      objectUrl.value = pendingUrl;
      displayedWordId = wordId;
      pendingUrl = undefined;
      if (previousUrl) {
        await nextTick();
        URL.revokeObjectURL(previousUrl);
      }
    } catch (err) {
      const message = await readApiErrorMessage(err, '加载记忆图片失败');
      if (seq !== loadSeq) return;
      if (!objectUrl.value) loadError.value = message;
    } finally {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
      if (seq === loadSeq) {
        loading.value = false;
      }
    }
  };

  watch(
    [wordIdRef, hasImageRef, imageIdRef, revisionRef],
    () => {
      void load();
    },
    { immediate: true }
  );

  onUnmounted(() => {
    loadSeq += 1; // 使在途请求过期，卸载后不再创建无人回收的 objectURL
    revoke();
  });

  return { objectUrl, loading, loadError, reload: load };
}
