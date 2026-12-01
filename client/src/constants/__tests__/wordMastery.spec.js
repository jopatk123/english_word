import { describe, expect, it } from 'vitest';
import {
  easeLabel,
  emptyReview,
  formatDueHint,
  getMasteryLevel,
  isReviewDue,
  resolveMasteryStatus,
  streakProgress,
  successRate,
} from '../wordMastery.js';

describe('wordMastery', () => {
  it('未收录和缺省记录都落到未学', () => {
    expect(resolveMasteryStatus(null, { listed: false })).toBe('unlisted');
    expect(resolveMasteryStatus(null)).toBe('new');
    expect(getMasteryLevel(null).label).toBe('未学');
    expect(getMasteryLevel(emptyReview({ status: 'review' })).label).toBe('复习中');
  });

  it('从没复习过的新词不显示待复习', () => {
    const review = emptyReview({ dueAt: new Date().toISOString() });
    expect(isReviewDue(review)).toBe(false);
    expect(formatDueHint(review)).toBe('');
  });

  it('已复习且到期显示待复习', () => {
    const review = emptyReview({
      status: 'learning',
      reviewCount: 2,
      lastReviewedAt: '2026-01-01T00:00:00.000Z',
      dueAt: '2026-01-01T00:00:00.000Z',
    });
    expect(isReviewDue(review, new Date('2026-06-01'))).toBe(true);
    expect(formatDueHint(review, new Date('2026-06-01'))).toBe('待复习');
  });

  it('正确率、难度和连胜进度', () => {
    expect(successRate(emptyReview())).toBeNull();
    expect(successRate(emptyReview({ reviewCount: 4, successCount: 3 }))).toBe(75);
    expect(easeLabel(2.0)).toBe('偏难');
    expect(easeLabel(2.5)).toBe('正常');
    expect(easeLabel(3.1)).toBe('容易');
    expect(streakProgress(emptyReview({ perfectStreakCount: 2 }))).toEqual({
      current: 2,
      target: 3,
    });
    expect(streakProgress(emptyReview({ status: 'known' }))).toBeNull();
  });
});
