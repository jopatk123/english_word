import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_WORD_SEARCH_DEBOUNCE_MS, useLocalWordSearch } from '../useLocalWordSearch.js';

const { getWordsMock, elMessage } = vi.hoisted(() => ({
  getWordsMock: vi.fn(),
  elMessage: {
    error: vi.fn(),
  },
}));

vi.mock('../../api/index.js', () => ({
  getWords: (...args) => getWordsMock(...args),
}));

vi.mock('element-plus', () => ({
  ElMessage: elMessage,
}));

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const mountComposable = () => {
  let result;
  const wrapper = mount({
    template: '<div />',
    setup() {
      result = useLocalWordSearch();
      return {};
    },
  });
  return { result, wrapper };
};

describe('useLocalWordSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    getWordsMock.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('立即查询会写入匹配单词', async () => {
    getWordsMock.mockResolvedValue({
      data: [{ id: 1, name: 'container', meaning: '容器' }],
    });
    const { result, wrapper } = mountComposable();

    const words = await result.searchWords('contain');
    await flushPromises();

    expect(getWordsMock).toHaveBeenCalledWith({ keyword: 'contain' });
    expect(words).toEqual([{ id: 1, name: 'container', meaning: '容器' }]);
    expect(result.wordResults.value).toHaveLength(1);
    wrapper.unmount();
  });

  it('空关键字会清空结果且不请求接口', async () => {
    const { result, wrapper } = mountComposable();
    result.wordResults.value = [{ id: 1, name: 'old' }];

    const words = await result.searchWords('   ');

    expect(getWordsMock).not.toHaveBeenCalled();
    expect(words).toEqual([]);
    expect(result.wordResults.value).toEqual([]);
    wrapper.unmount();
  });

  it('防抖查询在延迟后才发起请求', async () => {
    const { result, wrapper } = mountComposable();

    result.scheduleSearch('con');
    result.scheduleSearch('contain');
    await flushPromises();
    expect(getWordsMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(LOCAL_WORD_SEARCH_DEBOUNCE_MS);
    await flushPromises();

    expect(getWordsMock).toHaveBeenCalledTimes(1);
    expect(getWordsMock).toHaveBeenCalledWith({ keyword: 'contain' });
    wrapper.unmount();
  });

  it('查询失败时清空结果并提示', async () => {
    getWordsMock.mockRejectedValue(new Error('network'));
    const { result, wrapper } = mountComposable();

    const words = await result.searchWords('engine');
    await flushPromises();

    expect(words).toBeNull();
    expect(result.wordResults.value).toEqual([]);
    expect(elMessage.error).toHaveBeenCalledWith('搜索单词失败，请稍后重试');
    wrapper.unmount();
  });

  it('过期响应不会覆盖更新的关键字结果', async () => {
    let resolveFirst;
    getWordsMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({
        data: [{ id: 2, name: 'container' }],
      });

    const { result, wrapper } = mountComposable();
    const first = result.searchWords('con');
    const second = result.searchWords('contain');
    await second;
    resolveFirst({ data: [{ id: 1, name: 'con' }] });
    await first;
    await flushPromises();

    expect(result.wordResults.value).toEqual([{ id: 2, name: 'container' }]);
    wrapper.unmount();
  });

  it('输入新关键字时立即废弃旧请求，即使新请求还在防抖等待', async () => {
    let resolveOld;
    getWordsMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        })
    );
    const { result, wrapper } = mountComposable();

    const oldSearch = result.searchWords('old');
    result.scheduleSearch('new');
    resolveOld({ data: [{ id: 1, name: 'old' }] });

    expect(await oldSearch).toBeNull();
    expect(result.wordResults.value).toEqual([]);
    expect(getWordsMock).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});
