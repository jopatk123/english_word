<template>
  <div class="detail-view">
    <!-- 面包屑导航 -->
    <el-breadcrumb separator="/">
      <el-breadcrumb-item :to="{ path: '/' }">首页</el-breadcrumb-item>
      <el-breadcrumb-item v-if="showPreviousBreadcrumb" :to="previousBreadcrumbTo">
        {{ previousBreadcrumbLabel }}
      </el-breadcrumb-item>
      <el-breadcrumb-item>词根：{{ root?.name }}</el-breadcrumb-item>
    </el-breadcrumb>

    <!-- 词根信息卡片 -->
    <el-card class="info-card" v-loading="loading">
      <template #header>
        <div class="card-header">
          <span class="root-name">{{ root?.name }}</span>
          <SpeakButton v-if="root?.name" :text="root.name" />
          <span class="root-meaning">— {{ root?.meaning }}</span>
        </div>
      </template>
      <p v-if="root?.remark" class="remark-text">备注：{{ root.remark }}</p>
      <p v-else class="remark-text muted">暂无备注</p>
    </el-card>

    <!-- 单词列表 -->
    <div class="section-header">
      <h3>关联单词（{{ words.length }}）</h3>
      <div class="section-actions">
        <el-button type="info" @click="$router.push('/')">返回词根列表</el-button>
        <el-button type="success" @click="$router.push(`/root/${rootId}/ai-words`)"
          >智能添加单词</el-button
        >
        <el-button type="primary" @click="openWordDialog()">添加单词</el-button>
      </div>
    </div>

    <div v-if="selectedWordCount" class="root-toolbar">
      <span class="root-selection-hint">
        已选 {{ selectedWordCount }} 个单词，点击批量删除可一次性移除选中项
      </span>
      <el-button type="danger" plain :loading="batchDeleting" @click="handleBatchDeleteWords"
        >批量删除（{{ selectedWordCount }}）</el-button
      >
    </div>

    <div class="has-mobile-cards">
      <div class="table-scroll">
        <el-table
          ref="wordTableRef"
          :data="words"
          stripe
          empty-text="暂无单词"
          v-loading="wordsLoading"
          @selection-change="handleWordSelectionChange"
        >
          <el-table-column type="selection" width="55" />
          <el-table-column prop="name" label="单词" min-width="120">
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
          <el-table-column prop="phonetic" label="音标" min-width="120" />
          <el-table-column prop="exampleCount" label="例句数" width="90" align="center" />
          <el-table-column label="熟练度" min-width="140">
            <template #default="{ row }">
              <WordMasteryBadge :review="row.review" variant="tag" show-due />
            </template>
          </el-table-column>
          <el-table-column prop="remark" label="备注" min-width="130" show-overflow-tooltip />
          <el-table-column label="操作" width="200" align="center">
            <template #default="{ row }">
              <el-button link type="warning" @click="openMoveDialog(row)">移动</el-button>
              <el-button link type="primary" @click="openWordDialog(row)">编辑</el-button>
              <el-button link type="danger" @click="handleDeleteWord(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="mobile-card-list">
        <article v-for="row in words" :key="row.id" class="data-card-item">
          <label class="data-card-check">
            <input
              type="checkbox"
              :checked="isWordChecked(row)"
              @change="toggleWordChecked(row, $event.target.checked)"
            />
          </label>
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
              · 例句 {{ row.exampleCount ?? 0 }}
              <template v-if="row.remark"> · {{ row.remark }}</template>
            </div>
            <div class="data-card-actions">
              <el-button link type="warning" @click="openMoveDialog(row)">移动</el-button>
              <el-button link type="primary" @click="openWordDialog(row)">编辑</el-button>
              <el-button link type="danger" @click="handleDeleteWord(row)">删除</el-button>
            </div>
          </div>
        </article>
      </div>
    </div>

    <!-- 移动单词对话框 -->
    <el-dialog
      v-model="moveDialogVisible"
      title="移动单词到其他词根"
      width="420px"
      destroy-on-close
    >
      <p style="margin: 0 0 12px; color: #606266">
        将 <strong>{{ movingWord?.name }}</strong> 从当前词根移动到：
      </p>
      <el-select
        v-model="moveTargetRootId"
        placeholder="请选择目标词根"
        filterable
        style="width: 100%"
        :loading="allRootsLoading"
      >
        <el-option
          v-for="r in otherRoots"
          :key="r.id"
          :label="r.name + (r.meaning ? ' — ' + r.meaning : '')"
          :value="r.id"
        />
      </el-select>
      <template #footer>
        <el-button @click="moveDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleMoveWord" :loading="moving">确认移动</el-button>
      </template>
    </el-dialog>

    <!-- 单词表单对话框 -->
    <el-dialog
      v-model="wordDialogVisible"
      :title="editingWord ? '编辑单词' : '添加单词'"
      width="500px"
      destroy-on-close
    >
      <el-form :model="wordForm" label-width="80px">
        <el-form-item label="单词" required>
          <el-input v-model="wordForm.name" placeholder="如：reject" />
        </el-form-item>
        <el-form-item label="含义" required>
          <el-input v-model="wordForm.meaning" placeholder="如：拒绝；排斥" />
        </el-form-item>
        <el-form-item label="音标">
          <el-input v-model="wordForm.phonetic" placeholder="如：/rɪˈdʒekt/" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="wordForm.remark" type="textarea" :rows="2" placeholder="可选备注" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="wordDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveWord" :loading="saving">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
  import { ref, computed, nextTick, onMounted } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { ElMessage, ElMessageBox } from 'element-plus';
  import WordMasteryBadge from '../components/WordMasteryBadge.vue';
  import {
    getRoot,
    getRoots,
    getWords,
    createWord,
    updateWord,
    deleteWord,
    moveWord,
  } from '../api/index.js';
  import SpeakButton from '../components/SpeakButton.vue';
  import { getRouteDisplayLabel, getRouteSource } from '../utils/navigationHistory.js';

  const props = defineProps({ id: String });
  const route = useRoute();

  const root = ref(null);
  const words = ref([]);
  const loading = ref(false);
  const wordsLoading = ref(false);
  const wordTableRef = ref(null);
  const selectedWords = ref([]);
  const batchDeleting = ref(false);
  const selectedWordCount = computed(() => selectedWords.value.length);

  const wordDialogVisible = ref(false);
  const editingWord = ref(null);
  const wordForm = ref({ name: '', meaning: '', phonetic: '', remark: '' });
  const saving = ref(false);

  const router = useRouter();
  const rootId = props.id || route.params.id;
  const previousRoute = computed(() => getRouteSource(route.fullPath));
  const showPreviousBreadcrumb = computed(() =>
    Boolean(previousRoute.value && previousRoute.value.name !== 'Home')
  );
  const previousBreadcrumbTo = computed(() => previousRoute.value?.fullPath || '/');
  const previousBreadcrumbLabel = computed(() => getRouteDisplayLabel(previousRoute.value));

  // 移动单词
  const moveDialogVisible = ref(false);
  const movingWord = ref(null);
  const moveTargetRootId = ref(null);
  const moving = ref(false);
  const allRoots = ref([]);
  const allRootsLoading = ref(false);

  const otherRoots = computed(() => allRoots.value.filter((r) => r.id !== Number(rootId)));

  const clearWordSelection = async () => {
    selectedWords.value = [];
    await nextTick();
    wordTableRef.value?.clearSelection?.();
  };

  const openMoveDialog = async (word) => {
    movingWord.value = word;
    moveTargetRootId.value = null;
    moveDialogVisible.value = true;
    if (allRoots.value.length === 0) {
      allRootsLoading.value = true;
      try {
        const res = await getRoots();
        allRoots.value = res.data || [];
      } catch {
        ElMessage.error('获取词根列表失败');
      } finally {
        allRootsLoading.value = false;
      }
    }
  };

  const handleMoveWord = async () => {
    if (!moveTargetRootId.value) return ElMessage.warning('请选择目标词根');
    moving.value = true;
    try {
      await moveWord(movingWord.value.id, Number(rootId), moveTargetRootId.value);
      ElMessage.success('移动成功');
      moveDialogVisible.value = false;
      fetchWords();
    } catch (e) {
      ElMessage.error(e?.response?.data?.msg || '移动失败');
    } finally {
      moving.value = false;
    }
  };

  const findLocalWordByName = (name) => {
    const target = name.trim().toLowerCase();
    return words.value.find((item) => item.name.trim().toLowerCase() === target);
  };

  const fetchRoot = async () => {
    loading.value = true;
    try {
      const res = await getRoot(rootId);
      root.value = res.data;
    } catch {
      ElMessage.error('获取词根信息失败');
    } finally {
      loading.value = false;
    }
  };

  const fetchWords = async () => {
    wordsLoading.value = true;
    try {
      const res = await getWords({ rootId });
      words.value = res.data;
    } catch {
      words.value = [];
      ElMessage.error('获取单词列表失败');
    } finally {
      await clearWordSelection();
      wordsLoading.value = false;
    }
  };

  const handleWordSelectionChange = (rows) => {
    selectedWords.value = rows;
  };

  const isWordChecked = (word) => selectedWords.value.some((item) => item.id === word.id);

  const toggleWordChecked = (word, checked) => {
    if (checked) {
      if (!isWordChecked(word)) selectedWords.value = [...selectedWords.value, word];
      return;
    }
    selectedWords.value = selectedWords.value.filter((item) => item.id !== word.id);
  };

  const summarizeWords = (items) => {
    const preview = items
      .slice(0, 5)
      .map((item) => `「${item.name}」`)
      .join('、');
    return items.length > 5 ? `${preview} 等 ${items.length} 个单词` : preview;
  };

  const handleBatchDeleteWords = async () => {
    const targets = [...selectedWords.value];
    if (!targets.length) {
      return ElMessage.warning('请先选择要删除的单词');
    }

    try {
      await ElMessageBox.confirm(
        `确定删除选中的 ${targets.length} 个单词（${summarizeWords(targets)}）？关联的例句和复习记录将一并删除。`,
        '确认批量删除',
        { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
      );
    } catch {
      return;
    }

    batchDeleting.value = true;
    try {
      const failures = [];

      for (const word of targets) {
        try {
          await deleteWord(word.id);
        } catch {
          failures.push(word.name || `${word.id}`);
        }
      }

      const successCount = targets.length - failures.length;

      if (successCount && !failures.length) {
        ElMessage.success(`已删除 ${successCount} 个单词`);
      } else if (successCount) {
        ElMessage.warning(`已删除 ${successCount} 个单词，${failures.length} 个删除失败`);
      } else {
        ElMessage.error('批量删除失败，请稍后重试');
      }

      await fetchWords();
    } finally {
      batchDeleting.value = false;
    }
  };

  const openWordDialog = (word = null) => {
    editingWord.value = word;
    wordForm.value = word
      ? {
          name: word.name,
          meaning: word.meaning,
          phonetic: word.phonetic || '',
          remark: word.remark || '',
        }
      : { name: '', meaning: '', phonetic: '', remark: '' };
    wordDialogVisible.value = true;
  };

  const handleSaveWord = async () => {
    if (!wordForm.value.name || !wordForm.value.meaning) {
      return ElMessage.warning('请填写单词和含义');
    }

    if (!editingWord.value) {
      const existingInThisRoot = findLocalWordByName(wordForm.value.name);
      if (existingInThisRoot) {
        return ElMessageBox.confirm(
          `单词「${wordForm.value.name}」已在当前词根中存在，是否前往该单词详情？`,
          '单词已存在',
          {
            confirmButtonText: '前往',
            cancelButtonText: '取消',
            type: 'info',
          }
        )
          .then(() => router.push(`/word/${existingInThisRoot.id}`))
          .catch(() => {});
      }

      try {
        const searchRes = await getWords({ keyword: wordForm.value.name });
        const existingSame = (searchRes.data || []).find(
          (item) => item.name.trim().toLowerCase() === wordForm.value.name.trim().toLowerCase()
        );
        if (existingSame) {
          const hasCurrentRoot = (existingSame.roots || []).some(
            (rootItem) => rootItem.id === Number(rootId)
          );
          if (!hasCurrentRoot) {
            const confirm = await ElMessageBox.confirm(
              `单词「${wordForm.value.name}」已在词库中存在，是否前往详情查看？点击取消则继续添加到当前词根。`,
              '单词已存在',
              {
                confirmButtonText: '前往',
                cancelButtonText: '继续添加',
                type: 'warning',
              }
            )
              .then(() => true)
              .catch(() => false);

            if (confirm) {
              return router.push(`/word/${existingSame.id}`);
            }
          }
        }
      } catch {
        // 忽略搜索失败，继续执行创建逻辑。
      }
    }

    saving.value = true;
    try {
      if (editingWord.value) {
        await updateWord(editingWord.value.id, wordForm.value);
        ElMessage.success('更新成功');
      } else {
        const res = await createWord({ ...wordForm.value, rootId });
        ElMessage.success(res?.msg || '添加成功');
      }
      wordDialogVisible.value = false;
      fetchWords();
    } catch (e) {
      ElMessage.error(e?.response?.data?.msg || '保存失败');
    } finally {
      saving.value = false;
    }
  };

  const handleDeleteWord = async (word) => {
    try {
      await ElMessageBox.confirm(
        `确定删除单词「${word.name}」？关联的例句和复习记录将一并删除。`,
        '确认删除',
        { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
      );
      await deleteWord(word.id);
      ElMessage.success('删除成功');
      fetchWords();
    } catch {
      // 取消
    }
  };

  onMounted(() => {
    fetchRoot();
    fetchWords();
  });
</script>

<style scoped>
  .root-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 16px 0 12px;
  }

  .root-selection-hint {
    color: var(--el-text-color-secondary);
    font-size: 14px;
  }
</style>
