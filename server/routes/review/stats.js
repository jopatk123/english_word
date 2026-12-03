import { Router } from 'express';
import { Op } from 'sequelize';
import { WordReview } from '../../models/index.js';
import { success, handleRouteError } from '../../utils/response.js';
import { REVIEW_STATUS, dateStrAt, todayStart } from '../../utils/srs.js';
import { buildDueScopes } from '../../utils/dueFiller.js';

const router = Router();

router.get('/stats', async (req, res) => {
  try {
    const tz = req.query.tz;
    const now = new Date();
    const todayStartDate = todayStart(tz || 'UTC', now);
    const dueScopes = buildDueScopes(req.userId, dateStrAt(now, tz), todayStartDate, now);

    const [totalCount, todayDueCount, knownCount, todayReviewed, overdueCount] = await Promise.all([
      WordReview.count({ where: { userId: req.userId } }),
      WordReview.count({
        where: dueScopes['today-due'],
      }),
      WordReview.count({ where: { userId: req.userId, status: REVIEW_STATUS.KNOWN } }),
      WordReview.count({
        where: {
          userId: req.userId,
          lastReviewedAt: { [Op.gte]: todayStartDate },
        },
      }),
      WordReview.count({
        where: dueScopes.overdue,
      }),
    ]);

    const learningCount = Math.max(totalCount - knownCount, 0);
    // 已掌握复习：取已掌握单词的 10%（最少 1 个，最多 30 个）
    const knownReviewCount =
      knownCount > 0 ? Math.min(Math.max(Math.ceil(knownCount * 0.1), 1), 30) : 0;

    success(res, {
      total: totalCount,
      due: todayDueCount + overdueCount,
      todayDue: todayDueCount,
      new: 0,
      learning: learningCount,
      known: knownCount,
      knownReviewCount,
      todayReviewed,
      overdue: overdueCount,
    });
  } catch (e) {
    handleRouteError(res, e);
  }
});

export default router;
