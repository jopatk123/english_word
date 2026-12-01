import { mount } from '@vue/test-utils';
import { computed, h, inject, provide } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import WordSearchResults from '../WordSearchResults.vue';

const routerPushMock = vi.fn();

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock }),
}));

const globalStubs = {
  SpeakButton: { template: '<span class="speak-button-stub" />' },
  'el-table': {
    name: 'ElTableStub',
    props: ['data'],
    setup(props, { slots }) {
      provide(
        'elTableData',
        computed(() => props.data ?? [])
      );
      return () => h('div', { class: 'el-table-stub' }, slots.default?.());
    },
  },
  'el-table-column': {
    props: ['prop', 'type'],
    setup(props, { slots }) {
      const elTableData = inject(
        'elTableData',
        computed(() => [])
      );
      return () => {
        if (props.type === 'selection') return null;
        return h(
          'div',
          { class: 'el-table-column-stub' },
          elTableData.value.map((row, index) => {
            if (slots.default) {
              return h(
                'div',
                { key: row?.id ?? index, class: 'el-table-row-stub' },
                slots.default({ row })
              );
            }
            if (props.prop) {
              return h('span', { key: row?.id ?? index }, row?.[props.prop]);
            }
            return null;
          })
        );
      };
    },
  },
  'el-link': {
    emits: ['click'],
    template: '<button class="el-link-stub" @click="$emit(\'click\')"><slot /></button>',
  },
  'el-button': {
    emits: ['click'],
    template: '<button class="el-button-stub" @click="$emit(\'click\')"><slot /></button>',
  },
};

describe('WordSearchResults', () => {
  it('无结果时不渲染列表', () => {
    const wrapper = mount(WordSearchResults, {
      props: { words: [] },
      global: { stubs: globalStubs },
    });
    expect(wrapper.find('.search-results').exists()).toBe(false);
  });

  it('点击单词会进入详情页', async () => {
    const wrapper = mount(WordSearchResults, {
      props: {
        words: [
          {
            id: 9,
            name: 'container',
            meaning: '容器',
            roots: [{ id: 3, name: 'tain' }],
          },
        ],
      },
      global: { stubs: globalStubs },
    });

    const wordLink = wrapper
      .findAll('.el-link-stub')
      .find((node) => node.text().includes('container'));
    expect(wordLink).toBeDefined();
    await wordLink.trigger('click');
    expect(routerPushMock).toHaveBeenCalledWith('/word/9');
  });

  it('展示单词熟练度', () => {
    const wrapper = mount(WordSearchResults, {
      props: {
        words: [
          {
            id: 9,
            name: 'container',
            meaning: '容器',
            roots: [],
            review: {
              status: 'learning',
              reviewCount: 2,
              lastReviewedAt: '2026-01-01T00:00:00.000Z',
            },
          },
        ],
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain('学习中');
  });
});
