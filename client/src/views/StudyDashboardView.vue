<template>
  <div class="study-dashboard">
    <el-breadcrumb separator="/">
      <el-breadcrumb-item :to="{ path: '/' }">首页</el-breadcrumb-item>
      <el-breadcrumb-item>背单词</el-breadcrumb-item>
    </el-breadcrumb>

    <!-- 统计卡片 -->
    <div class="stats-cards" v-loading="statsLoading">
      <div
        class="stat-card stat-due"
        :class="{ clickable: stats.due > 0 }"
        @click="openSessionFor('due', stats.due)"
      >
        <div class="stat-number stat-number-primary">{{ stats.due }}</div>
        <div class="stat-label">待复习</div>
        <div v-if="stats.due === 0 && stats.total" class="stat-meta">当前到期词已练完</div>
        <div v-else class="stat-meta">今日到期 {{ stats.todayDue }} · 超期 {{ stats.overdue }}</div>
      </div>
      <div
        class="stat-card stat-today"
        :class="{ clickable: stats.todayReviewed > 0 }"
        @click="openSessionFor('today-reviewed', stats.todayReviewed)"
      >
        <div class="stat-number">{{ stats.todayReviewed }}</div>
        <div class="stat-label">今日已复习</div>
      </div>
      <div
        class="stat-card stat-total"
        :class="{ clickable: stats.total > 0 }"
        @click="openSessionFor('all', stats.total)"
      >
        <div class="stat-number">{{ stats.total }}</div>
        <div class="stat-label">总单词数</div>
      </div>
      <div
        class="stat-card stat-learning"
        :class="{ clickable: stats.learning > 0 }"
        @click="openSessionFor('learning', stats.learning)"
      >
        <div class="stat-number">{{ stats.learning }}</div>
        <div class="stat-label">学习中</div>
      </div>
      <div
        class="stat-card stat-known"
        :class="{ clickable: stats.known > 0 }"
        @click="openSessionFor('known', stats.known)"
      >
        <div class="stat-number">{{ stats.known }}</div>
        <div class="stat-label">已掌握</div>
      </div>
      <div
        class="stat-card stat-known-review"
        :class="{ clickable: stats.known > 0 }"
        @click="openSessionFor('known-review', stats.knownReviewCount)"
      >
        <div class="stat-known-review-detail">
          <template v-if="stats.known > 0">
            已掌握 {{ stats.known }} 个 · 本次复习 {{ stats.knownReviewCount }} 个
          </template>
          <template v-else>暂无已掌握单词</template>
        </div>
        <div class="stat-known-review-footer">
          <span class="stat-known-review-badge">已掌握复习</span>
          <span class="stat-known-review-action">{{
            stats.known > 0 ? '优先复习最久未回顾的单词' : '继续复习，逐步掌握后即可抽查'
          }}</span>
        </div>
      </div>
    </div>

    <!-- 学习激励 -->
    <div class="incentive-section" v-if="streak > 0 || totalReviews30d > 0">
      <div class="incentive-item" v-if="streak > 0">
        🔥 连续学习 <strong>{{ streak }}</strong> 天
      </div>
      <div class="incentive-item" v-if="totalReviews30d > 0">
        📊 近30天共复习 <strong>{{ totalReviews30d }}</strong> 次
      </div>
    </div>

    <button
      v-if="passageDueCount > 0"
      type="button"
      class="passage-due-banner"
      @click="router.push({ path: '/reading', query: { status: 'due' } })"
    >
      📖 今日有 <strong>{{ passageDueCount }}</strong> 篇短文待重读，去读一读
    </button>

    <!-- 开始学习按钮 -->
    <div class="start-section start-section-centered">
      <el-button
        type="primary"
        size="large"
        :disabled="stats.due === 0 && stats.total === 0"
        @click="handlePrimaryStudyAction"
      >
        {{
          stats.due > 0
            ? `开始复习（${stats.due} 个）`
            : stats.total > 0
              ? '再练几个'
              : '暂无待复习单词'
        }}
      </el-button>
      <el-button
        v-if="savedScope"
        size="large"
        @click="router.push({ path: '/study/session', query: { scope: savedScope, resume: '1' } })"
        >继续上次</el-button
      >
      <el-button size="large" @click="$router.push('/study/report')"> 学习报表 </el-button>
      <el-button size="large" :loading="exporting" @click="handleExport"> 数据导出 </el-button>
      <el-button size="large" @click="triggerImport"> 数据导入 </el-button>
      <!-- 隐藏的文件输入 -->
      <input
        ref="importFileInput"
        type="file"
        accept=".json"
        style="display: none"
        @change="handleImportFile"
      />
    </div>
    <StudyWordBrowser ref="wordBrowserRef" />
  </div>
</template>

<script setup>
  import { ref, onMounted, onUnmounted } from 'vue';
  import { useRouter } from 'vue-router';
  import { ElMessage } from 'element-plus';
  import {
    getReviewStats,
    getReviewHistorySummary,
    exportAllData,
    importAllData,
    getPassageDueCount,
  } from '../api/index.js';
  import StudyWordBrowser from '../components/study/StudyWordBrowser.vue';

  import { loadStudyProgress, readStudyProgress } from '../composables/studyProgressStorage.js';

  const router = useRouter();
  const savedScope = ref(null);

  const stats = ref({
    total: 0,
    due: 0,
    todayDue: 0,
    new: 0,
    learning: 0,
    known: 0,
    knownReviewCount: 0,
    todayReviewed: 0,
    overdue: 0,
  });
  const statsLoading = ref(false);
  const wordBrowserRef = ref(null);
  const importing = ref(false);
  const exporting = ref(false);
  const importFileInput = ref(null);
  const streak = ref(0);
  const totalReviews30d = ref(0);
  const passageDueCount = ref(0);
  let statsRefreshTimer = null;
  let lastStatsDate = '';

  const getLocalDateKey = () => new Date().toLocaleDateString('en-CA');

  const fetchStats = async () => {
    savedScope.value = readStudyProgress()?.scope;
    statsLoading.value = true;
    try {
      const [statsRes, summaryRes] = await Promise.all([
        getReviewStats(),
        getReviewHistorySummary(30),
      ]);
      stats.value = statsRes.data;
      streak.value = summaryRes.data.streak || 0;
      totalReviews30d.value = summaryRes.data.totalReviews || 0;
    } catch {
      ElMessage.error('获取学习统计失败');
    } finally {
      statsLoading.value = false;
    }
  };

  // 只是提醒入口，失败时静默隐藏，不打扰背单词主流程
  const fetchPassageDueCount = async () => {
    try {
      const res = await getPassageDueCount();
      passageDueCount.value = res.data.count || 0;
    } catch {
      passageDueCount.value = 0;
    }
  };

  const refreshStatsForCurrentDay = () => {
    lastStatsDate = getLocalDateKey();
    fetchStats();
  };

  const refreshStatsOnInterval = () => {
    if (document.visibilityState !== 'visible') return;

    const currentDate = getLocalDateKey();
    if (currentDate !== lastStatsDate) {
      lastStatsDate = currentDate;
    }

    fetchStats();
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') return;
    refreshStatsForCurrentDay();
  };

  const handleWindowFocus = () => {
    refreshStatsForCurrentDay();
  };

  const handlePrimaryStudyAction = () => {
    if (stats.value.due > 0) return openSessionFor('due', stats.value.due);
    openSessionFor(stats.value.learning > 0 ? 'practice' : 'known-review', stats.value.total);
  };

  const openSessionFor = (scope, count) => {
    if (!count) return;
    router.push({ path: '/study/session', query: { scope } });
  };

  const handleExport = async () => {
    exporting.value = true;
    try {
      const res = await exportAllData();
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vocabulary-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      ElMessage.success('导出成功');
    } catch {
      ElMessage.error('导出失败');
    } finally {
      exporting.value = false;
    }
  };

  const triggerImport = () => {
    if (importFileInput.value) importFileInput.value.click();
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    // 重置 input，允许重复选同一文件
    event.target.value = '';

    importing.value = true;
    try {
      const text = await file.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        return ElMessage.error('文件解析失败，请确认是有效的 JSON 文件');
      }
      const res = await importAllData(data);
      ElMessage.success(res.msg || '导入成功');
      fetchStats();
      wordBrowserRef.value?.refresh();
      fetchPassageDueCount();
    } catch (e) {
      ElMessage.error(e?.response?.data?.msg || '导入失败');
    } finally {
      importing.value = false;
    }
  };

  onMounted(() => {
    void loadStudyProgress().then(() => {
      savedScope.value = readStudyProgress()?.scope;
    });
    lastStatsDate = getLocalDateKey();
    fetchStats();
    fetchPassageDueCount();
    statsRefreshTimer = window.setInterval(refreshStatsOnInterval, 60 * 1000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
  });

  onUnmounted(() => {
    if (statsRefreshTimer) {
      window.clearInterval(statsRefreshTimer);
      statsRefreshTimer = null;
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('focus', handleWindowFocus);
  });
</script>
