<template>
  <div class="study-word-browser">
    <div class="study-word-header">
      <h3>{{ heading }}</h3>
      <el-tag
        v-if="filters.rootId"
        class="study-word-root-chip"
        closable
        @close="applyFilter({ rootId: '' })"
      >
        {{ activeRootName }}
      </el-tag>
    </div>

    <div class="study-word-toolbar">
      <el-input
        v-model="keywordInput"
        class="study-word-search"
        placeholder="搜索单词或含义"
        clearable
        @keyup.enter="applyFilter({ q: keywordInput })"
        @clear="applyFilter({ q: '' })"
      />
      <el-select
        :model-value="masteryValue"
        class="study-word-select"
        placeholder="熟练度"
        @update:model-value="applyMastery"
      >
        <el-option v-for="option in MASTERY_OPTIONS" :key="option.value" v-bind="option" />
      </el-select>
      <el-select
        :model-value="filters.sort"
        class="study-word-select"
        @update:model-value="(sort) => applyFilter({ sort })"
      >
        <el-option label="名称 A–Z" value="name" />
        <el-option label="最近添加" value="created" />
      </el-select>
    </div>

    <p v-if="!words.length && wordsLoading" role="status">加载中…</p>
    <p v-else-if="!words.length && !failedPage">暂无单词</p>

    <div v-if="words.length" class="has-mobile-cards">
      <div class="table-scroll">
        <el-table :data="words" stripe>
          <el-table-column prop="name" label="单词" min-width="130">
            <template #default="{ row }">
              <div class="cell-with-speak">
                <el-link type="primary" @click="$router.push(`/word/${row.id}`)">
                  <strong>{{ row.name }}</strong>
                </el-link>
                <SpeakButton :text="row.name" />
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="meaning" label="含义" min-width="150" />
          <el-table-column prop="phonetic" label="音标" min-width="110" />
          <el-table-column label="熟练度" min-width="150">
            <template #default="{ row }">
              <WordMasteryBadge :review="row.review" variant="tag" show-due />
            </template>
          </el-table-column>
          <el-table-column label="词根" min-width="140">
            <template #default="{ row }">
              <el-button
                v-for="root in row.roots || []"
                :key="root.id"
                class="study-word-root-tag"
                link
                type="primary"
                @click="applyFilter({ rootId: String(root.id) })"
              >
                {{ root.name }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="mobile-card-list">
        <article v-for="row in words" :key="row.id" class="data-card-item">
          <div class="data-card-body">
            <div class="data-card-title">
              <el-link type="primary" @click="$router.push(`/word/${row.id}`)">
                <strong>{{ row.name }}</strong>
              </el-link>
              <SpeakButton :text="row.name" />
              <WordMasteryBadge :review="row.review" variant="tag" show-due />
            </div>
            <div class="data-card-meta">
              {{ row.meaning }}
              <template v-if="row.phonetic"> · {{ row.phonetic }}</template>
            </div>
            <div class="data-card-actions">
              <el-button
                v-for="root in row.roots || []"
                :key="root.id"
                link
                type="primary"
                @click="applyFilter({ rootId: String(root.id) })"
              >
                {{ root.name }}
              </el-button>
            </div>
          </div>
        </article>
      </div>
    </div>

    <button
      v-if="hasMore || failedPage"
      ref="loadMoreSentinel"
      type="button"
      class="study-word-load-more"
      :disabled="wordsLoading || loadingMore"
      @click="retryOrLoadMore"
    >
      {{ loadMoreLabel }}
    </button>
  </div>
</template>

<script setup>
  import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { ElMessage } from 'element-plus';
  import { getWords } from '../../api/index.js';
  import { WORD_MASTERY_LEVELS } from '../../constants/wordMastery.js';
  import SpeakButton from '../SpeakButton.vue';
  import WordMasteryBadge from '../WordMasteryBadge.vue';

  const pageSize = 30;
  const route = useRoute();
  const router = useRouter();

  const MASTERY_OPTIONS = [
    { label: '全部熟练度', value: '' },
    { label: '学习中（未掌握）', value: 'scope:learning' },
    ...WORD_MASTERY_LEVELS.map((level) => ({ label: level.label, value: level.value })),
  ];

  const words = ref([]);
  const total = ref(0);
  const wordsLoading = ref(false);
  const loadingMore = ref(false);
  const failedPage = ref(null);
  const loadMoreSentinel = ref(null);
  let fetchSeq = 0;
  let loadMoreObserver = null;

  const STATUSES = new Set(WORD_MASTERY_LEVELS.map((level) => level.value));

  const readQuery = (query) => {
    const status = STATUSES.has(query.status) ? query.status : '';
    const scope = !status && query.scope === 'learning' ? 'learning' : '';
    const sort = query.sort === 'created' ? 'created' : 'name';
    const rootId =
      typeof query.rootId === 'string' && /^\d+$/.test(query.rootId) ? query.rootId : '';
    return {
      q: typeof query.q === 'string' ? query.q : '',
      rootId,
      status,
      scope,
      sort,
    };
  };

  const filters = computed(() => readQuery(route.query));
  const keywordInput = ref(filters.value.q);
  const masteryValue = computed(() =>
    filters.value.status ? filters.value.status : filters.value.scope ? 'scope:learning' : ''
  );
  const hasMore = computed(() => words.value.length < total.value);
  const loadMoreLabel = computed(() => {
    if (wordsLoading.value || loadingMore.value) return '加载中…';
    if (failedPage.value) return '加载失败，点击重试';
    return '下滑或点击加载更多';
  });
  const heading = computed(() => `单词（${total.value}）`);
  const activeRootName = computed(() => {
    const rootId = filters.value.rootId;
    if (!rootId) return '';
    for (const word of words.value) {
      const root = (word.roots || []).find((item) => String(item.id) === rootId);
      if (root) return root.name;
    }
    return '已筛选词根';
  });

  const applyFilter = (patch) => {
    const next = { ...filters.value, ...patch };
    const query = {};
    if (next.q) query.q = next.q;
    if (next.rootId) query.rootId = next.rootId;
    if (next.status) query.status = next.status;
    else if (next.scope) query.scope = next.scope;
    if (next.sort && next.sort !== 'name') query.sort = next.sort;
    router.replace({ path: '/study', query });
  };

  const applyMastery = (value) => {
    if (value === 'scope:learning') {
      applyFilter({ status: '', scope: 'learning' });
      return;
    }
    applyFilter({ status: value || '', scope: '' });
  };

  const wordQuery = () => {
    const { q, rootId, status, scope, sort } = filters.value;
    return {
      sort,
      ...(q ? { keyword: q } : {}),
      ...(rootId ? { rootId } : {}),
      ...(status ? { status } : {}),
      ...(!status && scope ? { scope } : {}),
    };
  };

  const fetchWords = async ({ append = false } = {}) => {
    if (append) {
      if (!hasMore.value || loadingMore.value || wordsLoading.value) return;
      loadingMore.value = true;
    } else {
      wordsLoading.value = true;
    }

    const page = append ? 'next' : 'first';
    const seq = ++fetchSeq;
    const offset = append ? words.value.length : 0;
    try {
      const res = await getWords({
        limit: pageSize,
        offset,
        ...wordQuery(),
      });
      if (seq !== fetchSeq) return;
      const batch = res.data || [];
      if (!batch.length && res.total > offset) {
        // 列表在查询期间发生变化时，避免自动重复请求同一页。
        failedPage.value = page;
        return;
      }
      failedPage.value = null;
      total.value = res.total || 0;
      words.value = append ? [...words.value, ...batch] : batch;
    } catch {
      if (seq !== fetchSeq) return;
      failedPage.value = page;
      ElMessage.error('获取单词列表失败');
    } finally {
      if (seq === fetchSeq) {
        wordsLoading.value = false;
        loadingMore.value = false;
        await nextTick();
        if (seq === fetchSeq) maybeLoadMore();
      }
    }
  };

  const loadMore = () => {
    if (!failedPage.value) return fetchWords({ append: true });
  };

  const retryOrLoadMore = () => fetchWords({ append: failedPage.value !== 'first' });

  const refresh = () => fetchWords();

  const isSentinelNearViewport = () => {
    const el = loadMoreSentinel.value;
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    return rect.top < window.innerHeight + 240 && rect.bottom > -80;
  };

  const maybeLoadMore = () => {
    if (isSentinelNearViewport()) loadMore();
  };

  const observeLoadMore = () => {
    loadMoreObserver?.disconnect();
    if (typeof IntersectionObserver === 'undefined' || !loadMoreSentinel.value) return;
    loadMoreObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root: null, rootMargin: '240px 0px', threshold: 0 }
    );
    loadMoreObserver.observe(loadMoreSentinel.value);
    maybeLoadMore();
  };

  watch(
    () => [
      filters.value.q,
      filters.value.rootId,
      filters.value.status,
      filters.value.scope,
      filters.value.sort,
    ],
    () => {
      if (route.path !== '/study') return;
      keywordInput.value = filters.value.q;
      words.value = [];
      total.value = 0;
      failedPage.value = null;
      fetchWords();
    }
  );

  watch(
    loadMoreSentinel,
    () => {
      observeLoadMore();
    },
    { flush: 'post' }
  );

  onMounted(() => {
    fetchWords();
    window.addEventListener('scroll', maybeLoadMore, { passive: true });
    window.addEventListener('resize', maybeLoadMore);
  });

  onUnmounted(() => {
    fetchSeq++;
    window.removeEventListener('scroll', maybeLoadMore);
    window.removeEventListener('resize', maybeLoadMore);
    loadMoreObserver?.disconnect();
    loadMoreObserver = null;
  });

  defineExpose({ refresh, loadMore });
</script>
