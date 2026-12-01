import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/index.js', () => ({
  lookupWord: vi.fn(),
  createWord: vi.fn(),
  addPassageWord: vi.fn(),
}));

vi.mock('../../utils/aiSettings.js', () => ({
  loadAiSettings: () => ({ providerId: 'openai', model: 'gpt-test' }),
}));

const { lookupWord, createWord, addPassageWord } = await import('../../api/index.js');
const { addLookupWordToLibrary, clearWordLookupSession, openWordLookup, wordLookupState } =
  await import('../wordLookup.js');

const anchor = () => ({ isConnected: true });

describe('wordLookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearWordLookupSession();
  });

  it('再次点词会读取最新的词库状态和熟练度', async () => {
    lookupWord.mockResolvedValueOnce({
      data: {
        word: 'parcel',
        phonetic: '/ˈpɑːsl/',
        meaning: '包裹',
        partOfSpeech: [{ type: 'n.', meaning: '包裹' }],
        source: 'ai',
        wordId: null,
      },
    });
    lookupWord.mockResolvedValueOnce({
      data: {
        word: 'parcel',
        meaning: '包裹',
        source: 'library',
        wordId: 42,
        review: { status: 'review', reviewCount: 3 },
      },
    });

    await openWordLookup({
      word: "Parcel's",
      sentence: 'The parcel arrived.',
      anchor: anchor(),
    });
    expect(lookupWord).toHaveBeenCalledWith('parcel', expect.any(Object), {
      sentence: 'The parcel arrived.',
    });
    expect(wordLookupState.result.meaning).toBe('包裹');

    await openWordLookup({ word: 'parcel', sentence: 'Another sentence.', anchor: anchor() });
    expect(lookupWord).toHaveBeenCalledTimes(2);
    expect(wordLookupState.sentence).toBe('Another sentence.');
    expect(wordLookupState.result).toMatchObject({
      source: 'library',
      review: { status: 'review', reviewCount: 3 },
    });
  });

  it('加入词库后改为词库来源', async () => {
    lookupWord.mockResolvedValue({
      data: {
        word: 'parcel',
        phonetic: '',
        meaning: '包裹',
        partOfSpeech: [],
        source: 'ai',
        wordId: null,
      },
    });
    createWord.mockResolvedValue({ data: { id: 42 } });

    await openWordLookup({ word: 'parcel', anchor: anchor() });
    const saved = await addLookupWordToLibrary();
    expect(createWord).toHaveBeenCalledWith({
      name: 'parcel',
      meaning: '包裹',
      phonetic: '',
    });
    expect(saved.wordId).toBe(42);
    expect(wordLookupState.result.source).toBe('library');
  });

  it('从短文加入词库时改走短文接口并带上句子', async () => {
    lookupWord.mockResolvedValue({
      data: { word: 'harbor', meaning: '港口', phonetic: '', source: 'ai', wordId: null },
    });
    addPassageWord.mockResolvedValue({ data: { word: { id: 7 }, exampleAdded: true } });
    const onAdded = vi.fn();

    await openWordLookup({
      word: 'harbor',
      sentence: 'He walks to the harbor.',
      anchor: anchor(),
      context: { passageId: 3, sentenceId: 9, onAdded },
    });
    const saved = await addLookupWordToLibrary();
    expect(createWord).not.toHaveBeenCalled();
    expect(addPassageWord).toHaveBeenCalledWith(3, {
      name: 'harbor',
      meaning: '港口',
      phonetic: '',
      sentenceId: 9,
    });
    expect(saved.wordId).toBe(7);
    expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ word: 'harbor' }));
    expect(wordLookupState.exampleSaved).toBe(true);
  });

  it('请求失败时保留错误信息', async () => {
    lookupWord.mockRejectedValue({ response: { data: { msg: 'AI 配置不完整' } } });
    await openWordLookup({ word: 'parcel', anchor: anchor() });
    expect(wordLookupState.loading).toBe(false);
    expect(wordLookupState.error).toBe('AI 配置不完整');
    expect(wordLookupState.result).toBeNull();
  });
});
