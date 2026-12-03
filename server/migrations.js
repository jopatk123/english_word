/**
 * 数据库迁移脚本（按执行顺序排列，每次迁移都是幂等的）
 *
 * 命名约定：
 *   migrate_<序号>_<简短描述>(sequelize) — 每个函数只做一件事，互相独立。
 *   迁移检查：先 describeTable，列存在则跳过。
 */

import { QueryTypes } from 'sequelize';
import sequelize from './config/database.js';

const qi = sequelize.getQueryInterface();
const { DataTypes } = sequelize.constructor;

// M001：为 roots 表添加 user_id 列
async function m001_roots_add_user_id() {
  const info = await qi.describeTable('roots').catch(() => ({}));
  if (info.user_id) return;
  await qi.addColumn('roots', 'user_id', {
    type: DataTypes.INTEGER,
    allowNull: true,
  });
  console.log('[migration] M001: roots.user_id 已添加');
}

// M002：为 roots 表添加 is_default 列
async function m002_roots_add_is_default() {
  const info = await qi.describeTable('roots').catch(() => ({}));
  if (info.is_default) return;
  await qi.addColumn('roots', 'is_default', {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  });
  console.log('[migration] M002: roots.is_default 已添加');
}

// M003：为 word_reviews 表添加 paused 列
async function m003_word_reviews_add_paused() {
  const info = await qi.describeTable('word_reviews').catch(() => ({}));
  if (info.paused !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('word_reviews', 'paused', {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  });
  console.log('[migration] M003: word_reviews.paused 已添加');
}

// M004：将 words.root_id（一对多）迁移到 word_roots 多对多关联表
async function m004_words_migrate_root_id_to_word_roots() {
  const info = await qi.describeTable('words').catch(() => ({}));
  if (!info.root_id) return;
  const [rows] = await sequelize.query('SELECT id, root_id FROM words WHERE root_id IS NOT NULL');
  for (const row of rows) {
    await sequelize.query(
      'INSERT OR IGNORE INTO word_roots (word_id, root_id, create_time) VALUES (?, ?, ?)',
      { replacements: [row.id, row.root_id, new Date().toISOString()] }
    );
  }
  await sequelize.query('ALTER TABLE words DROP COLUMN root_id');
  console.log('[migration] M004: words.root_id → word_roots 迁移完成');
}

// M005：为 words 表添加 user_id 列，并从 word_roots→roots 回填
async function m005_words_add_user_id() {
  const info = await qi.describeTable('words').catch(() => ({}));
  if (info.user_id) return;
  await qi.addColumn('words', 'user_id', {
    type: DataTypes.INTEGER,
    allowNull: true,
  });
  // 回填：取该单词第一个关联词根的 user_id
  await sequelize.query(`
    UPDATE words
    SET user_id = (
      SELECT roots.user_id
      FROM word_roots
      JOIN roots ON roots.id = word_roots.root_id
      WHERE word_roots.word_id = words.id
      LIMIT 1
    )
    WHERE user_id IS NULL
  `);
  console.log('[migration] M005: words.user_id 已添加并回填');
}

// M006：补齐历史遗留的 words.user_id 空值（仅处理能唯一推断所属用户的数据）
async function m006_words_backfill_missing_user_id() {
  const info = await qi.describeTable('words').catch(() => ({}));
  if (!info.user_id) return;

  await sequelize.query(`
    UPDATE words
    SET user_id = (
      SELECT MIN(roots.user_id)
      FROM word_roots
      JOIN roots ON roots.id = word_roots.root_id
      WHERE word_roots.word_id = words.id
      GROUP BY word_roots.word_id
      HAVING COUNT(DISTINCT roots.user_id) = 1
    )
    WHERE user_id IS NULL
  `);

  const [ambiguousRows] = await sequelize.query(`
    SELECT word_roots.word_id AS wordId
    FROM word_roots
    JOIN roots ON roots.id = word_roots.root_id
    JOIN words ON words.id = word_roots.word_id
    WHERE words.user_id IS NULL
    GROUP BY word_roots.word_id
    HAVING COUNT(DISTINCT roots.user_id) > 1
  `);

  if (ambiguousRows.length) {
    console.warn(
      `[migration] M006: 发现 ${ambiguousRows.length} 个跨用户共享的历史单词记录，需人工核查并拆分`
    );
  }

  console.log('[migration] M006: 已回填可安全推断的 words.user_id');
}

// M007：为 users 表添加 is_disabled 列
async function m007_users_add_is_disabled() {
  const info = await qi.describeTable('users').catch(() => ({}));
  if (info.is_disabled !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('users', 'is_disabled', {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  });
  console.log('[migration] M007: users.is_disabled 已添加');
}

// M008：为 word_reviews 表添加 due_at 列，用于分钟/小时级复习调度
async function m008_word_reviews_add_due_at() {
  const info = await qi.describeTable('word_reviews').catch(() => ({}));
  if (info.due_at !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('word_reviews', 'due_at', {
    type: DataTypes.DATE,
    allowNull: true,
  });
  console.log('[migration] M008: word_reviews.due_at 已添加');
}

// M009：创建 study_sessions 表，记录每次学习时段
async function m009_create_study_sessions() {
  const tables = await qi.showAllTables().catch(() => []);
  if (tables.includes('study_sessions')) return;
  await qi.createTable('study_sessions', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    started_at: { type: DataTypes.DATE, allowNull: false },
    ended_at: { type: DataTypes.DATE, allowNull: true },
    duration_seconds: { type: DataTypes.INTEGER, allowNull: true },
    note: { type: DataTypes.STRING(100), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });
  console.log('[migration] M009: study_sessions 表已创建');
}

// M010：为每个用户最多一条 is_default=true 的词根添加唯一部分索引
// SQLite 部分索引确保 DB 层幂等，防止并发竞争产生重复默认词根。
async function m010_roots_unique_default_per_user() {
  try {
    await sequelize.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_roots_user_default
       ON roots (user_id) WHERE is_default = 1`
    );
    console.log('[migration] M010: roots 每用户唯一默认词根部分索引已创建');
  } catch (e) {
    // SQLite 3.x 在索引已存在时不会重复抛错（IF NOT EXISTS），
    // 此处兜底忽略 "already exists" 类型报错。
    if (!String(e.message).toLowerCase().includes('already exists')) throw e;
  }
}

// M011：为每个用户最多一条活跃 study_session 添加唯一部分索引（ended_at IS NULL）
// 防止并发 POST /study-sessions/start 创建多条活跃会话。
async function m011_study_sessions_unique_active() {
  try {
    await sequelize.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_study_sessions_active
       ON study_sessions (user_id) WHERE ended_at IS NULL`
    );
    console.log('[migration] M011: study_sessions 活跃会话唯一索引已创建');
  } catch (e) {
    if (!String(e.message).toLowerCase().includes('already exists')) throw e;
  }
}

// M012：为 word_reviews 表添加 success_count 列，用于区分尝试次数和成功次数
async function m012_word_reviews_add_success_count() {
  const info = await qi.describeTable('word_reviews').catch(() => ({}));
  if (info.success_count !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('word_reviews', 'success_count', {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  });
  console.log('[migration] M012: word_reviews.success_count 已添加');
}

// M013：为 word_reviews 表添加 perfect_streak_count 列，用于记录连续 quality=4 次数
async function m013_word_reviews_add_perfect_streak_count() {
  const info = await qi.describeTable('word_reviews').catch(() => ({}));
  if (info.perfect_streak_count !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('word_reviews', 'perfect_streak_count', {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  });
  console.log('[migration] M013: word_reviews.perfect_streak_count 已添加');
}

// M014：补齐历史单词的复习记录，并清理旧的暂停状态
async function m014_word_reviews_backfill_all_words() {
  const reviewInfo = await qi.describeTable('word_reviews').catch(() => ({}));
  const wordInfo = await qi.describeTable('words').catch(() => ({}));
  if (Object.keys(reviewInfo).length === 0 || Object.keys(wordInfo).length === 0) return;

  const [missingRows] = await sequelize.query(`
    SELECT COUNT(*) AS count
    FROM words
    LEFT JOIN word_reviews
      ON word_reviews.user_id = words.user_id
     AND word_reviews.word_id = words.id
    WHERE words.user_id IS NOT NULL
      AND word_reviews.id IS NULL
  `);
  const missingCount = Number(missingRows?.[0]?.count || 0);

  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  await sequelize.query(
    `UPDATE word_reviews
     SET paused = 0
     WHERE paused != 0`
  );

  if (missingCount === 0) {
    console.log('[migration] M014: word_reviews 已覆盖所有历史单词');
    return;
  }

  await sequelize.query(
    `INSERT OR IGNORE INTO word_reviews (
      user_id,
      word_id,
      status,
      interval,
      ease_factor,
      due_date,
      due_at,
      review_count,
      success_count,
      perfect_streak_count,
      paused,
      last_reviewed_at,
      create_time,
      update_time
    )
    SELECT
      words.user_id,
      words.id,
      'new',
      0,
      2.5,
      ?,
      ?,
      0,
      0,
      0,
      0,
      NULL,
      ?,
      ?
    FROM words
    WHERE words.user_id IS NOT NULL`,
    { replacements: [today, now, now, now] }
  );

  console.log(`[migration] M014: 已为 ${missingCount} 个历史单词补齐复习记录`);
}

// M015：为 users 表添加 token_version 列，用于密码变更后撤销旧 JWT
async function m015_users_add_token_version() {
  const info = await qi.describeTable('users').catch(() => ({}));
  if (info.token_version !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('users', 'token_version', {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  });
  console.log('[migration] M015: users.token_version 已添加');
}

// M016：为 roots / words 添加每用户唯一索引，避免并发写入重复数据
async function m016_unique_indexes_for_roots_and_words() {
  await sequelize.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_roots_user_name_unique
     ON roots (user_id, name COLLATE NOCASE)
     WHERE user_id IS NOT NULL`
  );
  await sequelize.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_words_user_name_unique
     ON words (user_id, name)
     WHERE user_id IS NOT NULL`
  );
  console.log('[migration] M016: roots/words 每用户唯一索引已创建');
}

// M017：创建 user_ai_settings 表，用于加密保存每用户的 AI Key 映射
async function m017_create_user_ai_settings() {
  const tables = await qi.showAllTables().catch(() => []);
  if (tables.includes('user_ai_settings')) return;
  await qi.createTable('user_ai_settings', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    encrypted_payload: { type: DataTypes.TEXT, allowNull: false },
    iv: { type: DataTypes.STRING, allowNull: false },
    auth_tag: { type: DataTypes.STRING, allowNull: false },
    create_time: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    update_time: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });
  console.log('[migration] M017: user_ai_settings 表已创建');
}

// M018：创建 api_tokens 表，用于用户级不透明 API Token
async function m018_create_api_tokens() {
  const tables = await qi.showAllTables().catch(() => []);
  if (tables.includes('api_tokens')) return;
  await qi.createTable('api_tokens', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    name: { type: DataTypes.STRING(100), allowNull: true },
    token_hash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    token_prefix: { type: DataTypes.STRING(16), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    last_used_at: { type: DataTypes.DATE, allowNull: true },
    create_time: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    update_time: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });
  await sequelize.query(
    'CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id ON api_tokens (user_id)'
  );
  await sequelize.query(
    'CREATE INDEX IF NOT EXISTS idx_api_tokens_expires_at ON api_tokens (expires_at)'
  );
  await sequelize.query(
    'CREATE INDEX IF NOT EXISTS idx_api_tokens_token_prefix ON api_tokens (token_prefix)'
  );
  console.log('[migration] M018: api_tokens 表已创建');
}

// M019：study_sessions 增加 end_reason，用于区分手动/自动结束原因
async function m019_study_sessions_add_end_reason() {
  const info = await qi.describeTable('study_sessions').catch(() => ({}));
  if (info.end_reason !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('study_sessions', 'end_reason', {
    type: DataTypes.STRING(32),
    allowNull: true,
  });
  console.log('[migration] M019: study_sessions.end_reason 已添加');
}

// M020：为 words 表添加 image_ext，标记该单词是否已有记忆图片
async function m020_words_add_image_ext() {
  const info = await qi.describeTable('words').catch(() => ({}));
  if (info.image_ext !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('words', 'image_ext', {
    type: DataTypes.STRING(8),
    allowNull: true,
  });
  console.log('[migration] M020: words.image_ext 已添加');
}

// M021：点词查询缓存，避免同一个生词反复请求 AI
async function m021_create_word_lookups() {
  const tables = await qi.showAllTables().catch(() => []);
  if (!tables.includes('word_lookups')) {
    await qi.createTable('word_lookups', {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      word: { type: DataTypes.STRING(60), allowNull: false },
      phonetic: { type: DataTypes.STRING, allowNull: true },
      meaning: { type: DataTypes.STRING(80), allowNull: false },
      part_of_speech: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]' },
      create_time: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      update_time: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    });
    console.log('[migration] M021: word_lookups 表已创建');
  }
  await sequelize.query(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_word_lookups_user_word_unique ON word_lookups (user_id, word)'
  );
}

async function selectRows(sql) {
  const result = await sequelize.query(sql, { type: QueryTypes.SELECT });
  return Array.isArray(result) ? result : [];
}

async function foreignKeyDeleteAction(table, column) {
  const rows = await selectRows(`PRAGMA foreign_key_list(${table})`);
  const match = rows.find((row) => row.from === column);
  return match ? String(match.on_delete).toUpperCase() : '';
}

async function columnIsNotNull(table, column) {
  const rows = await selectRows(`PRAGMA table_info(${table})`);
  const match = rows.find((row) => row.name === column);
  return Boolean(match && Number(match.notnull) === 1);
}

async function withForeignKeysDisabled(work) {
  await sequelize.query('PRAGMA foreign_keys = OFF');
  try {
    await sequelize.transaction(work);
  } finally {
    await sequelize.query('PRAGMA foreign_keys = ON');
  }
}

// M022：收紧关联删除行为，并去掉已无模型的空表与重复索引
async function m022_repair_foreign_keys_and_legacy_tables() {
  const tables = await qi.showAllTables().catch(() => []);
  if (!Array.isArray(tables) || tables.length === 0) return;

  if (tables.includes('word_roots')) {
    const wordDelete = await foreignKeyDeleteAction('word_roots', 'word_id');
    const rootDelete = await foreignKeyDeleteAction('word_roots', 'root_id');
    const wordNotNull = await columnIsNotNull('word_roots', 'word_id');
    const rootNotNull = await columnIsNotNull('word_roots', 'root_id');
    if (wordDelete !== 'CASCADE' || rootDelete !== 'CASCADE' || !wordNotNull || !rootNotNull) {
      await withForeignKeysDisabled(async (transaction) => {
        await sequelize.query(
          `CREATE TABLE word_roots_m022 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE ON UPDATE CASCADE,
            root_id INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE ON UPDATE CASCADE,
            create_time DATETIME NOT NULL
          )`,
          { transaction }
        );
        await sequelize.query(
          `INSERT INTO word_roots_m022 (id, word_id, root_id, create_time)
           SELECT id, word_id, root_id, create_time
           FROM word_roots
           WHERE word_id IS NOT NULL AND root_id IS NOT NULL`,
          { transaction }
        );
        await sequelize.query('DROP TABLE word_roots', { transaction });
        await sequelize.query('ALTER TABLE word_roots_m022 RENAME TO word_roots', { transaction });
        await sequelize.query(
          'CREATE UNIQUE INDEX IF NOT EXISTS word_roots_word_id_root_id ON word_roots (word_id, root_id)',
          { transaction }
        );
      });
      console.log('[migration] M022: word_roots 外键已改为 ON DELETE CASCADE');
    }
  }

  if (tables.includes('study_sessions')) {
    const userDelete = await foreignKeyDeleteAction('study_sessions', 'user_id');
    if (userDelete !== 'CASCADE') {
      await withForeignKeysDisabled(async (transaction) => {
        await sequelize.query(
          `CREATE TABLE study_sessions_m022 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
            started_at DATETIME NOT NULL,
            ended_at DATETIME,
            duration_seconds INTEGER,
            note VARCHAR(100),
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            end_reason VARCHAR(32)
          )`,
          { transaction }
        );
        await sequelize.query(
          `INSERT INTO study_sessions_m022 (
            id, user_id, started_at, ended_at, duration_seconds, note, created_at, updated_at, end_reason
          )
          SELECT id, user_id, started_at, ended_at, duration_seconds, note, created_at, updated_at, end_reason
          FROM study_sessions`,
          { transaction }
        );
        await sequelize.query('DROP TABLE study_sessions', { transaction });
        await sequelize.query('ALTER TABLE study_sessions_m022 RENAME TO study_sessions', {
          transaction,
        });
        await sequelize.query(
          `CREATE UNIQUE INDEX IF NOT EXISTS idx_study_sessions_active
           ON study_sessions (user_id) WHERE ended_at IS NULL`,
          { transaction }
        );
      });
      console.log('[migration] M022: study_sessions.user_id 外键已补上');
    }
  }

  if (tables.includes('user_ai_settings')) {
    const userDelete = await foreignKeyDeleteAction('user_ai_settings', 'user_id');
    if (userDelete !== 'CASCADE') {
      await withForeignKeysDisabled(async (transaction) => {
        await sequelize.query(
          `CREATE TABLE user_ai_settings_m022 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
            encrypted_payload TEXT NOT NULL,
            iv VARCHAR(255) NOT NULL,
            auth_tag VARCHAR(255) NOT NULL,
            create_time DATETIME NOT NULL,
            update_time DATETIME NOT NULL
          )`,
          { transaction }
        );
        await sequelize.query(
          `INSERT INTO user_ai_settings_m022 (
            id, user_id, encrypted_payload, iv, auth_tag, create_time, update_time
          )
          SELECT id, user_id, encrypted_payload, iv, auth_tag, create_time, update_time
          FROM user_ai_settings`,
          { transaction }
        );
        await sequelize.query('DROP TABLE user_ai_settings', { transaction });
        await sequelize.query('ALTER TABLE user_ai_settings_m022 RENAME TO user_ai_settings', {
          transaction,
        });
      });
      console.log('[migration] M022: user_ai_settings.user_id 外键已补上');
    }
  }

  if (tables.includes('image_assets')) {
    const [countRows] = await sequelize.query('SELECT COUNT(*) AS count FROM image_assets');
    const count = Number(countRows?.[0]?.count || 0);
    if (count === 0) {
      await sequelize.query('DROP TABLE image_assets');
      console.log('[migration] M022: 已删除空的遗留表 image_assets');
    } else {
      console.warn(`[migration] M022: image_assets 仍有 ${count} 行，未删除`);
    }
  }

  await sequelize.query('DROP INDEX IF EXISTS api_tokens_user_id');
  await sequelize.query('DROP INDEX IF EXISTS api_tokens_expires_at');
  await sequelize.query('DROP INDEX IF EXISTS api_tokens_token_prefix');
  await sequelize.query('DROP INDEX IF EXISTS api_tokens_token_hash');
}

// M023：短文增加归档标记，已归档的不再进入待重读
async function m023_passages_add_archived() {
  const info = await qi.describeTable('passages').catch(() => ({}));
  if (info.archived !== undefined || Object.keys(info).length === 0) return;
  await qi.addColumn('passages', 'archived', {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  });
  console.log('[migration] M023: passages.archived 已添加');
}

// M024：图库张数。旧图继续使用原文件路径，用户无需重新上传。
async function m024_words_add_image_count() {
  const info = await qi.describeTable('words').catch(() => ({}));
  if (info.image_count || Object.keys(info).length === 0) return;

  await sequelize.transaction(async (transaction) => {
    await qi.addColumn(
      'words',
      'image_count',
      { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      { transaction }
    );
    await sequelize.query('UPDATE words SET image_count = 1 WHERE image_ext IS NOT NULL', {
      transaction,
    });
  });
  console.log('[migration] M024: words.image_count 已添加并回填');
}

// 旧版连续 4 分无法区分提前练习与到期回忆，从下一次到期开始累计。
async function m025_word_reviews_add_mastery_streak() {
  const tables = await qi.showAllTables();
  if (!tables.includes('word_reviews')) return;
  const info = await qi.describeTable('word_reviews');
  if (!info.mastery_streak) {
    await qi.addColumn('word_reviews', 'mastery_streak', {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  }
}

/**
 * 按顺序执行所有迁移。每个迁移函数都是幂等的，可以安全重复运行。
 */
export async function runMigrations() {
  await m001_roots_add_user_id();
  await m002_roots_add_is_default();
  await m003_word_reviews_add_paused();
  await m004_words_migrate_root_id_to_word_roots();
  await m005_words_add_user_id();
  await m006_words_backfill_missing_user_id();
  await m007_users_add_is_disabled();
  await m008_word_reviews_add_due_at();
  await m009_create_study_sessions();
  await m010_roots_unique_default_per_user();
  await m011_study_sessions_unique_active();
  await m012_word_reviews_add_success_count();
  await m013_word_reviews_add_perfect_streak_count();
  await m014_word_reviews_backfill_all_words();
  await m015_users_add_token_version();
  await m016_unique_indexes_for_roots_and_words();
  await m017_create_user_ai_settings();
  await m018_create_api_tokens();
  await m019_study_sessions_add_end_reason();
  await m020_words_add_image_ext();
  await m021_create_word_lookups();
  await m022_repair_foreign_keys_and_legacy_tables();
  await m023_passages_add_archived();
  await m024_words_add_image_count();
  await m025_word_reviews_add_mastery_streak();
}
