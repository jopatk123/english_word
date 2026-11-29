import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FlashcardMode from '../FlashcardMode.vue';
import { clearWordImageCache } from '../../../utils/wordImageCache.js';
import { STUDY_WORD_IMAGES } from '../../../composables/useStudyWordImages.js';

const api = vi.hoisted(() => ({ getWordImages: vi.fn(), getWordImageBlob: vi.fn() }));
vi.mock('../../../api/index.js', () => api);

const makeCard = (id, imageCount) => ({
  wordId: id,
  word: { id, name: 'custom', meaning: '风俗', hasImage: imageCount > 0, imageCount },
});
const images = [{ id: 'one' }, { id: 'two' }, { id: 'three' }];
const dots = '.word-image-switcher button';

function mountCard(card, index = ref(0)) {
  return mount(FlashcardMode, {
    props: { card },
    global: {
      provide: { [STUDY_WORD_IMAGES]: { currentIndex: index, previousDefaults: new Map() } },
      stubs: ['SpeakButton', 'ClickableSentence', 'el-button'],
    },
  });
}

describe('闪卡助记图', () => {
  beforeEach(() => {
    clearWordImageCache();
    vi.resetAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:image'),
      revokeObjectURL: vi.fn(),
    });
    api.getWordImages.mockResolvedValue({ data: { images } });
    api.getWordImageBlob.mockResolvedValue(new Blob(['image'], { type: 'image/jpeg' }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('首次随机只加载一张，点圆点仅切图，翻开答案时保留手动选择', async () => {
    const wrapper = mountCard(makeCard(1, 3));
    await flushPromises();
    expect(wrapper.findAll(dots)).toHaveLength(3);
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 2 张'
    );
    expect(api.getWordImageBlob.mock.calls).toEqual([[1, { imageId: 'two' }]]);

    const image = wrapper.get('.word-image-stage img').element;
    const word = wrapper.get('.card-word').element;
    const lastDot = wrapper.findAll(dots)[2];
    await lastDot.trigger('touchstart', { changedTouches: [{ clientX: 0, clientY: 0 }] });
    await lastDot.trigger('touchend', { changedTouches: [{ clientX: 100, clientY: 0 }] });
    await lastDot.trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('正在加载记忆图片');
    expect(wrapper.get('.word-image-stage img').element).toBe(image);
    expect(wrapper.get('.card-word').element).toBe(word);
    expect(wrapper.emitted('flip')).toBeUndefined();
    expect(wrapper.emitted('rate')).toBeUndefined();
    expect(api.getWordImageBlob).toHaveBeenLastCalledWith(1, { imageId: 'three' });

    await wrapper.setProps({ showAnswer: true });
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 3 张'
    );
    expect(api.getWordImages).toHaveBeenCalledTimes(1);
    await wrapper.get('.card-word').trigger('click');
    expect(wrapper.emitted('flip')).toBeUndefined();
    wrapper.unmount();
  });

  it('同一个单词再次入队时避开上一张默认图，单张图沿用直接读取', async () => {
    const index = ref(0);
    const wrapper = mountCard(makeCard(1, 3), index);
    await flushPromises();
    index.value = 1;
    await flushPromises();
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 3 张'
    );

    await wrapper.setProps({ card: makeCard(5, 1) });
    await flushPromises();
    expect(wrapper.findAll(dots)).toHaveLength(1);
    expect(api.getWordImageBlob).toHaveBeenLastCalledWith(5);
    expect(api.getWordImages).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('随机图加载失败后仍能切到其他图片', async () => {
    api.getWordImageBlob.mockRejectedValueOnce(new Error('图片文件缺失'));
    const wrapper = mountCard(makeCard(1, 3));
    await flushPromises();
    expect(wrapper.text()).toContain('图片文件缺失');
    await wrapper.findAll(dots)[0].trigger('click');
    await flushPromises();
    expect(wrapper.find('.word-memory-image').exists()).toBe(true);
    wrapper.unmount();
  });

  it('一张图也显示圆点，方向键不重复请求', async () => {
    const wrapper = mountCard(makeCard(5, 1));
    await flushPromises();
    expect(wrapper.findAll(dots)).toHaveLength(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushPromises();
    expect(api.getWordImageBlob).toHaveBeenCalledTimes(1);
    expect(api.getWordImages).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('左右方向键循环切换助记图', async () => {
    const wrapper = mountCard(makeCard(1, 3));
    await flushPromises();
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 2 张'
    );

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushPromises();
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 3 张'
    );
    expect(api.getWordImageBlob).toHaveBeenLastCalledWith(1, { imageId: 'three' });

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushPromises();
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 1 张'
    );
    expect(api.getWordImageBlob).toHaveBeenLastCalledWith(1, { imageId: 'one' });

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await flushPromises();
    expect(wrapper.get(`${dots}[aria-pressed="true"]`).attributes('aria-label')).toContain(
      '第 3 张'
    );
    wrapper.unmount();
  });

  it('输入框内方向键不切图', async () => {
    const wrapper = mountCard(makeCard(1, 3));
    await flushPromises();
    const input = document.body.appendChild(document.createElement('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushPromises();
    expect(api.getWordImageBlob.mock.calls).toEqual([[1, { imageId: 'two' }]]);
    input.remove();
    wrapper.unmount();
  });
});
