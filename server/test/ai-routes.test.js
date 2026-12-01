/**
 * 测试：server/routes/ai.js 路由
 *   - POST /ai/test
 *   - POST /ai/suggest-roots
 *   - POST /ai/suggest-words
 *   - POST /ai/suggest-examples
 *   - POST /ai/analyze-word
 *   - POST /ai/analyze-sentence
 *
 * 使用 vi.mock 将 requestAiJson 替换为模拟函数，
 * 真实的 validateAiConfig / sanitize 函数保持不变。
 */
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { initDB, User, Root, Word, WordRoot } from '../models/index.js';
import aiRouter from '../routes/ai.js';

// ── mock requestAiJson（保留其他真实实现）────────────────────
vi.mock('../utils/ai.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    requestAiJson: vi.fn(),
  };
});

// ── mock ai-models service（fetchProviderModels）──────────────
vi.mock('../services/ai-models.js', () => ({
  fetchProviderModels: vi.fn(),
}));

// 需要在 mock 之后 import，才能拿到 mock 版本
const { requestAiJson } = await import('../utils/ai.js');
const { fetchProviderModels } = await import('../services/ai-models.js');
const { AiTimeoutError, AiUpstreamError } = await import('../utils/ai.js');

// ── 有效的 AI 配置 ─────────────────────────────────────────────
const validConfig = {
  apiKey: 'sk-test12345678',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o',
  providerId: 'openai',
  providerType: 'openai-compatible',
  temperature: 0.2,
};

// ── Test App fixture ──────────────────────────────────────────
const buildApp = (userId) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = userId;
    next();
  });
  app.use('/ai', aiRouter);
  return app;
};

let app;
let userId;
let rootId;
let wordId;

const suf = () => Date.now() + Math.random().toString(36).slice(2, 5);

beforeAll(async () => {
  await initDB();
  const user = await User.create({ username: `aitest_${suf()}`, password: 'x' });
  userId = user.id;
  app = buildApp(userId);

  const root = await Root.create({ name: `airoot_${suf()}`, meaning: '测试词根', userId });
  rootId = root.id;

  const word = await Word.create({ name: `inspect_${suf()}`, meaning: '检查', userId });
  await WordRoot.create({ wordId: word.id, rootId: root.id });
  wordId = word.id;
});

afterEach(() => {
  vi.clearAllMocks();
});

// ================================================================
// POST /ai/test
// ================================================================

describe('POST /ai/test', () => {
  it('配置合法且 AI 返回 ok 时成功', async () => {
    requestAiJson.mockResolvedValue({ message: 'ok', items: [] });

    const res = await request(app).post('/ai/test').send({ config: validConfig });
    expect(res.status).toBe(200);
    expect(res.body.data.ok).toBe(true);
  });

  it('AI 返回 items 数组时 ok=true', async () => {
    requestAiJson.mockResolvedValue({ message: 'anything', items: ['x'] });

    const res = await request(app).post('/ai/test').send({ config: validConfig });
    expect(res.status).toBe(200);
    expect(res.body.data.ok).toBe(true);
  });

  it('配置不完整时返回 400', async () => {
    const res = await request(app)
      .post('/ai/test')
      .send({ config: { apiKey: '' } });
    expect(res.status).toBe(400);
  });

  it('requestAiJson 抛出错误时返回 502', async () => {
    requestAiJson.mockRejectedValue(new Error('AI 调用失败'));
    const res = await request(app).post('/ai/test').send({ config: validConfig });
    expect(res.status).toBe(502);
  });

  it('上游/内部错误信息不泄漏到响应，但保留 requestId', async () => {
    requestAiJson.mockRejectedValue(
      new AiUpstreamError('{"error":{"message":"Invalid API key sk-secret"}}', 502)
    );
    const res = await request(app).post('/ai/test').send({ config: validConfig });
    expect(res.status).toBe(502);
    expect(res.body.msg).toContain('requestId=');
    expect(res.body.msg).toContain('AI 服务暂时不可用');
    expect(res.body.msg).not.toContain('Invalid API key');
    expect(res.body.msg).not.toContain('sk-secret');
  });
});

// ================================================================
// POST /ai/fetch-models
// ================================================================

describe('POST /ai/fetch-models', () => {
  it('成功获取模型列表', async () => {
    fetchProviderModels.mockResolvedValue({
      models: ['deepseek-chat', 'deepseek-coder', 'deepseek-reasoner'],
      rawCount: 3,
    });

    const res = await request(app).post('/ai/fetch-models').send({ config: validConfig });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.models)).toBe(true);
    expect(res.body.data.models).toHaveLength(3);
    expect(res.body.data.models).toContain('deepseek-chat');
    expect(res.body.msg).toContain('3');
  });

  it('配置不完整时返回 400（缺少 apiKey 且无服务端 Key）', async () => {
    const res = await request(app)
      .post('/ai/fetch-models')
      .send({ config: { providerId: 'openai', baseUrl: 'https://api.openai.com/v1' } });
    expect(res.status).toBe(400);
    expect(fetchProviderModels).not.toHaveBeenCalled();
  });

  it('fetchProviderModels 抛出 AiUpstreamError(400) 时返回 400', async () => {
    fetchProviderModels.mockRejectedValue(new AiUpstreamError('API Key 无效', 400));

    const res = await request(app).post('/ai/fetch-models').send({ config: validConfig });
    expect(res.status).toBe(400);
    expect(res.body.msg).toBe('API Key 无效');
  });

  it('fetchProviderModels 抛出 AiTimeoutError 时返回 504', async () => {
    fetchProviderModels.mockRejectedValue(new AiTimeoutError());

    const res = await request(app).post('/ai/fetch-models').send({ config: validConfig });
    expect(res.status).toBe(504);
    expect(res.body.msg).toContain('requestId=');
    expect(res.body.msg).not.toContain('AI 服务调用超时');
  });

  it('fetchProviderModels 抛出未知错误时返回 502', async () => {
    fetchProviderModels.mockRejectedValue(new Error('网络错误'));

    const res = await request(app).post('/ai/fetch-models').send({ config: validConfig });
    expect(res.status).toBe(502);
    expect(res.body.msg).not.toContain('网络错误');
  });
});

// ================================================================
// POST /ai/suggest-roots
// ================================================================

describe('POST /ai/suggest-roots', () => {
  it('成功推荐并过滤词根', async () => {
    requestAiJson.mockResolvedValue({
      hasMore: true,
      items: [
        { name: 'aud', meaning: '听' },
        { name: 'duc', meaning: '引导' },
      ],
    });

    const res = await request(app).post('/ai/suggest-roots').send({ config: validConfig });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data).toHaveProperty('hasMore');
    expect(res.body.data).toHaveProperty('message');
  });

  it('AI 返回已有词根时被过滤（空结果）', async () => {
    // 返回已存在于 DB 的词根名
    const rootData = await Root.findByPk(rootId);
    requestAiJson.mockResolvedValue({
      hasMore: false,
      items: [{ name: rootData.name, meaning: '测试' }],
    });

    const res = await request(app).post('/ai/suggest-roots').send({ config: validConfig });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
    expect(res.body.data.message).toContain('没有明显');
  });

  it('配置不完整时返回 400', async () => {
    const res = await request(app).post('/ai/suggest-roots').send({ config: {} });
    expect(res.status).toBe(400);
  });

  it('requestAiJson 抛出错误时返回 502', async () => {
    requestAiJson.mockRejectedValue(new Error('AI 失败'));
    const res = await request(app).post('/ai/suggest-roots').send({ config: validConfig });
    expect(res.status).toBe(502);
  });
});

// ================================================================
// POST /ai/suggest-words
// ================================================================

describe('POST /ai/suggest-words', () => {
  it('成功推荐单词', async () => {
    requestAiJson.mockResolvedValue({
      hasMore: true,
      items: [
        {
          name: 'transport',
          meaning: '运输',
          phonetic: '/trænsˈpɔːrt/',
          partOfSpeech: [{ type: 'v.', meaning: '运输' }],
        },
      ],
    });

    const res = await request(app).post('/ai/suggest-words').send({ config: validConfig, rootId });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.root).toHaveProperty('id', rootId);
  });

  it('缺少 rootId 返回 400', async () => {
    const res = await request(app).post('/ai/suggest-words').send({ config: validConfig });
    expect(res.status).toBe(400);
  });

  it('词根不存在时返回 404', async () => {
    requestAiJson.mockResolvedValue({ hasMore: false, items: [] });
    const res = await request(app)
      .post('/ai/suggest-words')
      .send({ config: validConfig, rootId: 9999999 });
    expect(res.status).toBe(404);
  });

  it('他人词根返回 404', async () => {
    const otherUser = await User.create({ username: `other_${suf()}`, password: 'y' });
    const otherRoot = await Root.create({
      name: `otherroot_${suf()}`,
      meaning: '他人',
      userId: otherUser.id,
    });
    const res = await request(app)
      .post('/ai/suggest-words')
      .send({ config: validConfig, rootId: otherRoot.id });
    expect(res.status).toBe(404);
  });

  it('配置不完整时返回 400', async () => {
    const res = await request(app).post('/ai/suggest-words').send({ config: {}, rootId });
    expect(res.status).toBe(400);
  });

  it('带 excludedWords 时正常工作', async () => {
    requestAiJson.mockResolvedValue({ hasMore: false, items: [] });
    const res = await request(app)
      .post('/ai/suggest-words')
      .send({ config: validConfig, rootId, excludedWords: ['inspect'] });
    expect(res.status).toBe(200);
  });
});

// ================================================================
// POST /ai/suggest-examples
// ================================================================

describe('POST /ai/suggest-examples', () => {
  it('成功推荐例句', async () => {
    requestAiJson.mockResolvedValue({
      hasMore: true,
      items: [{ sentence: 'She inspects the room carefully.', translation: '她仔细检查了房间。' }],
    });

    const res = await request(app)
      .post('/ai/suggest-examples')
      .send({ config: validConfig, wordId });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.word).toHaveProperty('id', wordId);
  });

  it('缺少 wordId 返回 400', async () => {
    const res = await request(app).post('/ai/suggest-examples').send({ config: validConfig });
    expect(res.status).toBe(400);
  });

  it('单词不存在时返回 404', async () => {
    const res = await request(app)
      .post('/ai/suggest-examples')
      .send({ config: validConfig, wordId: 9999999 });
    expect(res.status).toBe(404);
  });

  it('配置不完整时返回 400', async () => {
    const res = await request(app).post('/ai/suggest-examples').send({ config: {}, wordId });
    expect(res.status).toBe(400);
  });

  it('带 excludedSentences 时正常工作', async () => {
    requestAiJson.mockResolvedValue({ hasMore: false, items: [] });
    const res = await request(app)
      .post('/ai/suggest-examples')
      .send({ config: validConfig, wordId, excludedSentences: ['Old sentence.'] });
    expect(res.status).toBe(200);
  });

  it('重新生成时锁定词性，并丢弃词性不符的候选', async () => {
    requestAiJson.mockResolvedValue({
      hasMore: true,
      items: [
        {
          sentence: 'Please book a room tonight.',
          translation: '请今晚订一个房间。',
          partOfSpeech: 'v.',
        },
        {
          sentence: 'This book is very useful.',
          translation: '这本书很有用。',
          partOfSpeech: 'n.',
        },
      ],
    });

    const res = await request(app).post('/ai/suggest-examples').send({
      config: validConfig,
      wordId,
      sourceSentence: 'I read a book.',
      partOfSpeech: '名词',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([
      {
        sentence: 'This book is very useful.',
        translation: '这本书很有用。',
        partOfSpeech: 'n.',
      },
    ]);
    const prompt = requestAiJson.mock.calls.at(-1)[1];
    expect(prompt.userPrompt).toContain('名词（n.）');
    expect(prompt.userPrompt).toContain('I read a book.');
  });
});

// ================================================================
// POST /ai/analyze-word
// ================================================================

describe('POST /ai/analyze-word', () => {
  it('单词不在库中时调用 AI 分析', async () => {
    requestAiJson.mockResolvedValue({
      word: 'brilliant',
      meaning: '才华横溢的',
      phonetic: '/ˈbrɪliənt/',
      partOfSpeech: [{ type: 'adj.', meaning: '才华横溢的' }],
      roots: [],
      examples: [{ sentence: 'She is brilliant.', translation: '她很聪明。' }],
    });

    const res = await request(app)
      .post('/ai/analyze-word')
      .send({ config: validConfig, word: 'brilliant' });
    expect(res.status).toBe(200);
    expect(res.body.data.analysis.word).toBe('brilliant');
    expect(res.body.data.existingWord).toBeNull();
  });

  it('已收录单词直接返回熟练度，不调用 AI', async () => {
    const word = await Word.create({
      name: `recall${suf().replace(/[^a-z]/g, 'x')}`,
      meaning: '已收录',
      userId,
    });
    const res = await request(app).post('/ai/analyze-word').send({ word: word.name });
    expect(res.status).toBe(200);
    expect(res.body.data.existingWord).toMatchObject({
      id: word.id,
      name: word.name,
      status: 'new',
    });
    expect(res.body.data.existingWord.review.status).toBe('new');
    expect(requestAiJson).not.toHaveBeenCalled();
  });

  it('单词非法时返回 400', async () => {
    const res = await request(app)
      .post('/ai/analyze-word')
      .send({ config: validConfig, word: '123abc!' });
    expect(res.status).toBe(400);
  });

  it('单词为空时返回 400', async () => {
    const res = await request(app).post('/ai/analyze-word').send({ config: validConfig });
    expect(res.status).toBe(400);
  });

  it('配置不完整时返回 400', async () => {
    const res = await request(app).post('/ai/analyze-word').send({ config: {}, word: 'transport' });
    expect(res.status).toBe(400);
  });

  it('AI 返回无效数据时返回 400', async () => {
    requestAiJson.mockResolvedValue(null);
    const res = await request(app)
      .post('/ai/analyze-word')
      .send({ config: validConfig, word: 'unique' });
    expect(res.status).toBe(400);
  });

  it('singleExample=true 时例句数量不超过 1', async () => {
    requestAiJson.mockResolvedValue({
      word: 'transport',
      meaning: '运输',
      phonetic: '',
      partOfSpeech: [{ type: 'v.', meaning: '运输' }],
      roots: [],
      examples: [
        { sentence: 'We transport goods by ship.', translation: '我们用船运输货物。' },
        { sentence: 'They use trucks to transport.', translation: '他们用卡车运输。' },
      ],
    });

    const res = await request(app)
      .post('/ai/analyze-word')
      .send({ config: validConfig, word: 'transport', singleExample: true });
    expect(res.status).toBe(200);
    expect(res.body.data.analysis.examples.length).toBeLessThanOrEqual(1);
  });

  it('singleExample 重新生成时只保留指定词性的例句', async () => {
    requestAiJson.mockResolvedValue({
      word: 'book',
      meaning: '书；预订',
      phonetic: '/bʊk/',
      partOfSpeech: [
        { type: 'n.', meaning: '书' },
        { type: 'v.', meaning: '预订' },
      ],
      roots: [],
      examples: [
        { sentence: 'Please book a table.', translation: '请订一张桌子。', partOfSpeech: 'v.' },
        { sentence: 'This book is new.', translation: '这本书是新的。', partOfSpeech: 'n.' },
      ],
    });

    const res = await request(app).post('/ai/analyze-word').send({
      config: validConfig,
      word: 'book',
      singleExample: true,
      sourceSentence: 'I bought a book.',
      partOfSpeech: 'n.',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.analysis.examples).toEqual([
      { sentence: 'This book is new.', translation: '这本书是新的。', partOfSpeech: 'n.' },
    ]);
  });
});

// ================================================================
// POST /ai/analyze-sentence
// ================================================================

describe('POST /ai/analyze-sentence', () => {
  it('成功分析句子', async () => {
    requestAiJson.mockResolvedValue({
      sentence: 'She reads every day.',
      vocabulary: [{ word: 'read', meaning: '阅读', phonetic: '/riːd/', partOfSpeech: 'v.' }],
      translation: '她每天阅读。',
      grammar: '主谓结构',
    });

    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: validConfig, sentence: 'She reads every day.' });
    expect(res.status).toBe(200);
    expect(res.body.data.analysis).toHaveProperty('vocabulary');
  });

  it('句子为空时返回 400', async () => {
    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: validConfig, sentence: '' });
    expect(res.status).toBe(400);
  });

  it('句子只有 1 个字符时返回 400', async () => {
    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: validConfig, sentence: 'A' });
    expect(res.status).toBe(400);
  });

  it('sentence 为非字符串时返回 400', async () => {
    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: validConfig, sentence: 123 });
    expect(res.status).toBe(400);
  });

  it('配置不完整时返回 400', async () => {
    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: {}, sentence: 'She reads every day.' });
    expect(res.status).toBe(400);
  });

  it('AI 返回无效结果时返回 400', async () => {
    requestAiJson.mockResolvedValue(null);
    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: validConfig, sentence: 'She reads every day.' });
    expect(res.status).toBe(400);
  });

  it('requestAiJson 抛出错误时返回 502', async () => {
    requestAiJson.mockRejectedValue(new Error('AI 超时'));
    const res = await request(app)
      .post('/ai/analyze-sentence')
      .send({ config: validConfig, sentence: 'She reads every day.' });
    expect(res.status).toBe(502);
  });

  it('例句再生（singleExample）失败时不泄漏上游错误详情', async () => {
    requestAiJson.mockRejectedValue(
      new AiUpstreamError('upstream: model `gpt-4` does not exist', 502)
    );
    const res = await request(app)
      .post('/ai/analyze-word')
      .send({ config: validConfig, word: 'regenerate', singleExample: true });
    expect(res.status).toBe(502);
    expect(res.body.msg).toMatch(/requestId=[\d-]+/);
    expect(res.body.msg).not.toContain('does not exist');
    expect(res.body.msg).not.toContain('gpt-4');
  });
});

const letterId = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z]/g, '') ||
  'lookupword';

describe('POST /ai/lookup-word', () => {
  it('非法单词返回 400 且不调用 AI', async () => {
    const res = await request(app).post('/ai/lookup-word').send({ word: '123' });
    expect(res.status).toBe(400);
    expect(requestAiJson).not.toHaveBeenCalled();
  });

  it('词库已有单词时直接返回，不调用 AI', async () => {
    const name = `glance${letterId()}`;
    await Word.create({
      name,
      meaning: '一瞥',
      phonetic: '/ɡlæns/',
      userId,
    });

    const res = await request(app).post('/ai/lookup-word').send({ word: name.toUpperCase() });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      word: name,
      meaning: '一瞥',
      phonetic: '/ɡlæns/',
      source: 'library',
    });
    expect(res.body.data.wordId).toEqual(expect.any(Number));
    expect(res.body.data.status).toBe('new');
    expect(res.body.data.review).toMatchObject({ status: 'new', reviewCount: 0 });
    expect(requestAiJson).not.toHaveBeenCalled();
  });

  it('所有格会查词干，未收录时调用 AI 并在第二次命中缓存', async () => {
    const stem = `parcel${letterId()}`;
    requestAiJson.mockResolvedValue({
      word: 'ignored',
      phonetic: '/ˈpɑːsl/',
      meaning: '包裹',
      partOfSpeech: [
        { type: 'n.', meaning: '包裹' },
        { type: 'v.', meaning: '打包' },
        { type: 'adj.', meaning: '不应保留' },
      ],
    });

    const first = await request(app)
      .post('/ai/lookup-word')
      .send({
        word: `${stem}'s`,
        sentence: `This ${stem} arrived today.`,
        config: validConfig,
      });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      word: stem,
      meaning: '包裹',
      source: 'ai',
      wordId: null,
    });
    expect(first.body.data.partOfSpeech).toEqual([
      { type: 'n.', meaning: '包裹' },
      { type: 'v.', meaning: '打包' },
    ]);
    expect(requestAiJson).toHaveBeenCalledTimes(1);
    expect(requestAiJson.mock.calls[0][1].userPrompt).toContain(`This ${stem} arrived today.`);

    const second = await request(app)
      .post('/ai/lookup-word')
      .send({ word: stem, config: validConfig });
    expect(second.status).toBe(200);
    expect(second.body.data.source).toBe('cache');
    expect(second.body.data.meaning).toBe('包裹');
    expect(requestAiJson).toHaveBeenCalledTimes(1);
  });

  it('AI 返回空释义时返回 400', async () => {
    requestAiJson.mockResolvedValue({ meaning: '   ', phonetic: '/x/' });
    const res = await request(app)
      .post('/ai/lookup-word')
      .send({ word: `blank${letterId()}`, config: validConfig });
    expect(res.status).toBe(400);
  });
});
