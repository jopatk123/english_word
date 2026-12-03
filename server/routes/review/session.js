import { Router } from 'express';
import { Op, literal } from 'sequelize';
import { sequelize, Word, WordReview, ReviewHistory } from '../../models/index.js';
import { success, error, handleRouteError } from '../../utils/response.js';
import { planWordReview } from '../../utils/srs.js';
import { ensureWordReview } from '../../utils/wordReview.js';

const router = Router();

// 提交复习结果
router.post('/:wordId/result', async (req, res) => {
  try {
    const { wordId } = req.params;
    const { quality, assisted = false } = req.body;
    if (typeof assisted !== 'boolean') return error(res, 'assisted 必须是布尔值', 400);

    if (![1, 2, 3, 4].includes(quality)) {
      return error(res, 'quality 必须是 1-4 之间的整数', 400);
    }

    const updatedReview = await sequelize.transaction(async (transaction) => {
      const normalizedWordId = parseInt(wordId, 10);

      const word = await Word.findOne({
        where: { id: normalizedWordId, userId: req.userId },
        attributes: ['id'],
        transaction,
      });
      if (!word) {
        const notFoundError = new Error('单词不存在');
        notFoundError.code = 404;
        throw notFoundError;
      }

      let review = await WordReview.findOne({
        where: { userId: req.userId, wordId: normalizedWordId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!review) {
        await ensureWordReview(req.userId, normalizedWordId, {
          timezone: req.body.tz,
          transaction,
        });
        review = await WordReview.findOne({
          where: { userId: req.userId, wordId: normalizedWordId },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
      }

      const next = planWordReview(review, quality, { timezone: req.body.tz, assisted });
      await ReviewHistory.create(
        {
          userId: req.userId,
          wordId: normalizedWordId,
          quality,
          intervalBefore: review.interval,
          intervalAfter: next.interval,
          easeFactorBefore: review.easeFactor,
          easeFactorAfter: next.easeFactor,
          reviewedAt: next.lastReviewedAt,
        },
        { transaction }
      );

      return review.update(next, { transaction });
    });

    success(res, updatedReview);
  } catch (e) {
    handleRouteError(res, e);
  }
});

// 获取选择题干扰项
router.get('/quiz-choices/:wordId', async (req, res) => {
  try {
    const { wordId } = req.params;
    // 干扰项数量钳制在 [1, 5]：负值会让 SQLite 忽略 LIMIT 返回全表
    const count = Math.min(Math.max(parseInt(req.query.count, 10) || 3, 1), 5);

    const word = await Word.findOne({
      where: { id: wordId, userId: req.userId },
      attributes: ['id', 'name', 'meaning'],
    });
    if (!word) return error(res, '单词不存在', 404);

    const distractors = await Word.findAll({
      where: { userId: req.userId, id: { [Op.ne]: wordId } },
      attributes: ['id', 'name', 'meaning'],
      order: literal('RANDOM()'),
      limit: count,
    });

    success(res, {
      correct: { id: word.id, name: word.name, meaning: word.meaning },
      distractors: distractors.map((d) => ({ id: d.id, name: d.name, meaning: d.meaning })),
    });
  } catch (e) {
    handleRouteError(res, e);
  }
});

export default router;
