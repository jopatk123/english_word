<template>
  <section class="word-mastery-panel" aria-label="学习情况">
    <header class="word-mastery-panel-head">
      <h3>学习情况</h3>
      <WordMasteryBadge :review="review" variant="tag" show-due />
    </header>

    <p v-if="streakText" class="word-mastery-streak">{{ streakText }}</p>

    <dl class="word-mastery-stats">
      <div>
        <dt>复习次数</dt>
        <dd>{{ reviewCount }}</dd>
      </div>
      <div>
        <dt>正确率</dt>
        <dd>{{ rateText }}</dd>
      </div>
      <div>
        <dt>上次复习</dt>
        <dd>{{ lastReviewedText }}</dd>
      </div>
      <div>
        <dt>下次复习</dt>
        <dd>{{ nextReviewText }}</dd>
      </div>
    </dl>

    <p class="word-mastery-ease">难度：{{ difficulty }}</p>

    <div class="word-mastery-history">
      <span class="word-mastery-history-label">最近答题</span>
      <p v-if="historyStatus === 'loading'" class="word-mastery-history-empty">正在加载复习记录…</p>
      <p v-else-if="historyStatus === 'error'" class="word-mastery-history-empty">
        复习记录加载失败
      </p>
      <ol v-else-if="history.length" class="word-mastery-ticks">
        <li
          v-for="item in history"
          :key="item.id"
          class="word-mastery-tick"
          :class="`is-${qualityOf(item.quality).key}`"
          :title="qualityTitle(item)"
        />
      </ol>
      <p v-else class="word-mastery-history-empty">还没有复习记录</p>
    </div>
  </section>
</template>

<script setup>
  import { computed } from 'vue';
  import WordMasteryBadge from './WordMasteryBadge.vue';
  import {
    WORD_MASTERY_QUALITY,
    easeLabel,
    formatDueHint,
    formatReviewedAt,
    streakProgress,
    successRate,
  } from '../constants/wordMastery.js';

  const props = defineProps({
    review: {
      type: Object,
      default: null,
    },
    history: {
      type: Array,
      default: () => [],
    },
    historyStatus: {
      type: String,
      default: 'loaded',
    },
  });

  const reviewCount = computed(() => Number(props.review?.reviewCount) || 0);
  const rateText = computed(() => {
    const rate = successRate(props.review);
    return rate === null ? '—' : `${rate}%`;
  });
  const lastReviewedText = computed(() => formatReviewedAt(props.review?.lastReviewedAt));
  const nextReviewText = computed(() => formatDueHint(props.review) || '尚未安排');
  const difficulty = computed(() => easeLabel(props.review?.easeFactor));
  const streakText = computed(() => {
    const streak = streakProgress(props.review);
    if (!streak) return '';
    return `距离已掌握：到期独立答对 ${streak.current}/${streak.target}`;
  });

  const qualityOf = (quality) => WORD_MASTERY_QUALITY[quality] || { label: '未知', key: 'again' };

  const qualityTitle = (item) => {
    const label = qualityOf(item.quality).label;
    const when = formatReviewedAt(item.reviewedAt);
    return when === '尚未复习' ? label : `${label} · ${when}`;
  };
</script>
