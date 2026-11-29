import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useStudyImagePreload } from '../useStudyImagePreload.js';
import { clearWordImageCache, getCachedWordImageBlob } from '../../utils/wordImageCache.js';

const api = vi.hoisted(() => ({ getWordImages: vi.fn(), getWordImageBlob: vi.fn() }));
vi.mock('../../api/index.js', () => api);

const jpeg = new Blob(['image'], { type: 'image/jpeg' });
const card = (id, hasImage = true) => ({ wordId: id, word: { id, hasImage } });
const gallery = (count) => ({
  data: {
    images: Array.from({ length: count }, (_, index) => ({
      id: `image-${index + 1}`,
      revision: 'rev-1',
    })),
  },
});

function pendingImage() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function mountHost({
  cards,
  currentIndex = ref(0),
  modeSelected = ref(true),
  finished = ref(false),
}) {
  return mount(
    defineComponent({
      setup() {
        useStudyImagePreload({ queue: ref(cards), currentIndex, modeSelected, finished });
        return () => h('div');
      },
    })
  );
}

describe('useStudyImagePreload', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    clearWordImageCache();
    api.getWordImages.mockResolvedValue(gallery(2));
    api.getWordImageBlob.mockResolvedValue(jpeg);
  });

  it('当前词全部下载完成后才逐张预取下一词的五张图，切图和换词共用缓存', async () => {
    const current = pendingImage();
    const firstNext = pendingImage();
    api.getWordImages.mockResolvedValueOnce(gallery(3)).mockResolvedValueOnce(gallery(5));
    api.getWordImageBlob.mockImplementation((wordId, { imageId }) => {
      if (wordId === 1 && imageId === 'image-3') return current.promise;
      if (wordId === 2 && imageId === 'image-1') return firstNext.promise;
      return Promise.resolve(jpeg);
    });
    const currentIndex = ref(0);
    const wrapper = mountHost({ cards: [card(1), card(2), card(3)], currentIndex });
    await flushPromises();
    expect(api.getWordImages.mock.calls).toEqual([[1]]);
    expect(api.getWordImageBlob.mock.calls.map(([wordId]) => wordId)).toEqual([1, 1, 1]);

    const displayed = getCachedWordImageBlob(1, 'image-3', 'rev-1');
    expect(api.getWordImageBlob).toHaveBeenCalledTimes(3);
    current.resolve(jpeg);
    await expect(displayed).resolves.toBe(jpeg);
    await flushPromises();
    expect(api.getWordImages.mock.calls).toEqual([[1], [2]]);
    expect(api.getWordImageBlob.mock.calls.slice(3)).toEqual([
      [2, { imageId: 'image-1', revision: 'rev-1' }],
    ]);

    firstNext.resolve(jpeg);
    await flushPromises();
    expect(api.getWordImageBlob.mock.calls.slice(3)).toEqual(
      gallery(5).data.images.map(({ id, revision }) => [2, { imageId: id, revision }])
    );
    expect(api.getWordImages.mock.calls).toEqual([[1], [2]]);

    currentIndex.value = 1;
    await flushPromises();
    expect(api.getWordImages.mock.calls).toEqual([[1], [2], [3]]);
    await expect(getCachedWordImageBlob(2, 'image-5', 'rev-1')).resolves.toBe(jpeg);
    expect(api.getWordImageBlob.mock.calls.filter(([id]) => id === 2)).toHaveLength(5);
    await getCachedWordImageBlob(1, 'image-3', 'rev-1');
    expect(api.getWordImageBlob.mock.calls.filter(([id]) => id === 1)).toHaveLength(4);
    wrapper.unmount();
  });

  it('紧邻的下一词没图时不跳到第三个词，进入无图卡后才预取其下一词', async () => {
    const currentIndex = ref(0);
    const wrapper = mountHost({ cards: [card(1), card(2, false), card(3)], currentIndex });
    await flushPromises();
    expect(api.getWordImages.mock.calls).toEqual([[1]]);

    currentIndex.value = 1;
    await flushPromises();
    expect(api.getWordImages.mock.calls).toEqual([[1], [3]]);
    wrapper.unmount();
  });

  it('某张图片下载失败后继续预加载其他图片', async () => {
    api.getWordImageBlob.mockRejectedValueOnce(new Error('network'));
    const wrapper = mountHost({ cards: [card(1, false), card(2)] });
    await flushPromises();
    expect(api.getWordImageBlob).toHaveBeenLastCalledWith(2, {
      imageId: 'image-2',
      revision: 'rev-1',
    });
    wrapper.unmount();
  });

  it('跳转后放弃旧的预加载计划，晚到的结果不会写回缓存', async () => {
    const oldRequest = pendingImage();
    api.getWordImageBlob.mockImplementationOnce(() => oldRequest.promise);
    const currentIndex = ref(0);
    const wrapper = mountHost({ cards: [card(1), card(2), card(3), card(4)], currentIndex });
    await flushPromises();
    currentIndex.value = 2;
    await flushPromises();

    oldRequest.resolve(jpeg);
    await flushPromises();
    expect(api.getWordImages.mock.calls).toEqual([[1], [3], [4]]);
    await getCachedWordImageBlob(1, 'image-1', 'rev-1');
    expect(api.getWordImageBlob.mock.calls.filter(([id]) => id === 1)).toHaveLength(3);
    wrapper.unmount();
  });

  it('选模式之前不下载，会话结束和离开时释放图片缓存', async () => {
    const modeSelected = ref(false);
    const finished = ref(false);
    const wrapper = mountHost({ cards: [card(1)], modeSelected, finished });
    await flushPromises();
    expect(api.getWordImages).not.toHaveBeenCalled();

    modeSelected.value = true;
    await flushPromises();
    expect(api.getWordImageBlob).toHaveBeenCalledTimes(2);
    finished.value = true;
    await flushPromises();
    await getCachedWordImageBlob(1, 'image-1', 'rev-1');
    expect(api.getWordImageBlob).toHaveBeenCalledTimes(3);

    wrapper.unmount();
    await getCachedWordImageBlob(1, 'image-1', 'rev-1');
    expect(api.getWordImageBlob).toHaveBeenCalledTimes(4);
  });
});
