import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { cycleStudyImage } from '../useStudyWordImages.js';

describe('cycleStudyImage', () => {
  it('单张图时不改变选中项', () => {
    const images = ref([{ id: 'only' }]);
    const selectedId = ref('only');
    cycleStudyImage(images, selectedId, 1);
    expect(selectedId.value).toBe('only');
  });

  it('向右越过末张后回到第一张', () => {
    const images = ref([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const selectedId = ref('c');
    cycleStudyImage(images, selectedId, 1);
    expect(selectedId.value).toBe('a');
  });

  it('向左越过首张后回到最后一张', () => {
    const images = ref([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const selectedId = ref('a');
    cycleStudyImage(images, selectedId, -1);
    expect(selectedId.value).toBe('c');
  });
});
