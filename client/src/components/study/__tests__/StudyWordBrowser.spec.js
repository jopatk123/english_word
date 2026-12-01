import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StudyWordBrowser from '../StudyWordBrowser.vue';

const { getWordsMock, replaceMock, pushMock, routeState } = vi.hoisted(() => ({
  getWordsMock: vi.fn(),
  replaceMock: vi.fn(),
  pushMock: vi.fn(),
  routeState: { path: '/study', query: {} },
}));

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
}));

vi.mock('../../../api/index.js', () => ({
  getWords: (...args) => getWordsMock(...args),
}));

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn() },
}));

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

const sampleWord = (overrides = {}) => ({
  id: 11,
  name: 'above',
  meaning: '在上方',
  phonetic: '/əˈbʌv/',
  review: { status: 'known' },
  roots: [{ id: 7, name: '未分类' }],
  ...overrides,
});

const globalStubs = {
  SpeakButton: { template: '<span class="speak-button-stub" />' },
  WordMasteryBadge: { template: '<span class="mastery-badge-stub" />' },
  'el-table': { props: ['data'], template: '<div class="el-table-stub" />' },
  'el-table-column': { template: '<div />' },
  'el-link': {
    emits: ['click'],
    template: '<button class="el-link-stub" @click="$emit(\'click\')"><slot /></button>',
  },
  'el-button': {
    props: ['type'],
    emits: ['click'],
    template: '<button class="el-btn" @click="$emit(\'click\')"><slot /></button>',
  },
  'el-input': {
    props: ['modelValue'],
    emits: ['update:modelValue', 'clear'],
    template:
      '<input class="el-input-stub" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'el-select': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<select class="el-select-stub" :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><slot /></select>',
  },
  'el-option': {
    props: ['label', 'value'],
    template: '<option :value="value">{{ label }}</option>',
  },
  'el-tag': {
    emits: ['close'],
    template:
      '<span class="el-tag-stub"><slot /><button class="tag-close" @click="$emit(\'close\')" /></span>',
  },
};

const mountedWrappers = [];

async function createWrapper(query = {}, { total = 1, data } = {}) {
  routeState.path = '/study';
  routeState.query = query;
  getWordsMock.mockResolvedValue({
    data: data || [sampleWord()],
    total,
  });

  const wrapper = mount(StudyWordBrowser, {
    global: {
      stubs: globalStubs,
      directives: {
        loading: {
          mounted() {},
          updated() {},
        },
      },
    },
  });
  mountedWrappers.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe('StudyWordBrowser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routeState.path = '/study';
    routeState.query = {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      }
    );
  });

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount();
    }
    vi.unstubAllGlobals();
  });

  it('默认按名称拉取第一批单词', async () => {
    await createWrapper();
    expect(getWordsMock).toHaveBeenCalledWith({
      limit: 30,
      offset: 0,
      sort: 'name',
    });
  });

  it('展示当前筛选结果数量', async () => {
    const wrapper = await createWrapper();
    expect(wrapper.text()).toContain('单词（1）');
    expect(wrapper.text()).toContain('above');
    expect(wrapper.find('.study-root-item').exists()).toBe(false);
    expect(wrapper.find('.el-pagination-stub').exists()).toBe(false);
  });

  it('URL 中的词根会作为筛选条件', async () => {
    const wrapper = await createWrapper({ rootId: '7' });
    expect(getWordsMock).toHaveBeenCalledWith({
      limit: 30,
      offset: 0,
      sort: 'name',
      rootId: '7',
    });
    expect(wrapper.text()).toContain('单词（1）');
    expect(wrapper.text()).toContain('未分类');
  });

  it('点击单词上的词根标签只筛选本页', async () => {
    const wrapper = await createWrapper();
    const rootTags = wrapper.findAll('.el-btn').filter((button) => button.text() === '未分类');
    await rootTags[0].trigger('click');
    expect(replaceMock).toHaveBeenCalledWith({
      path: '/study',
      query: { rootId: '7' },
    });
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('熟练度筛选写入 scope 或 status', async () => {
    const wrapper = await createWrapper();
    const selects = wrapper.findAll('.el-select-stub');
    await selects[0].setValue('scope:learning');
    expect(replaceMock).toHaveBeenCalledWith({
      path: '/study',
      query: { scope: 'learning' },
    });
    await selects[0].setValue('known');
    expect(replaceMock).toHaveBeenCalledWith({
      path: '/study',
      query: { status: 'known' },
    });
  });

  it('下滑加载更多时追加下一批，不写入页码', async () => {
    const firstPage = Array.from({ length: 30 }, (_, index) =>
      sampleWord({ id: index + 1, name: `word-${index}` })
    );
    const wrapper = await createWrapper({}, { total: 40, data: firstPage });
    expect(wrapper.find('.study-word-load-more').exists()).toBe(true);

    getWordsMock.mockResolvedValueOnce({
      data: [sampleWord({ id: 31, name: 'word-30' })],
      total: 40,
    });
    await wrapper.vm.loadMore();
    await flushPromises();

    expect(getWordsMock).toHaveBeenNthCalledWith(2, {
      limit: 30,
      offset: 30,
      sort: 'name',
    });
    expect(replaceMock).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('word-30');
  });

  it('点击加载更多按钮也会追加下一批', async () => {
    const firstPage = Array.from({ length: 30 }, (_, index) =>
      sampleWord({ id: index + 1, name: `word-${index}` })
    );
    const wrapper = await createWrapper({}, { total: 40, data: firstPage });
    getWordsMock.mockResolvedValueOnce({
      data: [sampleWord({ id: 31, name: 'word-30' })],
      total: 40,
    });
    await wrapper.find('.study-word-load-more').trigger('click');
    await flushPromises();
    expect(getWordsMock).toHaveBeenNthCalledWith(2, {
      limit: 30,
      offset: 30,
      sort: 'name',
    });
  });
});
