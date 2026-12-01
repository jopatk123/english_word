import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import WordMasteryPanel from '../WordMasteryPanel.vue';
import { emptyReview } from '../../constants/wordMastery.js';

describe('WordMasteryPanel', () => {
  it('展示次数、正确率和最近答题', () => {
    const wrapper = mount(WordMasteryPanel, {
      props: {
        review: emptyReview({
          status: 'learning',
          reviewCount: 4,
          successCount: 3,
          perfectStreakCount: 1,
          lastReviewedAt: '2026-01-02T08:00:00.000Z',
        }),
        history: [
          { id: 2, quality: 4, reviewedAt: '2026-01-02T08:00:00.000Z' },
          { id: 1, quality: 1, reviewedAt: '2026-01-01T08:00:00.000Z' },
        ],
      },
    });
    expect(wrapper.text()).toContain('学习情况');
    expect(wrapper.text()).toContain('4');
    expect(wrapper.text()).toContain('75%');
    expect(wrapper.text()).toContain('连续简单 1/3');
    expect(wrapper.findAll('.word-mastery-tick')).toHaveLength(2);
  });
});
