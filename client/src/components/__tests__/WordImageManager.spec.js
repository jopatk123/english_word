import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WordImageManager from '../WordImageManager.vue';

const mocks = vi.hoisted(() => ({
  getWordImages: vi.fn(),
  getWordImageBlob: vi.fn(),
  appendWordImages: vi.fn(),
  replaceWordImage: vi.fn(),
  deleteWordImage: vi.fn(),
  compressWordImageFile: vi.fn(),
  invalidateWordImageCache: vi.fn(),
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  confirm: vi.fn(),
}));

vi.mock('../../api/index.js', () => ({
  getWordImages: mocks.getWordImages,
  getWordImageBlob: mocks.getWordImageBlob,
  appendWordImages: mocks.appendWordImages,
  replaceWordImage: mocks.replaceWordImage,
  deleteWordImage: mocks.deleteWordImage,
}));
vi.mock('../../utils/wordImageCache.js', () => ({
  invalidateWordImageCache: mocks.invalidateWordImageCache,
}));
vi.mock('../../utils/wordImageCompress.js', () => ({
  compressWordImageFile: mocks.compressWordImageFile,
}));
vi.mock('element-plus', () => ({
  ElMessage: mocks.notify,
  ElMessageBox: { confirm: mocks.confirm },
}));

const gallery = (...ids) => ({
  images: ids.map((id) => ({ id })),
  imageCount: ids.length,
  maxImages: 5,
});
const file = (name) => new File(['image'], name, { type: 'image/jpeg' });

async function mountManager() {
  const wrapper = mount(WordImageManager, {
    props: { wordId: 12, wordName: 'apple' },
    global: {
      stubs: {
        WordImage: {
          props: ['imageId'],
          template: '<div class="image-stub" :data-id="imageId" />',
        },
        'el-button': {
          props: ['disabled'],
          template: '<button :disabled="disabled"><slot /></button>',
        },
      },
    },
  });
  await flushPromises();
  return wrapper;
}

const action = (wrapper, text) => wrapper.findAll('button').find((item) => item.text() === text);
async function chooseFiles(wrapper, selector, files) {
  const input = wrapper.get(selector);
  Object.defineProperty(input.element, 'files', { configurable: true, value: files });
  await input.trigger('change');
  await flushPromises();
}

describe('WordImageManager', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getWordImages.mockResolvedValue({ data: gallery() });
    mocks.compressWordImageFile.mockImplementation(async (item) => item);
    mocks.confirm.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('展示多选入口、容量和原有的尺寸说明', async () => {
    const wrapper = await mountManager();
    expect(wrapper.text()).toContain('0 / 5');
    expect(wrapper.text()).toContain('1280×800');
    expect(wrapper.text()).toContain('300KB');
    expect(wrapper.text()).toContain('上传图片');
    expect(wrapper.get('input[multiple]').attributes()).toHaveProperty('multiple');
  });

  it('追加有效图片，展示失败的文件名并选中新图', async () => {
    mocks.getWordImages.mockResolvedValue({ data: gallery('existing') });
    mocks.compressWordImageFile.mockImplementation(async (item) => {
      if (item.name === 'small.jpg') throw new Error('图片太小');
      return item;
    });
    mocks.appendWordImages.mockResolvedValue({
      data: {
        ...gallery('existing', 'new'),
        results: [
          { index: 0, status: 'created', image: { id: 'new' } },
          { index: 1, status: 'failed', error: { message: '达到上限' } },
        ],
      },
    });
    const wrapper = await mountManager();
    expect(action(wrapper, '追加图片')).toBeTruthy();
    const good = file('good.jpg');
    const extra = file('extra.jpg');
    await chooseFiles(wrapper, 'input[multiple]', [good, file('small.jpg'), extra]);

    expect(mocks.appendWordImages).toHaveBeenCalledWith(
      12,
      [good, extra],
      expect.stringMatching(/^[a-f0-9]{32}$/)
    );
    expect(wrapper.emitted('update:images').at(-1)).toEqual([2]);
    expect(wrapper.get('.image-stub').attributes('data-id')).toBe('new');
    expect(wrapper.text()).toContain('small.jpg：图片太小');
    expect(wrapper.text()).toContain('extra.jpg：达到上限');
  });

  it('网络中断时用同一个标识重试追加', async () => {
    mocks.appendWordImages.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue({
      data: { ...gallery('saved'), results: [{ status: 'created', image: { id: 'saved' } }] },
    });
    const wrapper = await mountManager();
    await chooseFiles(wrapper, 'input[multiple]', [file('good.jpg')]);
    expect(mocks.appendWordImages.mock.calls[0]).toEqual(mocks.appendWordImages.mock.calls[1]);
    expect(wrapper.text()).toContain('1 / 5');
  });

  it('按选中的图片 ID 下载、替换和删除，删除后选中相邻图片', async () => {
    mocks.getWordImages.mockResolvedValue({ data: gallery('one', 'two') });
    mocks.getWordImageBlob.mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));
    mocks.replaceWordImage.mockResolvedValue({ data: gallery('one', 'two') });
    mocks.deleteWordImage.mockResolvedValue({ data: gallery('one') });
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:image'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      expect(this.download).toBe('apple-memory-2.jpg');
    });

    const wrapper = await mountManager();
    await wrapper.get('button[aria-label="第 2 张记忆图片"]').trigger('click');
    await action(wrapper, '下载图片').trigger('click');
    await flushPromises();
    expect(mocks.getWordImageBlob).toHaveBeenCalledWith(12, { imageId: 'two', download: true });
    const replacement = file('replacement.jpg');
    await chooseFiles(wrapper, 'input:not([multiple])', [replacement]);
    expect(mocks.replaceWordImage).toHaveBeenCalledWith(12, 'two', replacement);
    expect(wrapper.get('.image-stub').attributes('data-id')).toBe('two');

    await action(wrapper, '删除图片').trigger('click');
    await flushPromises();
    expect(mocks.deleteWordImage).toHaveBeenCalledWith(12, 'two');
    expect(mocks.invalidateWordImageCache).toHaveBeenCalledWith(12);
    expect(wrapper.get('.image-stub').attributes('data-id')).toBe('one');
    expect(wrapper.emitted('update:images').at(-1)).toEqual([1]);
  });

  it('满额时保留逐图管理，禁用追加', async () => {
    mocks.getWordImages.mockResolvedValue({ data: gallery('a', 'b', 'c', 'd', 'e') });
    const wrapper = await mountManager();
    expect(action(wrapper, '追加图片').element.disabled).toBe(true);
    expect(action(wrapper, '替换图片').element.disabled).toBe(false);
  });
});
