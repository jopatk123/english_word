<template>
  <div v-if="words.length" class="search-results has-mobile-cards">
    <h3>{{ title }}</h3>
    <div class="table-scroll">
      <el-table :data="words" stripe>
        <el-table-column prop="name" label="单词" min-width="120">
          <template #default="{ row }">
            <div class="cell-with-speak">
              <el-link type="primary" @click="goToWordDetail(row.id)">
                {{ row.name }}
              </el-link>
              <SpeakButton :text="row.name" />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="熟练度" min-width="140">
          <template #default="{ row }">
            <WordMasteryBadge :review="row.review" variant="tag" show-due />
          </template>
        </el-table-column>
        <el-table-column prop="meaning" label="含义" min-width="150" />
        <el-table-column label="所属词根" min-width="120">
          <template #default="{ row }">
            <template v-for="(root, idx) in row.roots || []" :key="root.id">
              <el-link type="primary" @click="goToRootDetail(root.id)">
                {{ root.name }}
              </el-link>
              <span v-if="idx < row.roots.length - 1">、</span>
            </template>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="80">
          <template #default="{ row }">
            <el-button link type="primary" @click="goToWordDetail(row.id)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <div class="mobile-card-list">
      <article v-for="row in words" :key="row.id" class="data-card-item">
        <div class="data-card-body">
          <div class="data-card-title">
            <el-link type="primary" @click="goToWordDetail(row.id)">{{ row.name }}</el-link>
            <SpeakButton :text="row.name" />
            <WordMasteryBadge :review="row.review" variant="tag" show-due />
          </div>
          <div class="data-card-meta">{{ row.meaning }}</div>
          <div class="data-card-meta">
            <template v-for="(root, idx) in row.roots || []" :key="root.id">
              <el-link type="primary" @click="goToRootDetail(root.id)">{{ root.name }}</el-link>
              <span v-if="idx < row.roots.length - 1">、</span>
            </template>
          </div>
          <div class="data-card-actions">
            <el-button link type="primary" @click="goToWordDetail(row.id)">详情</el-button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup>
  import { useRouter } from 'vue-router';
  import SpeakButton from './SpeakButton.vue';
  import WordMasteryBadge from './WordMasteryBadge.vue';

  defineProps({
    words: {
      type: Array,
      default: () => [],
    },
    title: {
      type: String,
      default: '单词搜索结果',
    },
  });

  const router = useRouter();

  const goToWordDetail = (wordId) => {
    router.push(`/word/${wordId}`);
  };

  const goToRootDetail = (rootId) => {
    router.push(`/root/${rootId}`);
  };
</script>
