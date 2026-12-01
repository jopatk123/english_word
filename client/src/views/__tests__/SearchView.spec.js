import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SearchView from '../SearchView.vue';
import { LOCAL_WORD_SEARCH_DEBOUNCE_MS } from '../../composables/useLocalWordSearch.js';

// 使用 reactive 使 watch(() => route.query.q) 能侦听到变化
const routeMock = reactive({ query: {} });

const {
  analyzeWordMock,
  analyzeSentenceMock,
  getWordsMock,
  loadAiSettingsMock,
  refreshAiSettingsMock,
  isAiSettingsReadyMock,
  findAiProviderByIdMock,
  subscribeAiSettingsChangesMock,
  speakMock,
  routerPushMock,
  elMessage,
} = vi.hoisted(() => ({
  analyzeWordMock: vi.fn(),
  analyzeSentenceMock: vi.fn(),
  getWordsMock: vi.fn(),
  loadAiSettingsMock: vi.fn(),
  refreshAiSettingsMock: vi.fn(),
  isAiSettingsReadyMock: vi.fn(),
  findAiProviderByIdMock: vi.fn(),
  subscribeAiSettingsChangesMock: vi.fn(() => () => {}),
  speakMock: vi.fn(),
  routerPushMock: vi.fn(),
  elMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('vue-router', () => ({
  useRoute: () => routeMock,
  useRouter: () => ({ push: routerPushMock }),
}));

vi.mock('../../api/index.js', () => ({
  analyzeWord: (...args) => analyzeWordMock(...args),
  analyzeSentence: (...args) => analyzeSentenceMock(...args),
  getWords: (...args) => getWordsMock(...args),
}));

vi.mock('../../utils/aiSettings.js', () => ({
  findAiProviderById: (...args) => findAiProviderByIdMock(...args),
  loadAiSettings: (...args) => loadAiSettingsMock(...args),
  refreshAiSettings: (...args) => refreshAiSettingsMock(...args),
  isAiSettingsReady: (...args) => isAiSettingsReadyMock(...args),
  subscribeAiSettingsChanges: (...args) => subscribeAiSettingsChangesMock(...args),
}));

vi.mock('../../utils/speech.js', () => ({
  useSpeech: () => ({ speak: speakMock }),
}));

vi.mock('element-plus', () => ({
  ElMessage: elMessage,
}));

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const globalStubs = {
  WordAnalysisResult: { template: '<div class="word-result-stub" />' },
  SentenceAnalysisResult: { template: '<div class="sentence-result-stub" />' },
  Search: { template: '<i class="search-icon-stub" />' },
  'el-breadcrumb': { template: '<div><slot /></div>' },
  'el-breadcrumb-item': { template: '<div><slot /></div>' },
  'el-card': { template: '<section><slot name="header" /><slot /></section>' },
  'el-form': { template: '<form><slot /></form>' },
  'el-alert': { template: '<div class="el-alert-stub"><slot /></div>' },
  'el-tag': { template: '<span class="el-tag-stub"><slot /></span>' },
  'el-icon': { template: '<span class="el-icon-stub"><slot /></span>' },
  'el-input': {
    props: ['modelValue'],
    emits: ['update:modelValue', 'clear', 'input'],
    template:
      '<div class="el-input-stub"><input class="el-input-inner" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value); $emit(\'input\', $event.target.value)" /><button class="clear-input" @click="$emit(\'update:modelValue\', \'\'); $emit(\'clear\'); $emit(\'input\', \'\')" /><slot name="prefix" /><slot name="append" /></div>',
  },
  SpeakButton: { template: '<span class="speak-button-stub" />' },
  'el-table': true,
  'el-link': {
    emits: ['click'],
    template: '<button class="el-link-stub" @click="$emit(\'click\')"><slot /></button>',
  },
  'el-button': {
    props: ['loading'],
    emits: ['click'],
    template:
      '<button class="el-btn" :data-loading="loading" @click="$emit(\'click\')"><slot /></button>',
  },
};

const mountedWrappers = [];

async function createWrapper() {
  const settings = { providerId: 'openai', model: 'gpt-test', hasApiKey: true };
  loadAiSettingsMock.mockReturnValue(settings);
  refreshAiSettingsMock.mockResolvedValue(settings);
  isAiSettingsReadyMock.mockReturnValue(true);
  findAiProviderByIdMock.mockReturnValue({ name: 'OpenAI' });

  const wrapper = mount(SearchView, {
    global: {
      stubs: globalStubs,
    },
  });

  mountedWrappers.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe('SearchView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getWordsMock.mockResolvedValue({ data: [] });
    // 清空 query 而不是替换对象，保持 reactive 代理的响应性
    for (const key of Object.keys(routeMock.query)) {
      delete routeMock.query[key];
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount();
    }
  });

  it('单词搜索成功后会自动朗读一次', async () => {
    analyzeWordMock.mockResolvedValue({
      data: {
        analysis: {
          word: 'engine',
          phonetic: '/ˈendʒɪn/',
          meaning: '发动机',
          partOfSpeech: [],
          roots: [],
          examples: [],
        },
      },
    });

    const wrapper = await createWrapper();
    await wrapper.find('input.el-input-inner').setValue('Engine');
    await wrapper.find('.el-btn').trigger('click');
    await flushPromises();

    expect(analyzeWordMock).toHaveBeenCalledWith(
      'Engine',
      expect.objectContaining({
        providerId: 'openai',
        model: 'gpt-test',
        hasApiKey: true,
      })
    );
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock).toHaveBeenCalledWith('engine');
  });

  it('句子搜索成功后不会自动朗读', async () => {
    analyzeSentenceMock.mockResolvedValue({
      data: {
        sentence: 'This is a test sentence.',
        meaning: '这是一个测试句子。',
      },
    });

    const wrapper = await createWrapper();
    await wrapper.find('input.el-input-inner').setValue('This is a test sentence.');
    await wrapper.find('.el-btn').trigger('click');
    await flushPromises();

    expect(analyzeSentenceMock).toHaveBeenCalledWith(
      'This is a test sentence.',
      expect.objectContaining({
        providerId: 'openai',
        model: 'gpt-test',
        hasApiKey: true,
      })
    );
    expect(speakMock).not.toHaveBeenCalled();
  });

  it('route.query.q 变更后自动重新触发搜索', async () => {
    analyzeWordMock.mockResolvedValue({
      data: {
        analysis: {
          word: 'inspect',
          phonetic: '/ɪnˈspekt/',
          meaning: '检查',
          partOfSpeech: [],
          roots: [],
          examples: [],
        },
      },
    });

    const wrapper = await createWrapper();

    // 模拟路由 query 变化（同页面跳转 /search?q=inspect）
    routeMock.query.q = 'inspect';
    await flushPromises();

    expect(analyzeWordMock).toHaveBeenCalledWith('inspect', expect.any(Object));
    wrapper.unmount();
    mountedWrappers.pop(); // 已手动 unmount
  });

  it('重新生成例句时带上原句，并保持该句中的词性', async () => {
    analyzeWordMock.mockResolvedValue({
      data: {
        analysis: {
          examples: [
            {
              sentence: 'A new book arrived.',
              translation: '来了一本新书。',
              partOfSpeech: 'n.',
            },
          ],
        },
      },
    });

    const wrapper = await createWrapper();
    wrapper.vm.wordResult = {
      analysis: {
        word: 'book',
        partOfSpeech: [
          { type: 'n.', meaning: '书' },
          { type: 'v.', meaning: '预订' },
        ],
        examples: [
          { sentence: 'This book is new.', translation: '这本书是新的。', partOfSpeech: 'n.' },
          { sentence: 'Please book a table.', translation: '请订一张桌子。', partOfSpeech: 'v.' },
        ],
      },
    };

    await wrapper.vm.handleRegenerateExample({ index: 0 });
    await flushPromises();

    expect(analyzeWordMock).toHaveBeenCalledWith('book', expect.any(Object), {
      excludedSentences: ['This book is new.', 'Please book a table.'],
      singleExample: true,
      sourceSentence: 'This book is new.',
      partOfSpeech: 'n.',
    });
    expect(wrapper.vm.wordResult.analysis.examples[0]).toMatchObject({
      sentence: 'A new book arrived.',
      partOfSpeech: 'n.',
    });
    expect(wrapper.vm.wordResult.analysis.examples[1].sentence).toBe('Please book a table.');
  });

  it('输入过程会防抖检索本地词库并展示已有单词', async () => {
    vi.useFakeTimers();
    getWordsMock.mockResolvedValue({
      data: [{ id: 9, name: 'container', meaning: 'n. 容器；集装箱', roots: [] }],
    });

    const wrapper = await createWrapper();
    await wrapper.find('input.el-input-inner').setValue('contain');
    expect(getWordsMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(LOCAL_WORD_SEARCH_DEBOUNCE_MS);
    await flushPromises();

    expect(getWordsMock).toHaveBeenCalledWith({ keyword: 'contain' });
    expect(wrapper.text()).toContain('container');
    expect(wrapper.text()).toContain('n. 容器；集装箱');

    vi.useRealTimers();
  });

  it('点击本地匹配单词会进入详情页，不会触发 AI 分析', async () => {
    vi.useFakeTimers();
    getWordsMock.mockResolvedValue({
      data: [{ id: 9, name: 'container', meaning: 'n. 容器；集装箱', roots: [] }],
    });

    const wrapper = await createWrapper();
    await wrapper.find('input.el-input-inner').setValue('contain');
    await vi.advanceTimersByTimeAsync(LOCAL_WORD_SEARCH_DEBOUNCE_MS);
    await flushPromises();

    const wordLink = wrapper
      .findAll('.el-link-stub')
      .find((node) => node.text().includes('container'));
    expect(wordLink).toBeDefined();
    await wordLink.trigger('click');

    expect(routerPushMock).toHaveBeenCalledWith('/word/9');
    expect(analyzeWordMock).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('清空输入后，尚未完成的词库查询和 AI 分析都不会恢复结果', async () => {
    let resolveWords;
    let resolveAnalysis;
    getWordsMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWords = resolve;
        })
    );
    analyzeWordMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAnalysis = resolve;
        })
    );

    const wrapper = await createWrapper();
    await wrapper.find('input.el-input-inner').setValue('engine');
    await wrapper.find('.el-btn').trigger('click');
    await wrapper.find('.clear-input').trigger('click');
    resolveWords({ data: [{ id: 1, name: 'engine' }] });
    resolveAnalysis({ data: { analysis: { word: 'engine' } } });
    await flushPromises();

    expect(wrapper.find('.search-results').exists()).toBe(false);
    expect(wrapper.vm.wordResult).toBeNull();
    expect(speakMock).not.toHaveBeenCalled();
  });

  it('提交中文释义时直接查询词库', async () => {
    const wrapper = await createWrapper();
    await wrapper.find('input.el-input-inner').setValue('容器');
    await wrapper.find('.el-btn').trigger('click');

    expect(getWordsMock).toHaveBeenCalledExactlyOnceWith({ keyword: '容器' });
    expect(analyzeWordMock).not.toHaveBeenCalled();
    expect(analyzeSentenceMock).not.toHaveBeenCalled();
  });
});
