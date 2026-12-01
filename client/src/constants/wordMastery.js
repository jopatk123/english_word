export const WORD_MASTERY_LEVELS = Object.freeze([
  { value: 'new', label: '未学', filledDots: 1 },
  { value: 'learning', label: '学习中', filledDots: 2 },
  { value: 'review', label: '复习中', filledDots: 3 },
  { value: 'known', label: '已掌握', filledDots: 4 },
]);

export const WORD_MASTERY_LEVEL_MAP = Object.freeze(
  Object.fromEntries(WORD_MASTERY_LEVELS.map((level) => [level.value, level]))
);

export const WORD_MASTERY_UNLISTED = Object.freeze({
  value: 'unlisted',
  label: '未收录',
  filledDots: 0,
});

export const WORD_MASTERY_QUALITY = Object.freeze({
  1: { label: '忘记', key: 'again' },
  2: { label: '困难', key: 'hard' },
  3: { label: '一般', key: 'good' },
  4: { label: '简单', key: 'easy' },
});

export const KNOWN_PERFECT_STREAK_THRESHOLD = 3;

export const WORD_MASTERY_DOT_COUNT = 4;

export function emptyReview(overrides = {}) {
  return {
    status: 'new',
    dueAt: null,
    dueDate: null,
    interval: 0,
    easeFactor: 2.5,
    reviewCount: 0,
    successCount: 0,
    perfectStreakCount: 0,
    lastReviewedAt: null,
    paused: false,
    ...overrides,
  };
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function localDateStr(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDateOnly(dateStr) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

export function resolveMasteryStatus(review, { listed = true } = {}) {
  if (!listed) return WORD_MASTERY_UNLISTED.value;
  const status = review?.status;
  return WORD_MASTERY_LEVEL_MAP[status] ? status : 'new';
}

export function getMasteryLevel(review, options) {
  const status = resolveMasteryStatus(review, options);
  if (status === WORD_MASTERY_UNLISTED.value) return WORD_MASTERY_UNLISTED;
  return WORD_MASTERY_LEVEL_MAP[status];
}

export function hasBeenStudied(review) {
  return Boolean(review?.lastReviewedAt) || Number(review?.reviewCount) > 0;
}

export function isReviewDue(review, now = new Date()) {
  if (!review || review.paused || !hasBeenStudied(review)) return false;
  if (review.dueAt) {
    const dueAt = toDate(review.dueAt);
    return dueAt ? dueAt.getTime() <= now.getTime() : false;
  }
  if (review.dueDate) return String(review.dueDate) <= localDateStr(now);
  return false;
}

export function formatDueHint(review, now = new Date()) {
  if (!review) return '';
  if (review.paused) return '已暂停';
  if (!hasBeenStudied(review)) return '';
  if (isReviewDue(review, now)) return '待复习';

  const dueAt = toDate(review.dueAt);
  const dueDay = dueAt ? startOfLocalDay(dueAt) : parseDateOnly(review.dueDate);
  if (!dueDay) return '';

  const days = Math.round((dueDay.getTime() - startOfLocalDay(now).getTime()) / 86400000);
  if (days <= 0) return '今天到期';
  if (days === 1) return '明天';
  if (days < 30) return `${days} 天后`;
  return dueDay.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

export function formatReviewedAt(value) {
  const date = toDate(value);
  if (!date) return '尚未复习';
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function successRate(review) {
  const total = Number(review?.reviewCount) || 0;
  const success = Number(review?.successCount) || 0;
  if (total <= 0) return null;
  return Math.round((Math.min(success, total) / total) * 100);
}

export function easeLabel(easeFactor) {
  const value = Number(easeFactor);
  if (!Number.isFinite(value)) return '正常';
  if (value < 2.2) return '偏难';
  if (value > 2.8) return '容易';
  return '正常';
}

export function streakProgress(review) {
  const status = resolveMasteryStatus(review);
  if (status === 'known') return null;
  const current = Math.max(0, Math.trunc(Number(review?.perfectStreakCount) || 0));
  return {
    current: Math.min(current, KNOWN_PERFECT_STREAK_THRESHOLD),
    target: KNOWN_PERFECT_STREAK_THRESHOLD,
  };
}

export function masteryTooltip(review, options) {
  const level = getMasteryLevel(review, options);
  const parts = [level.label];
  if (review?.paused) parts.push('已暂停');
  const due = formatDueHint(review);
  if (due) parts.push(due);
  return parts.join(' · ');
}
