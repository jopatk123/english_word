<template>
  <span class="word-mastery-badge" :class="[`is-${variant}`, `is-${level.value}`]" :title="tooltip">
    <span class="word-mastery-dots" aria-hidden="true">
      <span
        v-for="index in WORD_MASTERY_DOT_COUNT"
        :key="index"
        class="word-mastery-dot"
        :class="{ filled: index <= level.filledDots }"
      />
    </span>
    <span v-if="variant !== 'compact'" class="word-mastery-label">{{ level.label }}</span>
    <span v-if="review?.paused" class="word-mastery-chip is-paused">暂停</span>
    <span v-if="showDue && due" class="word-mastery-chip is-due">{{ due }}</span>
  </span>
</template>

<script setup>
  import { computed } from 'vue';
  import {
    WORD_MASTERY_DOT_COUNT,
    formatDueHint,
    getMasteryLevel,
    isReviewDue,
    masteryTooltip,
  } from '../constants/wordMastery.js';

  const props = defineProps({
    review: {
      type: Object,
      default: null,
    },
    listed: {
      type: Boolean,
      default: true,
    },
    variant: {
      type: String,
      default: 'tag',
      validator: (value) => ['compact', 'tag'].includes(value),
    },
    showDue: {
      type: Boolean,
      default: false,
    },
  });

  const level = computed(() => getMasteryLevel(props.review, { listed: props.listed }));
  const due = computed(() => {
    if (!props.showDue || !props.listed) return '';
    return isReviewDue(props.review) ? '待复习' : formatDueHint(props.review);
  });
  const tooltip = computed(() => masteryTooltip(props.review, { listed: props.listed }));
</script>
