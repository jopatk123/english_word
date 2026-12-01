import { describe, expect, it } from 'vitest';
import {
  normalizeLookupWord,
  parsePartOfSpeech,
  toLookupResponse,
} from '../services/word-lookup.js';

describe('normalizeLookupWord', () => {
  it('规范大小写、弯引号和所有格', () => {
    expect(normalizeLookupWord('  Well-Known ')).toBe('well-known');
    expect(normalizeLookupWord('Year’s')).toBe('year');
    expect(normalizeLookupWord("don't")).toBe("don't");
    expect(normalizeLookupWord("it's")).toBe('it');
  });

  it('拒绝非英文词', () => {
    expect(normalizeLookupWord('123')).toBe('');
    expect(normalizeLookupWord('你好')).toBe('');
    expect(normalizeLookupWord(null)).toBe('');
  });
});

describe('toLookupResponse', () => {
  it('词库来源附带复习摘要', () => {
    const data = toLookupResponse(
      {
        id: 8,
        name: 'inspect',
        meaning: '检查',
        phonetic: '/x/',
        reviews: [{ status: 'known', reviewCount: 9, paused: false }],
      },
      'library'
    );
    expect(data).toMatchObject({
      source: 'library',
      wordId: 8,
      status: 'known',
      review: { status: 'known', reviewCount: 9 },
    });
  });

  it('缓存来源不带复习状态', () => {
    const data = toLookupResponse({ word: 'parcel', meaning: '包裹' }, 'cache');
    expect(data.wordId).toBeNull();
    expect(data.status).toBeNull();
    expect(data.review).toBeNull();
  });
});

describe('parsePartOfSpeech', () => {
  it('解析 JSON 字符串，非法内容返回空数组', () => {
    expect(parsePartOfSpeech('[{"type":"n.","meaning":"包裹"}]')).toEqual([
      { type: 'n.', meaning: '包裹' },
    ]);
    expect(parsePartOfSpeech('not-json')).toEqual([]);
    expect(parsePartOfSpeech(null)).toEqual([]);
  });
});
