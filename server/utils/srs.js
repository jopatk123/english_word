// 已掌握可以拉长到一年；仍在学习中/复习中的单词单次成功不能把下次到期推到近一年后。
export const MAX_INTERVAL = 365;
export const MAX_NON_KNOWN_INTERVAL = 60;
export const MINUTES_PER_DAY = 24 * 60;

export const REVIEW_STATUS = Object.freeze({
  NEW: 'new',
  LEARNING: 'learning',
  REVIEW: 'review',
  KNOWN: 'known',
});

export const MASTERY_STREAK_TARGET = 3;

const SHORT_LEARNING_STEPS = Object.freeze({
  NEW_HARD: 10,
  NEW_GOOD: 30,
  NEW_EASY: 4 * 60,
  LEARNING_HARD: 12 * 60,
  LEARNING_GOOD: 1 * MINUTES_PER_DAY,
  LEARNING_EASY: 2 * MINUTES_PER_DAY,
});

export function getNextReview(quality, currentInterval, easeFactor, currentStatus) {
  const isNew =
    currentStatus === REVIEW_STATUS.NEW || (currentStatus === undefined && currentInterval < 1);
  const isLearning = currentStatus === REVIEW_STATUS.LEARNING;
  const buildReviewStageResult = (status) => {
    let newInterval;
    let newEase;

    if (quality === 2) {
      newInterval = Math.max(1, Math.ceil(currentInterval * 1.2));
      newEase = Math.max(1.3, easeFactor - 0.15);
    } else if (quality === 3) {
      newInterval = Math.ceil(currentInterval * easeFactor);
      newEase = easeFactor;
    } else {
      newInterval = Math.ceil(currentInterval * easeFactor * 1.3);
      newEase = easeFactor + 0.15;
    }

    const intervalCap = status === REVIEW_STATUS.KNOWN ? MAX_INTERVAL : MAX_NON_KNOWN_INTERVAL;
    newInterval = Math.max(1, Math.min(newInterval, intervalCap));
    return {
      interval: newInterval,
      delayMinutes: newInterval * MINUTES_PER_DAY,
      easeFactor: newEase,
      status,
    };
  };

  if (quality === 1) {
    return {
      interval: 0,
      delayMinutes: 0,
      easeFactor: Math.max(1.3, easeFactor - 0.2),
      status: REVIEW_STATUS.LEARNING,
    };
  }

  if (currentStatus === REVIEW_STATUS.KNOWN) {
    return buildReviewStageResult(quality >= 3 ? REVIEW_STATUS.KNOWN : REVIEW_STATUS.REVIEW);
  }

  if (isNew) {
    // 新词：首次见面先走短间隔台阶，避免答一次就消失到明天。
    if (quality === 2) {
      return {
        interval: 0,
        delayMinutes: SHORT_LEARNING_STEPS.NEW_HARD,
        easeFactor: Math.max(1.3, easeFactor - 0.15),
        status: REVIEW_STATUS.LEARNING,
      };
    }
    if (quality === 3) {
      return {
        interval: 0,
        delayMinutes: SHORT_LEARNING_STEPS.NEW_GOOD,
        easeFactor,
        status: REVIEW_STATUS.LEARNING,
      };
    }
    return {
      interval: 0,
      delayMinutes: SHORT_LEARNING_STEPS.NEW_EASY,
      easeFactor: easeFactor + 0.15,
      status: REVIEW_STATUS.LEARNING,
    };
  }

  if (isLearning) {
    // 学习中：完成第二个台阶后再毕业到正式复习阶段。
    if (quality === 2) {
      return {
        interval: 1,
        delayMinutes: SHORT_LEARNING_STEPS.LEARNING_HARD,
        easeFactor: Math.max(1.3, easeFactor - 0.15),
        status: REVIEW_STATUS.LEARNING,
      };
    }
    if (quality === 3) {
      return {
        interval: 1,
        delayMinutes: SHORT_LEARNING_STEPS.LEARNING_GOOD,
        easeFactor,
        status: REVIEW_STATUS.REVIEW,
      };
    }
    return {
      interval: 2,
      delayMinutes: SHORT_LEARNING_STEPS.LEARNING_EASY,
      easeFactor: easeFactor + 0.15,
      status: REVIEW_STATUS.REVIEW,
    };
  }

  // review / known 阶段 —— 正式间隔复习
  return buildReviewStageResult(REVIEW_STATUS.REVIEW);
}

export function todayStr(timezone) {
  return dateStrAt(new Date(), timezone);
}

export function dateStrAt(date, timezone) {
  if (timezone) {
    try {
      return new Date(date).toLocaleDateString('en-CA', { timeZone: timezone });
    } catch {
      /* invalid tz, fallback */
    }
  }
  return new Date(date).toISOString().slice(0, 10);
}

function getTimeZoneParts(date, timezone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value])
  );
  // 部分 ICU 在同时设置 hour12:false 时会忽略 hourCycle，把午夜格式化成 24。
  // 这里只使用 hourCycle:'h23'，并兜底把 24 归一成 00，避免 Date.UTC(..., 24) 错一天。
  if (parts.hour === '24') {
    parts.hour = '00';
  }
  return parts;
}

function getTimeZoneOffsetMs(date, timezone) {
  const parts = getTimeZoneParts(date, timezone);
  const zonedUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return zonedUtc - date.getTime();
}

export function startOfDay(dateStr, timezone) {
  if (!timezone) {
    return new Date(`${dateStr}T00:00:00`);
  }

  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const utcMidnight = Date.UTC(year, month - 1, day, 0, 0, 0);
    const offset = getTimeZoneOffsetMs(new Date(utcMidnight), timezone);
    return new Date(utcMidnight - offset);
  } catch {
    return new Date(`${dateStr}T00:00:00`);
  }
}

export function todayStart(timezone, now = new Date()) {
  return startOfDay(dateStrAt(now, timezone), timezone);
}

export function tomorrowStart(timezone, now = new Date()) {
  return startOfDay(addDays(dateStrAt(now, timezone), 1), timezone);
}

export function addDays(dateStr, days) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(date, minutes) {
  return new Date(new Date(date).getTime() + minutes * 60 * 1000);
}

export function buildDueSchedule(delayMinutes, timezone, now = new Date()) {
  const dueAt = addMinutes(now, delayMinutes);
  return {
    dueAt,
    dueDate: dateStrAt(dueAt, timezone),
  };
}

// 到期前的成功练习记录成绩，保留已有复习计划。困难或遗忘始终触发重新安排。
export function planWordReview(
  review,
  quality,
  { timezone, assisted = false, now = new Date() } = {}
) {
  const due = review.dueAt
    ? new Date(review.dueAt) <= now
    : review.dueDate <= dateStrAt(now, timezone);
  const success = quality >= 3;
  const previousStreak = review.masteryStreak || 0;
  let masteryStreak = success ? previousStreak : 0;
  if (due && success && !assisted && review.status === REVIEW_STATUS.REVIEW) {
    masteryStreak = Math.min(MASTERY_STREAK_TARGET, previousStreak + 1);
  }
  const counters = {
    masteryStreak,
    perfectStreakCount: quality === 4 ? (review.perfectStreakCount || 0) + 1 : 0,
    reviewCount: review.reviewCount + 1,
    successCount: (review.successCount || 0) + Number(success),
    lastReviewedAt: now,
  };
  if (!due && success && review.status !== REVIEW_STATUS.NEW) {
    return {
      ...counters,
      interval: review.interval,
      easeFactor: review.easeFactor,
      status: review.status,
      dueDate: review.dueDate,
      dueAt: review.dueAt,
    };
  }

  const stage = masteryStreak >= MASTERY_STREAK_TARGET ? REVIEW_STATUS.KNOWN : review.status;
  const { interval, easeFactor, status, delayMinutes } = getNextReview(
    quality,
    review.interval,
    review.easeFactor,
    stage
  );
  return {
    ...counters,
    status,
    interval,
    easeFactor,
    ...buildDueSchedule(delayMinutes, timezone, now),
  };
}
