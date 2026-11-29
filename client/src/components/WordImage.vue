<template>
  <div
    v-if="hasImage"
    class="word-image-frame"
    :class="[variantClass, { 'has-gallery': imageCount > 1 }]"
  >
    <div v-if="showStatus" class="word-image-status" :class="{ 'is-error': loadError }">
      {{ loadError || '正在加载记忆图片…' }}
    </div>
    <div v-else-if="variant === 'study'" class="word-image-stage">
      <img
        v-if="objectUrl"
        :src="objectUrl"
        :alt="alt"
        class="word-memory-image"
        draggable="false"
      />
    </div>
    <img
      v-else-if="objectUrl"
      :src="objectUrl"
      :alt="alt"
      class="word-memory-image"
      draggable="false"
    />
    <div v-if="images.length" class="word-image-switcher" role="group" aria-label="切换助记图片">
      <button
        v-for="(image, index) in images"
        :key="image.id ?? `image-${index}`"
        type="button"
        :aria-label="`第 ${index + 1} 张，共 ${images.length} 张助记图片`"
        :aria-pressed="image.id === selectedId"
        @click.stop="selectedId = image.id"
      />
    </div>
  </div>
</template>

<script setup>
  import { computed } from 'vue';
  import { useWordImage } from '../composables/useWordImage.js';
  import { useStudyWordImages } from '../composables/useStudyWordImages.js';

  const props = defineProps({
    wordId: { type: [Number, String], required: true },
    imageId: { type: String, default: undefined },
    revision: { type: String, default: undefined },
    imageCount: { type: Number, default: 0 },
    hasImage: { type: Boolean, default: false },
    alt: { type: String, default: '单词记忆图片' },
    variant: { type: String, default: 'card' },
  });

  const { images, selectedId, loading: loadingGallery } = useStudyWordImages(props);
  const { objectUrl, loading, loadError } = useWordImage(
    () => props.wordId,
    () => props.hasImage && !loadingGallery.value,
    () => selectedId.value ?? props.imageId,
    () => images.value.find(({ id }) => id === selectedId.value)?.revision ?? props.revision
  );

  const showStatus = computed(
    () => !objectUrl.value && (loading.value || loadingGallery.value || Boolean(loadError.value))
  );

  const variantClass = computed(
    () =>
      ({
        study: 'is-study',
        thumbnail: 'is-thumbnail',
      })[props.variant] || 'is-detail'
  );
</script>
