import { onUnmounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getWords } from '../api/index.js';

export const LOCAL_WORD_SEARCH_DEBOUNCE_MS = 300;

/**
 * 按关键词检索本地词库。输入过程用防抖，提交搜索时走立即查询。
 * 用 generation 丢弃过期响应，避免快速改关键字时把旧结果写回。
 */
export function useLocalWordSearch({ debounceMs = LOCAL_WORD_SEARCH_DEBOUNCE_MS } = {}) {
  const wordResults = ref([]);
  let searchTimer = null;
  let generation = 0;

  const invalidateSearch = () => {
    clearTimeout(searchTimer);
    generation += 1;
  };

  const resetSearch = () => {
    invalidateSearch();
    wordResults.value = [];
  };

  const searchWords = async (keyword) => {
    const trimmed = typeof keyword === 'string' ? keyword.trim() : '';
    invalidateSearch();
    const current = generation;

    if (!trimmed) {
      wordResults.value = [];
      return [];
    }

    try {
      const res = await getWords({ keyword: trimmed });
      if (current !== generation) return null;
      const results = Array.isArray(res.data) ? res.data : [];
      wordResults.value = results;
      return results;
    } catch {
      if (current !== generation) return null;
      wordResults.value = [];
      ElMessage.error('搜索单词失败，请稍后重试');
      return null;
    }
  };

  const scheduleSearch = (keyword) => {
    resetSearch();
    if (typeof keyword !== 'string' || !keyword.trim()) return;
    searchTimer = setTimeout(() => {
      void searchWords(keyword);
    }, debounceMs);
  };

  onUnmounted(invalidateSearch);

  return {
    wordResults,
    searchWords,
    scheduleSearch,
    resetSearch,
  };
}
