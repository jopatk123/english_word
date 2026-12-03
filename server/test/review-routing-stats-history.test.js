import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Root, User, Word, WordRoot, WordReview } from '../models/index.js';
import { buildReviewApp, createReviewFixture, createTestSuffix } from './review-test-utils.js';
import { ensureDefaultRoot } from '../utils/defaultRoot.js';

let fixture;

beforeEach(async () => {
  fixture = await createReviewFixture();
});

describe('GET /review/stats', () => {
  it('按时区统计今日已复习，避免跨时区漏算', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-08T01:00:00Z'));

    try {
      const isolatedUser = await User.create({
        username: `stats_user_${createTestSuffix()}`,
        password: 'x',
      });
      const isolatedApp = buildReviewApp(isolatedUser.id);
      const reviewedWord = await Word.create({
        name: `stats_today_${createTestSuffix()}`,
        meaning: '今日已复习测试',
        userId: isolatedUser.id,
      });
      await WordReview.create({
        userId: isolatedUser.id,
        wordId: reviewedWord.id,
        status: 'review',
        interval: 6,
        easeFactor: 2.5,
        dueDate: '2026-04-09',
        reviewCount: 1,
        lastReviewedAt: new Date('2026-04-07T17:00:00Z'),
      });

      const res = await request(isolatedApp).get('/review/stats?tz=Asia/Shanghai');
      expect(res.status).toBe(200);
      expect(res.body.data.todayReviewed).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('返回用户视角统计，且总数等于学习中+已掌握', async () => {
    const reviewWord = await Word.create({
      name: `stats_review_${createTestSuffix()}`,
      meaning: '复习中',
      userId: fixture.userId,
    });
    await WordRoot.create({ wordId: reviewWord.id, rootId: fixture.rootId });
    await WordReview.create({
      userId: fixture.userId,
      wordId: reviewWord.id,
      status: 'review',
      interval: 6,
      easeFactor: 2.6,
      dueDate: '2099-01-05',
      reviewCount: 4,
    });

    const res = await request(fixture.app).get('/review/stats');
    expect(res.status).toBe(200);
    const s = res.body.data;
    expect(typeof s.total).toBe('number');
    expect(typeof s.due).toBe('number');
    expect(typeof s.new).toBe('number');
    expect(typeof s.learning).toBe('number');
    expect(typeof s.known).toBe('number');
    expect(typeof s.knownReviewCount).toBe('number');
    expect(typeof s.todayReviewed).toBe('number');
    expect(s).not.toHaveProperty('weekDue');
    expect(s.total).toBe(s.learning + s.known);
    expect(s.new).toBe(0);
    expect(s.learning).toBeGreaterThan(0);
  });

  it('knownReviewCount 按 10% 计算且最少 1 最多 30', async () => {
    const user = await User.create({
      username: `kr_stats_${createTestSuffix()}`,
      password: 'x',
    });
    const app = buildReviewApp(user.id);
    const root = await Root.create({
      name: `kr_stats_root_${createTestSuffix()}`,
      meaning: '统计',
      userId: user.id,
    });

    // 创建 15 个已掌握单词，10% = 1.5 → ceil = 2
    for (let i = 0; i < 15; i++) {
      const w = await Word.create({
        name: `kr_stats_${i}_${createTestSuffix()}`,
        meaning: `word-${i}`,
        userId: user.id,
      });
      await WordRoot.create({ wordId: w.id, rootId: root.id });
      await WordReview.create({
        userId: user.id,
        wordId: w.id,
        status: 'known',
        interval: 30,
        easeFactor: 2.5,
        dueDate: '2099-01-01',
        reviewCount: 5,
      });
    }

    const res = await request(app).get('/review/stats');
    expect(res.status).toBe(200);
    expect(res.body.data.known).toBe(15);
    expect(res.body.data.knownReviewCount).toBe(2);
  });

  it('今日稍后到期的短间隔单词不会提前计入待复习', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-09T11:00:00Z'));

    try {
      const isolatedUser = await User.create({
        username: `stats_short_user_${createTestSuffix()}`,
        password: 'x',
      });
      const isolatedApp = buildReviewApp(isolatedUser.id);
      const futureDueWord = await Word.create({
        name: `stats_short_${createTestSuffix()}`,
        meaning: '分钟级待复习',
        userId: isolatedUser.id,
      });
      const isolatedRoot = await Root.create({
        name: `stats_short_root_${createTestSuffix()}`,
        meaning: '短间隔词根',
        userId: isolatedUser.id,
      });
      await WordRoot.create({ wordId: futureDueWord.id, rootId: isolatedRoot.id });
      await WordReview.create({
        userId: isolatedUser.id,
        wordId: futureDueWord.id,
        status: 'learning',
        interval: 0,
        easeFactor: 2.5,
        dueDate: '2026-04-09',
        dueAt: new Date('2026-04-09T11:10:00Z'),
        reviewCount: 1,
      });

      const res = await request(isolatedApp).get('/review/stats');
      expect(res.status).toBe(200);
      // todayDue 仍按精确时间判断，未到点不计入
      expect(res.body.data.todayDue).toBe(0);
      expect(res.body.data.due).toBe(0);
      expect((await request(isolatedApp).get('/review/due')).body.data).toHaveLength(0);
      expect((await request(isolatedApp).get('/review/due?scope=practice')).body.data).toHaveLength(
        1
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('GET /review/roots-progress', () => {
  it('返回词根学习进度列表', async () => {
    const res = await request(fixture.app).get('/review/roots-progress');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    const r = res.body.data.find((item) => item.id === fixture.rootId);
    expect(r).toBeTruthy();
    expect(typeof r.known).toBe('number');
    expect(typeof r.learning).toBe('number');
    expect(r.learning + r.known).toBe(r.wordCount);
  });

  it('默认词根排在最前，其余词根按名称升序排列', async () => {
    const user = await User.create({
      username: `progress_user_${createTestSuffix()}`,
      password: 'x',
    });
    const app = buildReviewApp(user.id);

    const defaultRoot = await ensureDefaultRoot(user.id);
    const zetaRoot = await Root.create({
      name: `zeta_${createTestSuffix()}`,
      meaning: 'zeta',
      userId: user.id,
    });
    const alphaRoot = await Root.create({
      name: `alpha_${createTestSuffix()}`,
      meaning: 'alpha',
      userId: user.id,
    });

    const res = await request(app).get('/review/roots-progress');
    expect(res.status).toBe(200);
    expect(res.body.data.map((item) => item.id)).toEqual([
      defaultRoot.id,
      alphaRoot.id,
      zetaRoot.id,
    ]);
    expect(res.body.data[0].isDefault).toBe(true);
  });
});

describe('GET /review/history', () => {
  it('返回学习历史列表（默认 30 天）', async () => {
    await request(fixture.app).post(`/review/${fixture.wordId}/result`).send({ quality: 3 });
    const res = await request(fixture.app).get('/review/history');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it('days 参数限制查询范围', async () => {
    const res = await request(fixture.app).get('/review/history?days=7');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});

describe('GET /review/history/summary', () => {
  it('返回包含 daily 数组和 streak 的摘要对象', async () => {
    await request(fixture.app).post(`/review/${fixture.wordId}/result`).send({ quality: 3 });
    const res = await request(fixture.app).get('/review/history/summary');
    expect(res.status).toBe(200);
    const s = res.body.data;
    expect(Array.isArray(s.daily)).toBe(true);
    expect(typeof s.streak).toBe('number');
    expect(typeof s.totalReviews).toBe('number');
  });

  it('tz 非法时回退到 UTC 分组而不是报错', async () => {
    await request(fixture.app).post(`/review/${fixture.wordId}/result`).send({ quality: 4 });
    const res = await request(fixture.app).get('/review/history/summary?tz=Invalid/Zone');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.daily)).toBe(true);
  });
});

describe('GET /review/export', () => {
  it('导出 JSON 时返回结构化学习数据', async () => {
    const res = await request(fixture.app).get('/review/export?format=json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.headers['content-disposition']).toContain('learning-data.json');
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('exportedAt');
    expect(res.body).toHaveProperty('total');
  });

  it('导出 CSV 时返回 BOM + 表头', async () => {
    const res = await request(fixture.app).get('/review/export?format=csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('learning-data.csv');
    expect(res.text.startsWith('\ufeffword,meaning,phonetic')).toBe(true);
  });
});
