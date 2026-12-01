<template>
  <div class="ai-page">
    <el-breadcrumb separator="/" class="page-breadcrumb">
      <el-breadcrumb-item :to="{ path: '/' }">首页</el-breadcrumb-item>
      <el-breadcrumb-item>搜索</el-breadcrumb-item>
    </el-breadcrumb>

    <!-- 搜索框 -->
    <el-card class="ai-card">
      <template #header>
        <div class="page-heading">
          <div>
            <h2>🔍 搜索单词 / 句子</h2>
            <p>输入英文单词或句子，AI 将为你分析并辅助学习。</p>
          </div>
        </div>
      </template>

      <el-form @submit.prevent="handleSearch" class="search-form">
        <el-input
          v-model="searchInput"
          placeholder="输入英文单词或句子..."
          size="large"
          clearable
          @input="scheduleSearch"
          @clear="clearResults"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
          <template #append>
            <el-button :loading="loading" @click="handleSearch">搜索</el-button>
          </template>
        </el-input>
      </el-form>

      <WordSearchResults class="local-search-results" :words="wordResults" />

      <el-alert
        v-if="!ready"
        type="warning"
        :closable="false"
        title="可直接搜索个人词库。使用 AI 分析前，请先完成 AI 配置。"
        show-icon
        style="margin-top: 16px"
      />

      <div v-if="ready" class="config-strip" style="margin-top: 12px">
        <el-tag type="success">{{ providerName }}</el-tag>
        <span>模型：{{ settings.model }}</span>
      </div>
    </el-card>

    <!-- 错误提示 -->
    <el-alert
      v-if="errorMsg"
      :title="errorMsg"
      type="error"
      show-icon
      closable
      style="margin-top: 16px"
      @close="errorMsg = ''"
    />

    <!-- 单词分析结果 -->
    <WordAnalysisResult
      v-if="searchMode === 'word' && wordResult"
      :wordResult="wordResult"
      :regenerating-example-index="regeneratingExampleIndex"
      @regenerate-example="handleRegenerateExample"
    />

    <!-- 句子分析结果 -->
    <SentenceAnalysisResult
      v-if="searchMode === 'sentence' && sentenceResult"
      :result="sentenceResult"
    />
  </div>
</template>

<script setup>
  import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import { Search } from '@element-plus/icons-vue';
  import { ElMessage } from 'element-plus';
  import { analyzeWord, analyzeSentence } from '../api/index.js';
  import WordSearchResults from '../components/WordSearchResults.vue';
  import { useLocalWordSearch } from '../composables/useLocalWordSearch.js';
  import {
    findAiProviderById,
    isAiSettingsReady,
    loadAiSettings,
    refreshAiSettings,
    subscribeAiSettingsChanges,
  } from '../utils/aiSettings.js';
  import { useSpeech } from '../utils/speech.js';
  import WordAnalysisResult from '../components/search/WordAnalysisResult.vue';
  import SentenceAnalysisResult from '../components/search/SentenceAnalysisResult.vue';

  const route = useRoute();
  const settings = ref(loadAiSettings());
  const ready = computed(() => isAiSettingsReady(settings.value));
  const providerName = computed(
    () => findAiProviderById(settings.value.providerId)?.name || settings.value.providerId
  );
  const { speak } = useSpeech();
  let stopAiSettingsSync = () => {};

  const syncAiSettings = (nextSettings) => {
    settings.value = nextSettings || loadAiSettings();
  };

  const searchInput = ref('');
  const { wordResults, searchWords, scheduleSearch, resetSearch } = useLocalWordSearch();
  const loading = ref(false);
  const errorMsg = ref('');
  const searchMode = ref('');
  const wordResult = ref(null);
  const sentenceResult = ref(null);
  const regeneratingExampleIndex = ref(-1);
  let aiSearchRequest = 0;

  const isWord = (input) => /^[a-zA-Z-]+$/.test(input.trim());

  const clearAiResults = () => {
    aiSearchRequest += 1;
    loading.value = false;
    searchMode.value = '';
    wordResult.value = null;
    sentenceResult.value = null;
    errorMsg.value = '';
    regeneratingExampleIndex.value = -1;
  };

  const clearResults = () => {
    clearAiResults();
    resetSearch();
  };

  const handleRegenerateExample = async ({ index }) => {
    if (index < 0 || !wordResult.value?.analysis?.examples?.length) return;
    if (!ready.value) {
      return ElMessage.warning('请先完成 AI 配置');
    }

    const analysis = wordResult.value.analysis;
    const currentExample = analysis.examples[index];
    const excludedSentences = analysis.examples.map((item) => item?.sentence).filter(Boolean);
    const onlyPartOfSpeech =
      analysis.partOfSpeech?.length === 1 ? analysis.partOfSpeech[0]?.type || '' : '';
    const partOfSpeech = currentExample?.partOfSpeech || onlyPartOfSpeech;

    regeneratingExampleIndex.value = index;
    try {
      const res = await analyzeWord(analysis.word, settings.value, {
        excludedSentences,
        singleExample: true,
        sourceSentence: currentExample?.sentence || '',
        partOfSpeech,
      });
      const newExample = res.data?.analysis?.examples?.[0];
      if (!newExample) {
        return ElMessage.warning('没有生成新的例句，请再试一次');
      }

      const nextExamples = [...analysis.examples];
      nextExamples[index] = newExample;
      analysis.examples = nextExamples;
      ElMessage.success('已重新生成该例句');
    } catch (e) {
      ElMessage.error(
        e?.response?.data?.msg ||
          (e?.code === 'ECONNABORTED' ? 'AI 请求超时，请稍后重试' : '重新生成例句失败')
      );
    } finally {
      regeneratingExampleIndex.value = -1;
    }
  };

  const handleSearch = async () => {
    const input = searchInput.value.trim();
    if (!input) {
      return ElMessage.warning('请输入要搜索的内容');
    }

    void searchWords(input);
    clearAiResults();
    if (!/[a-zA-Z]/.test(input)) return;

    if (!ready.value) {
      return ElMessage.warning('请先完成 AI 配置');
    }

    const request = aiSearchRequest;
    loading.value = true;

    try {
      if (isWord(input)) {
        searchMode.value = 'word';
        const res = await analyzeWord(input, settings.value);
        if (request !== aiSearchRequest) return;
        wordResult.value = res.data;
        const spokenWord = res.data?.analysis?.word?.trim() || input;
        if (spokenWord) {
          speak(spokenWord);
        }
      } else {
        searchMode.value = 'sentence';
        const res = await analyzeSentence(input, settings.value);
        if (request === aiSearchRequest) sentenceResult.value = res.data;
      }
    } catch (e) {
      if (request !== aiSearchRequest) return;
      errorMsg.value =
        e?.response?.data?.msg ||
        (e?.code === 'ECONNABORTED' ? 'AI 请求超时，请稍后重试' : '搜索分析失败，请重试');
    } finally {
      if (request === aiSearchRequest) loading.value = false;
    }
  };

  onMounted(async () => {
    stopAiSettingsSync = subscribeAiSettingsChanges(syncAiSettings);
    settings.value = await refreshAiSettings();
    const q = route.query.q;
    if (q && typeof q === 'string' && q.trim()) {
      searchInput.value = q.trim();
      await handleSearch();
    }
  });

  // 同页路由参数变化（如外部直接修改 ?q=xxx）时重新触发搜索
  watch(
    () => route.query.q,
    (q) => {
      if (!q || typeof q !== 'string' || !q.trim()) return;
      searchInput.value = q.trim();
      handleSearch();
    }
  );

  onUnmounted(() => {
    aiSearchRequest += 1;
    stopAiSettingsSync();
  });
</script>

<style scoped>
  .search-form {
    max-width: 600px;
  }

  .local-search-results {
    margin-top: 16px;
    padding: 0;
    background: transparent;
    border: none;
    box-shadow: none;
    backdrop-filter: none;
  }
</style>
