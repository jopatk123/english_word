import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StudyDashboardView from '../StudyDashboardView.vue';

const pushMock = vi.fn();

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock }),
}));

const getReviewStatsMock = vi.fn();
const getReviewHistorySummaryMock = vi.fn();
const exportAllDataMock = vi.fn();
const importAllDataMock = vi.fn();

vi.mock('../../api/index.js', () => ({
  getReviewStats: (...args) => getReviewStatsMock(...args),
  getReviewHistorySummary: (...args) => getReviewHistorySummaryMock(...args),
  exportAllData: (...args) => exportAllDataMock(...args),
  importAllData: (...args) => importAllDataMock(...args),
}));

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn() },
}));

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const globalStubs = {
  'el-breadcrumb': { template: '<div><slot /></div>' },
  'el-breadcrumb-item': { template: '<div><slot /></div>' },
  'el-button': {
    props: ['disabled', 'loading', 'size', 'type', 'plain'],
    emits: ['click'],
    template:
      '<button class="el-btn" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  'el-table': { template: '<div class="el-table-stub" />' },
  'el-table-column': { template: '<div class="el-table-column-stub" />' },
  'el-progress': true,
  'el-link': { template: '<a><slot /></a>' },
  'el-tag': { template: '<span><slot /></span>' },
  StudyWordBrowser: { template: '<div class="study-word-browser-stub" />' },
};

const mountedWrappers = [];

async function createWrapper(statsOverrides = {}) {
  getReviewStatsMock.mockResolvedValue({
    data: {
      total: 8,
      due: 0,
      todayDue: 0,
      new: 0,
      learning: 5,
      known: 3,
      knownReviewCount: 1,
      todayReviewed: 2,
      overdue: 1,
      ...statsOverrides,
    },
  });
  getReviewHistorySummaryMock.mockResolvedValue({ data: { streak: 1, totalReviews: 9 } });
  exportAllDataMock.mockResolvedValue({});
  importAllDataMock.mockResolvedValue({ msg: 'ok' });

  const wrapper = mount(StudyDashboardView, {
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

describe('StudyDashboardView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount();
    }
    vi.useRealTimers();
  });

  it('无待复习但有单词时，主按钮提供自选加练', async () => {
    const wrapper = await createWrapper({ due: 0, total: 8 });
    expect(wrapper.text()).toContain('再练几个');
    expect(wrapper.text()).toContain('当前到期词已练完');
    expect(wrapper.text()).toContain('总单词数');
    expect(wrapper.text()).toContain('已掌握复习');
  });

  it('展示单词浏览区而非词根进度表', async () => {
    const wrapper = await createWrapper({ total: 8 });
    expect(wrapper.find('.study-word-browser-stub').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('按词根查看掌握进度');
    expect(wrapper.text()).not.toContain('管理学习队列');
  });

  it('已掌握复习卡展示数量信息并跳转到 known-review scope', async () => {
    const wrapper = await createWrapper({ known: 42, knownReviewCount: 5 });
    expect(wrapper.text()).toContain('已掌握 42 个');
    expect(wrapper.text()).toContain('本次复习 5 个');
    expect(wrapper.text()).toContain('优先复习最久未回顾的单词');

    const cards = wrapper.findAll('.stat-card');
    await cards[5].trigger('click');
    expect(pushMock).toHaveBeenCalledWith({
      path: '/study/session',
      query: { scope: 'known-review' },
    });
  });

  it('无已掌握单词时已掌握复习卡不可点击', async () => {
    const wrapper = await createWrapper({ known: 0, knownReviewCount: 0 });
    expect(wrapper.text()).toContain('暂无已掌握单词');

    const cards = wrapper.findAll('.stat-card');
    await cards[5].trigger('click');
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('点击再练几个进入加练队列', async () => {
    const wrapper = await createWrapper({ due: 0, total: 8 });
    const primaryBtn = wrapper.findAll('.el-btn')[0];
    await primaryBtn.trigger('click');
    expect(pushMock).toHaveBeenCalledWith({ path: '/study/session', query: { scope: 'practice' } });
  });

  it('只剩已掌握词时加练使用已掌握抽查', async () => {
    const wrapper = await createWrapper({ due: 0, learning: 0, known: 8 });
    await wrapper.findAll('.el-btn')[0].trigger('click');
    expect(pushMock).toHaveBeenCalledWith({
      path: '/study/session',
      query: { scope: 'known-review' },
    });
  });

  it('到期队列清零后仍能从看板恢复另一轮进度', async () => {
    localStorage.setItem('user', JSON.stringify({ id: 24 }));
    localStorage.setItem(
      'study-session-progress:24',
      JSON.stringify({ index: 1, mode: 'spelling', scope: 'learning', wordIds: [1, 2, 1] })
    );
    try {
      const wrapper = await createWrapper({ due: 0 });
      await wrapper
        .findAll('.el-btn')
        .find((btn) => btn.text() === '继续上次')
        .trigger('click');
      expect(pushMock).toHaveBeenCalledWith({
        path: '/study/session',
        query: { scope: 'learning', resume: '1' },
      });
    } finally {
      localStorage.clear();
    }
  });

  it('点击今日已复习数字卡片进入今日已复习集合', async () => {
    const wrapper = await createWrapper({ todayReviewed: 2 });
    const cards = wrapper.findAll('.stat-card');
    await cards[1].trigger('click');
    expect(pushMock).toHaveBeenCalledWith({
      path: '/study/session',
      query: { scope: 'today-reviewed' },
    });
  });

  it('点击待复习卡片进入今日待复习集合', async () => {
    const wrapper = await createWrapper({ due: 6, todayDue: 2, overdue: 4 });
    const cards = wrapper.findAll('.stat-card');
    await cards[0].trigger('click');
    expect(pushMock).toHaveBeenCalledWith({ path: '/study/session', query: { scope: 'due' } });
  });

  it('点击总单词数卡片进入全部单词集合', async () => {
    const wrapper = await createWrapper({ total: 8 });
    const cards = wrapper.findAll('.stat-card');
    await cards[2].trigger('click');
    expect(pushMock).toHaveBeenCalledWith({ path: '/study/session', query: { scope: 'all' } });
  });

  it('点击学习中和已掌握卡片进入对应集合', async () => {
    const wrapper = await createWrapper({ learning: 5, known: 3 });
    const cards = wrapper.findAll('.stat-card');
    await cards[3].trigger('click');
    await cards[4].trigger('click');
    expect(pushMock).toHaveBeenNthCalledWith(1, {
      path: '/study/session',
      query: { scope: 'learning' },
    });
    expect(pushMock).toHaveBeenNthCalledWith(2, {
      path: '/study/session',
      query: { scope: 'known' },
    });
  });

  it('标签页重新可见时会刷新统计', async () => {
    await createWrapper();
    expect(getReviewStatsMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(getReviewStatsMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(getReviewStatsMock).toHaveBeenCalledTimes(2);
  });

  it('跨天后会自动刷新统计', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-05T23:59:10'));

    await createWrapper();
    expect(getReviewStatsMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-04-06T00:00:20'));
    await vi.advanceTimersByTimeAsync(60 * 1000);
    await flushPromises();

    expect(getReviewStatsMock).toHaveBeenCalledTimes(2);
  });

  it('页面可见时每分钟刷新统计，支持分钟级待复习变化', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-05T12:00:00'));

    await createWrapper();
    expect(getReviewStatsMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-04-05T12:01:01'));
    await vi.advanceTimersByTimeAsync(60 * 1000);
    await flushPromises();

    expect(getReviewStatsMock).toHaveBeenCalledTimes(2);
  });
});
