export function mapRootSummary(root) {
  return { id: root.id, name: root.name, meaning: root.meaning };
}

export const WORD_REVIEW_SUMMARY_ATTRIBUTES = Object.freeze([
  'status',
  'dueAt',
  'dueDate',
  'interval',
  'easeFactor',
  'reviewCount',
  'successCount',
  'perfectStreakCount',
  'masteryStreak',
  'lastReviewedAt',
  'paused',
]);

const EMPTY_REVIEW = Object.freeze({
  status: 'new',
  dueAt: null,
  dueDate: null,
  interval: 0,
  easeFactor: 2.5,
  reviewCount: 0,
  successCount: 0,
  perfectStreakCount: 0,
  masteryStreak: 0,
  lastReviewedAt: null,
  paused: false,
});

function pickReviewField(review, key, fallback) {
  if (!review) return fallback;
  if (review[key] !== undefined && review[key] !== null) return review[key];
  return fallback;
}

export function serializeReview(review) {
  if (!review) return { ...EMPTY_REVIEW };
  return {
    status: review.status || 'new',
    dueAt: review.dueAt ?? null,
    dueDate: review.dueDate ?? null,
    interval: pickReviewField(review, 'interval', 0),
    easeFactor: pickReviewField(review, 'easeFactor', 2.5),
    reviewCount: pickReviewField(review, 'reviewCount', 0),
    successCount: pickReviewField(review, 'successCount', 0),
    perfectStreakCount: pickReviewField(review, 'perfectStreakCount', 0),
    masteryStreak: pickReviewField(review, 'masteryStreak', 0),
    lastReviewedAt: review.lastReviewedAt ?? null,
    paused: Boolean(review.paused),
  };
}

export function serializeExistingWord(word) {
  const review = serializeReview(word?.reviews?.[0]);
  return {
    id: word.id,
    name: word.name,
    meaning: word.meaning,
    roots: (word.roots || []).map(mapRootSummary),
    status: review.status,
    review,
  };
}

export function serializeWord(word, extra = {}) {
  const json = word.toJSON();
  delete json.reviews;
  const roots = (word.roots || json.roots || []).map(mapRootSummary);
  const review = serializeReview(word.reviews?.[0] ?? extra.review);
  const payload = {
    ...json,
    roots,
    exampleCount: extra.exampleCount ?? 0,
    status: extra.status ?? review.status,
    review,
  };
  if (extra.examples !== undefined) {
    payload.examples = extra.examples;
  } else {
    delete payload.examples;
  }
  return payload;
}
