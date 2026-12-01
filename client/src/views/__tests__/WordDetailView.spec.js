import { flushPromises as settleRequests, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WordDetailView from '../WordDetailView.vue';

const routeMock = { params: { id: '1' }, fullPath: '/word/1' };

const {
  getWordMock,
  getWordReviewHistoryMock,
  getExamplesMock,
  getRootsMock,
  createWordMock,
  updateWordMock,
  deleteWordMock,
  createExampleMock,
  updateExampleMock,
  deleteExampleMock,
  getAiExampleSuggestionsMock,
  elMessage,
  elMessageBox,
  loadAiSettingsMock,
  refreshAiSettingsMock,
  isAiSettingsReadyMock,
  subscribeAiSettingsChangesMock,
  getRouteSourceMock,
  getRouteDisplayLabelMock,
} = vi.hoisted(() => ({
  getWordMock: vi.fn(),
  getWordReviewHistoryMock: vi.fn(),
  getExamplesMock: vi.fn(),
  getRootsMock: vi.fn(),
  createWordMock: vi.fn(),
  updateWordMock: vi.fn(),
  deleteWordMock: vi.fn(),
  createExampleMock: vi.fn(),
  updateExampleMock: vi.fn(),
  deleteExampleMock: vi.fn(),
  getAiExampleSuggestionsMock: vi.fn(),
  elMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
  elMessageBox: {
    confirm: vi.fn(),
  },
  loadAiSettingsMock: vi.fn(),
  refreshAiSettingsMock: vi.fn(),
  isAiSettingsReadyMock: vi.fn(),
  subscribeAiSettingsChangesMock: vi.fn(() => () => {}),
  getRouteSourceMock: vi.fn(),
  getRouteDisplayLabelMock: vi.fn((route, options) => {
    if (route?.name === 'RootDetail' && options?.rootName) {
      return `词根：${options.rootName}`;
    }

    return route?.name === 'Search' ? '搜索' : '上一步';
  }),
}));

const routerMock = { push: vi.fn() };

vi.mock('vue-router', () => ({
  useRoute: () => routeMock,
  useRouter: () => routerMock,
}));

vi.mock('../../api/index.js', () => ({
  getWord: (...args) => getWordMock(...args),
  getWordReviewHistory: (...args) => getWordReviewHistoryMock(...args),
  getExamples: (...args) => getExamplesMock(...args),
  getRoots: (...args) => getRootsMock(...args),
  createWord: (...args) => createWordMock(...args),
  updateWord: (...args) => updateWordMock(...args),
  deleteWord: (...args) => deleteWordMock(...args),
  createExample: (...args) => createExampleMock(...args),
  updateExample: (...args) => updateExampleMock(...args),
  deleteExample: (...args) => deleteExampleMock(...args),
  getAiExampleSuggestions: (...args) => getAiExampleSuggestionsMock(...args),
}));

vi.mock('element-plus', () => ({
  ElMessage: elMessage,
  ElMessageBox: elMessageBox,
}));

vi.mock('../../utils/aiSettings.js', () => ({
  loadAiSettings: (...args) => loadAiSettingsMock(...args),
  refreshAiSettings: (...args) => refreshAiSettingsMock(...args),
  isAiSettingsReady: (...args) => isAiSettingsReadyMock(...args),
  subscribeAiSettingsChanges: (...args) => subscribeAiSettingsChangesMock(...args),
}));

vi.mock('../../utils/navigationHistory.js', () => ({
  getRouteSource: (...args) => getRouteSourceMock(...args),
  getRouteDisplayLabel: (...args) => getRouteDisplayLabelMock(...args),
}));

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const globalStubs = {
  WordImageManager: { template: '<div class="word-image-manager-stub" />' },
  SpeakButton: { template: '<button class="speak-stub" />' },
  'el-breadcrumb': { template: '<div><slot /></div>' },
  'el-breadcrumb-item': {
    props: ['to'],
    template:
      '<a class="el-breadcrumb-item-stub" :data-path="typeof to === \'string\' ? to : to?.path"><slot /></a>',
  },
  'el-card': { template: '<div><slot name="header" /><slot /></div>' },
  'el-link': { template: '<a><slot /></a>' },
  'el-tag': { template: '<span><slot /></span>' },
  'el-dialog': { template: '<div><slot /><slot name="footer" /></div>' },
  'el-form': { template: '<form><slot /></form>' },
  'el-form-item': { template: '<div><slot /></div>' },
  'el-input': { template: '<input />' },
  'el-select': {
    props: ['modelValue', 'loading', 'placeholder', 'filterable', 'clearable', 'noDataText'],
    emits: ['update:modelValue'],
    template: `
      <select
        class="el-select"
        :value="modelValue"
        @change="$emit('update:modelValue', $event.target.value ? Number($event.target.value) : null)"
      >
        <slot />
      </select>
    `,
  },
  'el-option': {
    props: ['label', 'value'],
    template: '<option class="el-option" :value="value">{{ label }}</option>',
  },
  'el-button': {
    props: ['disabled', 'loading', 'type', 'link'],
    emits: ['click'],
    template:
      '<button class="el-btn" :disabled="disabled" :data-loading="loading" @click="$emit(\'click\')"><slot /></button>',
  },
};

const mountedWrappers = [];

const baseWord = {
  id: 1,
  name: 'stable',
  meaning: '稳定的',
  phonetic: '/ˈsteɪbəl/',
  remark: '词根测试',
  roots: [{ id: 7, name: 'sta', meaning: '站立' }],
};

const baseExamples = [
  { id: 11, sentence: 'The table is stable.', translation: '这张桌子很稳。', remark: '保留备注' },
  { id: 12, sentence: 'Prices remained stable.', translation: '价格保持稳定。', remark: '' },
];

async function createWrapper({ wordData = baseWord } = {}) {
  getWordMock.mockResolvedValue({ data: wordData });
  getWordReviewHistoryMock.mockResolvedValue({ data: { items: [] } });
  getExamplesMock.mockResolvedValue({ data: baseExamples });
  getRootsMock.mockResolvedValue({
    data: [
      { id: 7, name: 'sta', meaning: '站立' },
      { id: 8, name: 'termin', meaning: '结束' },
    ],
  });
  const settings = { providerId: 'openai', model: 'gpt-test', hasApiKey: true };
  loadAiSettingsMock.mockReturnValue(settings);
  refreshAiSettingsMock.mockResolvedValue(settings);
  isAiSettingsReadyMock.mockReturnValue(true);
  updateExampleMock.mockResolvedValue({});
  updateWordMock.mockResolvedValue({});
  deleteWordMock.mockResolvedValue({});
  createWordMock.mockResolvedValue({ msg: '添加成功' });

  const wrapper = mount(WordDetailView, {
    props: { id: '1' },
    global: {
      stubs: globalStubs,
      mocks: {
        $router: { push: vi.fn() },
      },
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

describe('WordDetailView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routeMock.params.id = '1';
    routeMock.fullPath = '/word/1';
    getRouteSourceMock.mockReturnValue(null);
  });

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount();
    }
  });

  it('展示学习情况', async () => {
    const wrapper = await createWrapper({
      wordData: {
        ...baseWord,
        review: {
          status: 'review',
          reviewCount: 6,
          successCount: 5,
          perfectStreakCount: 1,
          lastReviewedAt: '2026-01-02T08:00:00.000Z',
        },
      },
    });
    expect(wrapper.text()).toContain('学习情况');
    expect(wrapper.text()).toContain('复习中');
    expect(wrapper.text()).toContain('83%');
  });

  it('分别提示复习历史正在加载和请求失败', async () => {
    let rejectHistory;
    getWordReviewHistoryMock.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          rejectHistory = reject;
        })
    );
    const wrapper = await createWrapper();
    await settleRequests();

    expect(wrapper.text()).toContain('正在加载复习记录');
    expect(wrapper.text()).not.toContain('还没有复习记录');

    rejectHistory(new Error('Unavailable'));
    await settleRequests();

    expect(wrapper.text()).toContain('复习记录加载失败');
    expect(wrapper.text()).not.toContain('还没有复习记录');
  });

  it('重新生成时会排除当前已有例句并覆盖当前例句', async () => {
    getAiExampleSuggestionsMock.mockResolvedValue({
      data: {
        items: [
          { sentence: 'The market looks stable now.', translation: '现在市场看起来稳定了。' },
        ],
      },
    });

    const wrapper = await createWrapper();
    const regenerateButton = wrapper
      .findAll('.el-btn')
      .find((button) => button.text().includes('重新生成'));

    await regenerateButton.trigger('click');
    await flushPromises();

    expect(getAiExampleSuggestionsMock).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ providerId: 'openai', model: 'gpt-test', hasApiKey: true }),
      {
        excludedSentences: ['The table is stable.', 'Prices remained stable.'],
        sourceSentence: 'The table is stable.',
      }
    );
    expect(updateExampleMock).toHaveBeenCalledWith(11, {
      sentence: 'The market looks stable now.',
      translation: '现在市场看起来稳定了。',
      remark: '保留备注',
    });
    expect(getExamplesMock).toHaveBeenCalledTimes(2);
    expect(elMessage.success).toHaveBeenCalledWith('已重新生成该例句');
  });
  it('多入口单词详情页会把上一跳渲染成可点击面包屑', async () => {
    getRouteSourceMock.mockReturnValue({
      name: 'RootDetail',
      fullPath: '/root/7',
      path: '/root/7',
      params: { id: '7' },
    });

    const wrapper = await createWrapper({
      wordData: {
        ...baseWord,
        roots: [
          { id: 5, name: 'ment', meaning: '行为或结果' },
          { id: 7, name: 'sta', meaning: '站立' },
        ],
      },
    });

    const breadcrumbItems = wrapper.findAll('.el-breadcrumb-item-stub');
    const previousItem = breadcrumbItems.find((item) => item.text().includes('词根：sta'));

    expect(previousItem).toBeTruthy();
    expect(previousItem?.attributes('data-path')).toBe('/root/7');
  });

  it('AI 首次返回重复例句时会自动重试并使用不重复结果', async () => {
    getAiExampleSuggestionsMock
      .mockResolvedValueOnce({
        data: {
          items: [{ sentence: 'The table is stable.', translation: '这张桌子很稳。' }],
        },
      })
      .mockResolvedValueOnce({
        data: {
          items: [{ sentence: 'Her condition is stable.', translation: '她的情况很稳定。' }],
        },
      });

    const wrapper = await createWrapper();
    const regenerateButton = wrapper
      .findAll('.el-btn')
      .find((button) => button.text().includes('重新生成'));

    await regenerateButton.trigger('click');
    await flushPromises();

    expect(getAiExampleSuggestionsMock).toHaveBeenCalledTimes(2);
    expect(getAiExampleSuggestionsMock).toHaveBeenNthCalledWith(
      2,
      '1',
      expect.objectContaining({ providerId: 'openai', model: 'gpt-test', hasApiKey: true }),
      {
        excludedSentences: ['The table is stable.', 'Prices remained stable.'],
        sourceSentence: 'The table is stable.',
      }
    );
    expect(updateExampleMock).toHaveBeenCalledWith(11, {
      sentence: 'Her condition is stable.',
      translation: '她的情况很稳定。',
      remark: '保留备注',
    });
  });

  it('单词详情页可以直接编辑当前单词', async () => {
    const wrapper = await createWrapper();
    const editButton = wrapper.find('.word-edit-btn');

    expect(editButton.exists()).toBe(true);
    expect(editButton.text()).toBe('编辑');

    await editButton.trigger('click');
    wrapper.vm.setWordFormForTest({
      name: 'stability',
      meaning: '稳定性',
      phonetic: '/stəˈbɪləti/',
      remark: '新备注',
    });
    await wrapper.vm.handleSaveWord();
    await flushPromises();

    expect(updateWordMock).toHaveBeenCalledWith('1', {
      name: 'stability',
      meaning: '稳定性',
      phonetic: '/stəˈbɪləti/',
      remark: '新备注',
    });
    expect(getWordMock).toHaveBeenCalledTimes(2);
    expect(elMessage.success).toHaveBeenCalledWith('更新成功');
  });

  it('可以把当前单词添加到已有词根中', async () => {
    const wrapper = await createWrapper();
    wrapper.vm.setWordForTest(baseWord);
    wrapper.vm.setSelectedRootIdForTest(8);
    await wrapper.vm.handleAddRoot();
    await flushPromises();

    expect(createWordMock).toHaveBeenCalledWith({
      name: 'stable',
      meaning: '稳定的',
      phonetic: '/ˈsteɪbəl/',
      remark: '词根测试',
      rootId: 8,
    });
    expect(getWordMock).toHaveBeenCalledTimes(2);
    expect(elMessage.success).toHaveBeenCalledWith('添加成功');
  });

  it('删除多个词根中的一个时只更新剩余关联', async () => {
    const wrapper = await createWrapper();
    wrapper.vm.setWordForTest({
      ...baseWord,
      roots: [
        { id: 7, name: 'sta', meaning: '站立' },
        { id: 8, name: 'termin', meaning: '结束' },
      ],
    });
    wrapper.vm.setSelectedDeleteRootIdForTest(8);
    await wrapper.vm.handleDeleteRoot();

    expect(elMessageBox.confirm).toHaveBeenCalled();
    expect(updateWordMock).toHaveBeenCalledWith('1', {
      name: 'stable',
      meaning: '稳定的',
      phonetic: '/ˈsteɪbəl/',
      remark: '词根测试',
      rootIds: [7],
    });
    expect(deleteWordMock).not.toHaveBeenCalled();
    expect(getWordMock).toHaveBeenCalledTimes(2);
    expect(elMessage.success).toHaveBeenCalledWith('删除成功');
  });

  it('删除最后一个词根时会同步删除单词、例句和复习记录', async () => {
    const wrapper = await createWrapper();
    wrapper.vm.setWordForTest({
      ...baseWord,
      roots: [{ id: 7, name: 'sta', meaning: '站立' }],
    });
    wrapper.vm.setSelectedDeleteRootIdForTest(7);
    await wrapper.vm.handleDeleteRoot();

    expect(elMessageBox.confirm).toHaveBeenCalled();
    expect(deleteWordMock).toHaveBeenCalledWith('1');
    expect(updateWordMock).not.toHaveBeenCalled();
    expect(routerMock.push).toHaveBeenCalledWith('/');
    expect(elMessage.success).toHaveBeenCalledWith('删除成功，单词、例句和复习记录已同步删除');
  });
});
