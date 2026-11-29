import sequelize, { configureSqlite } from '../config/database.js';
import { runMigrations } from '../migrations.js';
import User from './User.js';
import Root from './Root.js';
import Word from './Word.js';
import WordImage from './WordImage.js';
import WordImageUpload from './WordImageUpload.js';
import WordRoot from './WordRoot.js';
import Example from './Example.js';
import WordReview from './WordReview.js';
import ReviewHistory from './ReviewHistory.js';
import StudySession from './StudySession.js';
import UserAiSetting from './UserAiSetting.js';
import ApiToken from './ApiToken.js';
import WordLookup from './WordLookup.js';
import Passage from './Passage.js';
import PassageSentence from './PassageSentence.js';
import PassageReview from './PassageReview.js';

// 用户 -> 词根 (一对多)
User.hasMany(Root, { foreignKey: 'user_id', as: 'roots', onDelete: 'CASCADE' });
Root.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// 用户 -> 单词 (一对多)
User.hasMany(Word, { foreignKey: 'user_id', as: 'words', onDelete: 'CASCADE' });
Word.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Word.hasMany(WordImage, { foreignKey: 'wordId', as: 'images', onDelete: 'CASCADE' });
Word.hasMany(WordImageUpload, { foreignKey: 'wordId', onDelete: 'CASCADE' });

// 词根 <-> 单词 (多对多，通过 word_roots 关联表)
Word.belongsToMany(Root, {
  through: WordRoot,
  foreignKey: 'wordId',
  otherKey: 'rootId',
  as: 'roots',
});
Root.belongsToMany(Word, {
  through: WordRoot,
  foreignKey: 'rootId',
  otherKey: 'wordId',
  as: 'words',
});

// WordRoot 直接关联（用于独立查询关联表）
WordRoot.belongsTo(Root, {
  foreignKey: 'root_id',
  as: 'root',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});
WordRoot.belongsTo(Word, {
  foreignKey: 'word_id',
  as: 'word',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});

// 单词 -> 例句 (一对多)
Word.hasMany(Example, { foreignKey: 'word_id', as: 'examples', onDelete: 'CASCADE' });
Example.belongsTo(Word, { foreignKey: 'word_id', as: 'word' });

// 用户 -> 学习记录 (一对多)
User.hasMany(WordReview, { foreignKey: 'user_id', as: 'reviews', onDelete: 'CASCADE' });
WordReview.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// 单词 -> 学习记录 (一对多)
Word.hasMany(WordReview, { foreignKey: 'word_id', as: 'reviews', onDelete: 'CASCADE' });
WordReview.belongsTo(Word, { foreignKey: 'word_id', as: 'word' });

// 用户 -> 学习历史 (一对多)
User.hasMany(ReviewHistory, { foreignKey: 'user_id', as: 'reviewHistories', onDelete: 'CASCADE' });
ReviewHistory.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// 单词 -> 学习历史 (一对多)
Word.hasMany(ReviewHistory, { foreignKey: 'word_id', as: 'reviewHistories', onDelete: 'CASCADE' });
ReviewHistory.belongsTo(Word, { foreignKey: 'word_id', as: 'word' });

// 用户 -> 学习计时记录 (一对多)
User.hasMany(StudySession, { foreignKey: 'user_id', as: 'studySessions', onDelete: 'CASCADE' });
StudySession.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});

// 用户 -> AI 设置（单条加密配置）
User.hasOne(UserAiSetting, {
  foreignKey: 'user_id',
  as: 'aiSetting',
  onDelete: 'CASCADE',
});
UserAiSetting.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });

User.hasMany(ApiToken, { foreignKey: 'user_id', as: 'apiTokens', onDelete: 'CASCADE' });
ApiToken.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });

User.hasMany(WordLookup, { foreignKey: 'user_id', as: 'wordLookups', onDelete: 'CASCADE' });
WordLookup.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });

// 用户 -> 短文 -> 分句 / 重读进度
User.hasMany(Passage, { foreignKey: 'user_id', as: 'passages', onDelete: 'CASCADE' });
Passage.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });
Passage.hasMany(PassageSentence, {
  foreignKey: 'passage_id',
  as: 'sentences',
  onDelete: 'CASCADE',
});
PassageSentence.belongsTo(Passage, {
  foreignKey: 'passage_id',
  as: 'passage',
  onDelete: 'CASCADE',
});
Passage.hasOne(PassageReview, { foreignKey: 'passage_id', as: 'review', onDelete: 'CASCADE' });
PassageReview.belongsTo(Passage, {
  foreignKey: 'passage_id',
  as: 'passage',
  onDelete: 'CASCADE',
});
User.hasMany(PassageReview, { foreignKey: 'user_id', as: 'passageReviews', onDelete: 'CASCADE' });
PassageReview.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });

const initDB = async () => {
  await configureSqlite();
  const qi = sequelize.getQueryInterface();
  const existingTables = await qi.showAllTables().catch(() => []);
  const hasAppTables = Array.isArray(existingTables)
    ? existingTables.some((name) => ['users', 'words', 'roots', 'word_reviews'].includes(name))
    : false;

  if (hasAppTables) {
    await runMigrations();
    await sequelize.sync();
  } else {
    await sequelize.sync();
    await runMigrations();
  }

  console.log('数据库同步完成');
};

export {
  sequelize,
  User,
  Root,
  Word,
  WordImage,
  WordImageUpload,
  WordRoot,
  Example,
  WordReview,
  ReviewHistory,
  StudySession,
  UserAiSetting,
  ApiToken,
  WordLookup,
  Passage,
  PassageSentence,
  PassageReview,
  initDB,
};
