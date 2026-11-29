<template>
  <section class="word-image-manager">
    <div class="word-image-manager-header">
      <h4>
        记忆图片 <span v-if="loaded">{{ images.length }} / {{ maxImages }}</span>
      </h4>
      <p class="word-image-hint">{{ hintText }}</p>
    </div>

    <div v-if="loading" class="word-image-status" role="status">正在加载图片列表…</div>
    <div v-else-if="listError" class="word-image-actions">
      <span class="word-image-status is-error" role="alert">{{ listError }}</span>
      <el-button @click="loadGallery">重试</el-button>
    </div>
    <template v-else>
      <WordImage
        v-if="selectedId"
        :key="`${selectedId}:${imageNonce}`"
        :word-id="wordId"
        :image-id="selectedId"
        :revision="images[selectedIndex]?.revision"
        :has-image="true"
        :alt="`${wordName} 的第 ${selectedIndex + 1} 张记忆图片`"
      />
      <div v-else class="word-image-empty">还没有记忆图片，上传一张能帮你想起这个单词的图吧。</div>

      <div
        v-if="images.length > 1"
        class="word-image-thumbnails word-image-switcher"
        role="group"
        aria-label="选择要管理的记忆图片"
      >
        <button
          v-for="(image, index) in images"
          :key="`${image.id}:${imageNonce}`"
          type="button"
          :aria-label="`第 ${index + 1} 张记忆图片`"
          :aria-pressed="image.id === selectedId"
          :disabled="Boolean(busy)"
          @click="selectedId = image.id"
        >
          <WordImage
            :word-id="wordId"
            :image-id="image.id"
            :revision="image.revision"
            :has-image="true"
            alt=""
            variant="thumbnail"
          />
        </button>
      </div>

      <div class="word-image-actions">
        <input
          ref="addInput"
          class="word-image-file"
          type="file"
          multiple
          :accept="WORD_IMAGE.ACCEPT"
          @change="handleAdd"
        />
        <input
          ref="replaceInput"
          class="word-image-file"
          type="file"
          :accept="WORD_IMAGE.ACCEPT"
          @change="handleReplace"
        />
        <el-button
          type="primary"
          :loading="busy === 'add'"
          :disabled="Boolean(busy) || remaining === 0"
          @click="addInput?.click()"
        >
          {{ images.length ? '追加图片' : '上传图片' }}
        </el-button>
        <el-button
          v-if="selectedId"
          :loading="busy === 'replace'"
          :disabled="Boolean(busy)"
          @click="replaceInput?.click()"
        >
          替换图片
        </el-button>
        <el-button
          v-if="selectedId"
          :loading="busy === 'download'"
          :disabled="Boolean(busy)"
          @click="handleDownload"
        >
          下载图片
        </el-button>
        <el-button
          v-if="selectedId"
          type="danger"
          :loading="busy === 'remove'"
          :disabled="Boolean(busy)"
          @click="handleRemove"
        >
          删除图片
        </el-button>
      </div>
      <p v-if="remaining === 0" class="word-image-hint word-image-limit">
        已达到图片上限，可替换或删除已有图片。
      </p>
      <ul v-if="failures.length" class="word-image-failures" role="alert">
        <li v-for="(failure, index) in failures" :key="index">{{ failure }}</li>
      </ul>
    </template>
  </section>
</template>

<script setup>
  import { computed, onMounted, ref } from 'vue';
  import { ElMessage, ElMessageBox } from 'element-plus';
  import WordImage from './WordImage.vue';
  import {
    WORD_IMAGE,
    WORD_IMAGE_HINT,
    buildWordImageDownloadName,
  } from '../constants/wordImage.js';
  import { compressWordImageFile } from '../utils/wordImageCompress.js';
  import { invalidateWordImageCache } from '../utils/wordImageCache.js';
  import { readApiErrorMessage } from '../composables/useWordImage.js';
  import {
    appendWordImages,
    deleteWordImage,
    getWordImageBlob,
    getWordImages,
    replaceWordImage,
  } from '../api/index.js';

  const props = defineProps({
    wordId: { type: [Number, String], required: true },
    wordName: { type: String, default: '' },
  });
  const emit = defineEmits(['update:images']);

  const hintText = `可一次选多张。推荐分辨率：${WORD_IMAGE_HINT.recommended}，也可使用 ${WORD_IMAGE_HINT.square}。最短边不少于 ${WORD_IMAGE_HINT.minShortSide} 像素，最长边会缩至 ${WORD_IMAGE_HINT.maxLongSide} 像素以内，宽高比 1:2 到 2:1。程序会自动压缩到 ${WORD_IMAGE_HINT.maxBytesKB}KB 以内。支持 JPEG / PNG / WebP，原始文件不超过 ${WORD_IMAGE_HINT.maxOriginalMB}MB。`;

  const addInput = ref(null);
  const replaceInput = ref(null);
  const busy = ref('');
  const loading = ref(true);
  const loaded = ref(false);
  const listError = ref('');
  const images = ref([]);
  const maxImages = ref(WORD_IMAGE.MAX_PER_WORD);
  const selectedId = ref();
  const failures = ref([]);
  const imageNonce = ref(0);
  const selectedIndex = computed(() => images.value.findIndex(({ id }) => id === selectedId.value));
  const remaining = computed(() => maxImages.value - images.value.length);

  function applyGallery(data, preferredId = selectedId.value) {
    const oldIndex = selectedIndex.value;
    images.value = data.images;
    maxImages.value = data.maxImages;
    selectedId.value =
      data.images.find(({ id }) => id === preferredId)?.id ??
      data.images[Math.max(0, Math.min(oldIndex, data.images.length - 1))]?.id;
    emit('update:images', data.imageCount);
  }

  async function loadGallery() {
    loading.value = true;
    listError.value = '';
    try {
      const { data } = await getWordImages(props.wordId);
      applyGallery(data);
      loaded.value = true;
    } catch (err) {
      listError.value = await readApiErrorMessage(err, '加载图片列表失败');
    } finally {
      loading.value = false;
    }
  }

  onMounted(loadGallery);

  function pickedFiles(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    return files;
  }

  async function handleAdd(event) {
    const files = pickedFiles(event);
    if (!files.length || busy.value) return;
    failures.value = [];
    if (files.length > remaining.value) {
      ElMessage.warning(`还可以添加 ${remaining.value} 张图片，请重新选择`);
      return;
    }

    busy.value = 'add';
    try {
      const prepared = [];
      for (const file of files) {
        try {
          const compressed = await compressWordImageFile(file);
          prepared.push({ name: file.name, file: compressed });
        } catch (err) {
          failures.value.push(`${file.name}：${err.message}`);
        }
      }
      if (!prepared.length) return;

      const random = crypto.getRandomValues(new Uint8Array(16));
      const key = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
      const upload = () =>
        appendWordImages(
          props.wordId,
          prepared.map(({ file }) => file),
          key
        );
      let response;
      try {
        response = await upload();
      } catch (err) {
        if (err.response || err.code === 'ERR_CANCELED') throw err;
        response = await upload();
      }

      const { data } = response;
      const saved = data.results.filter(({ status }) => status === 'created');
      for (const result of data.results) {
        if (result.status === 'failed') {
          failures.value.push(`${prepared[result.index].name}：${result.error.message}`);
        }
      }
      invalidateWordImageCache(props.wordId);
      applyGallery(data, saved[0]?.image.id);
      if (saved.length) ElMessage.success(`已添加 ${saved.length} 张图片`);
    } catch (err) {
      ElMessage.error(await readApiErrorMessage(err, '上传图片失败'));
      // If the response was lost, refresh before the user decides what to upload again.
      if (!err.response) await loadGallery();
    } finally {
      busy.value = '';
    }
  }

  async function handleReplace(event) {
    const [file] = pickedFiles(event);
    if (!file || !selectedId.value || busy.value) return;
    busy.value = 'replace';
    failures.value = [];
    try {
      const compressed = await compressWordImageFile(file);
      const { data } = await replaceWordImage(props.wordId, selectedId.value, compressed);
      invalidateWordImageCache(props.wordId);
      imageNonce.value += 1;
      applyGallery(data);
      ElMessage.success('记忆图片已替换');
    } catch (err) {
      ElMessage.error(await readApiErrorMessage(err, '替换记忆图片失败'));
      if (err.response?.status === 404) await loadGallery();
    } finally {
      busy.value = '';
    }
  }

  async function handleDownload() {
    if (!selectedId.value || busy.value) return;
    busy.value = 'download';
    try {
      const blob = await getWordImageBlob(props.wordId, {
        imageId: selectedId.value,
        download: true,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildWordImageDownloadName(props.wordName, selectedIndex.value + 1);
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      ElMessage.error(await readApiErrorMessage(err, '下载记忆图片失败'));
    } finally {
      busy.value = '';
    }
  }

  async function handleRemove() {
    if (!selectedId.value || busy.value) return;
    busy.value = 'remove';
    try {
      try {
        await ElMessageBox.confirm(
          `确定删除第 ${selectedIndex.value + 1} 张记忆图片？`,
          '确认删除',
          {
            type: 'warning',
            confirmButtonText: '删除',
            cancelButtonText: '取消',
          }
        );
      } catch {
        return;
      }
      const { data } = await deleteWordImage(props.wordId, selectedId.value);
      invalidateWordImageCache(props.wordId);
      applyGallery(data);
      ElMessage.success('记忆图片已删除');
    } catch (err) {
      ElMessage.error(await readApiErrorMessage(err, '删除记忆图片失败'));
      if (err.response?.status === 404) await loadGallery();
    } finally {
      busy.value = '';
    }
  }
</script>
