import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import WordMasteryBadge from '../WordMasteryBadge.vue';
import { emptyReview } from '../../constants/wordMastery.js';

describe('WordMasteryBadge', () => {
  it('标签模式显示阶段文字', () => {
    const wrapper = mount(WordMasteryBadge, {
      props: { review: emptyReview({ status: 'learning' }), variant: 'tag' },
    });
    expect(wrapper.text()).toContain('学习中');
    expect(wrapper.classes()).toContain('is-learning');
  });

  it('未收录显示未收录', () => {
    const wrapper = mount(WordMasteryBadge, {
      props: { listed: false, variant: 'tag' },
    });
    expect(wrapper.text()).toContain('未收录');
  });

  it('到期时显示待复习', () => {
    const wrapper = mount(WordMasteryBadge, {
      props: {
        showDue: true,
        review: emptyReview({
          status: 'review',
          reviewCount: 3,
          lastReviewedAt: '2020-01-01T00:00:00.000Z',
          dueAt: '2020-01-02T00:00:00.000Z',
        }),
      },
    });
    expect(wrapper.text()).toContain('待复习');
  });

  it('暂停时只显示一个暂停标记', () => {
    const wrapper = mount(WordMasteryBadge, {
      props: { showDue: true, review: emptyReview({ status: 'review', paused: true }) },
    });

    expect(wrapper.findAll('.word-mastery-chip')).toHaveLength(1);
    expect(wrapper.get('.word-mastery-chip').text()).toBe('暂停');
    expect(wrapper.attributes('title')).toBe('复习中 · 已暂停');
  });
});
