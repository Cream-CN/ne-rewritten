<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { I18N_KEY } from '@/composables/use_i18n.ts';
import { SETTINGS_KEY } from '@/composables/use_settings.ts';
import { use_ui_states } from '@/composables/use_ui_states.ts';
import { resolve_name } from '@/notation-definition.ts';
import {
    get_category,
    get_category_ancestors,
    get_init_variant_meta,
    get_notation,
    list_notations,
} from '@/core/registry.ts';
import { search_notations, type SearchableNotation } from '@/core/notation_search.ts';

interface SearchItem extends SearchableNotation {
    display_name: string;
    alt_name: string;
    is_hidden: boolean;
}

const props = defineProps<{
    label?: string;
    placeholder?: string;
}>();

const t = inject(I18N_KEY)!;
const settings = inject(SETTINGS_KEY)!;
const ui = use_ui_states();

const query = ref('');
const open = ref(false);
const active = ref(0);
const root_ref = ref<HTMLElement | null>(null);
const input_ref = ref<HTMLInputElement | null>(null);

const items = computed<SearchItem[]>(() => {
    ui.registry_notifier.listen();
    return list_notations().map((n) => {
        const meta = get_init_variant_meta(n.id);
        const base = meta ? (get_notation(meta.base_id) ?? n) : n;
        const full_name = resolve_name(base.name, t) ?? base.id;
        const simple_name = resolve_name(base.simple_name, t) ?? '';
        let display_name = settings.notation_name_mode === 'simple' && simple_name ? simple_name : full_name;
        if (meta) display_name += ' (variant ' + meta.seq + ')';

        const category_ids = base.category_id ? get_category_ancestors(base.category_id) : [];
        const category_path = category_ids
            .map((id) => {
                const cat = get_category(id);
                if (!cat) return id;
                return resolve_name(cat.simple_name, t) ?? resolve_name(cat.name, t) ?? id;
            })
            .join(' / ');
        const extra_terms = category_ids
            .flatMap((id) => {
                const cat = get_category(id);
                return cat ? [id, resolve_name(cat.name, t) ?? '', resolve_name(cat.simple_name, t) ?? ''] : [id];
            })
            .join(' ');

        return {
            id: n.id,
            name: full_name,
            simple_name,
            category_path,
            extra_terms,
            display_name,
            alt_name: simple_name && simple_name !== full_name ? full_name : simple_name,
            is_hidden: settings.hidden_notations.includes(n.id),
        };
    });
});

const results = computed(() => search_notations(query.value, items.value));
const visible_results = computed(() => results.value.slice(0, 50));
const has_query = computed(() => query.value.trim().length > 0);

watch(query, () => {
    active.value = 0;
    open.value = has_query.value;
});

watch(visible_results, (list) => {
    if (active.value >= list.length) active.value = Math.max(list.length - 1, 0);
});

function select(id: string) {
    settings.current_notation_id = id;
    query.value = '';
    open.value = false;
    active.value = 0;
    input_ref.value?.blur();
}

function move(delta: number) {
    const len = visible_results.value.length;
    if (len === 0) return;
    open.value = true;
    active.value = (active.value + delta + len) % len;
}

function on_keydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        move(1);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        move(-1);
    } else if (e.key === 'Enter') {
        const item = visible_results.value[active.value];
        if (item) {
            e.preventDefault();
            select(item.id);
        }
    } else if (e.key === 'Escape') {
        if (open.value) {
            e.preventDefault();
            open.value = false;
        }
    }
}

function clear() {
    query.value = '';
    open.value = false;
    input_ref.value?.focus();
}

function on_focus() {
    if (has_query.value) open.value = true;
}

function on_document_mousedown(e: MouseEvent) {
    if (!open.value) return;
    const root = root_ref.value;
    if (root && e.target instanceof Node && root.contains(e.target)) return;
    open.value = false;
}

onMounted(() => document.addEventListener('mousedown', on_document_mousedown));
onUnmounted(() => document.removeEventListener('mousedown', on_document_mousedown));
</script>

<template>
    <div ref="root_ref" class="notation-search">
        <span class="notation-search-label">{{ props.label ?? t('notation-search.label') }}</span>
        <div class="notation-search-box">
            <input
                ref="input_ref"
                v-model="query"
                type="text"
                spellcheck="false"
                :placeholder="props.placeholder ?? t('notation-search.placeholder')"
                :aria-label="props.label ?? t('notation-search.label')"
                @focus="on_focus"
                @keydown="on_keydown"
            />
            <button
                v-if="query"
                type="button"
                class="notation-search-clear"
                :title="t('notation-search.clear')"
                :aria-label="t('notation-search.clear')"
                @mousedown.prevent="clear"
            >
                ×
            </button>
        </div>
        <div v-if="open && has_query" class="notation-search-dropdown" role="listbox">
            <div v-if="visible_results.length === 0" class="notation-search-empty">
                {{ t('notation-search.no-match') }}
            </div>
            <template v-else>
                <button
                    v-for="(item, i) in visible_results"
                    :key="item.id"
                    type="button"
                    class="notation-search-item"
                    :class="{
                        'notation-search-item--active': i === active,
                        'notation-search-item--current': item.id === settings.current_notation_id,
                    }"
                    role="option"
                    :aria-selected="i === active"
                    @mousedown.prevent="select(item.id)"
                    @mouseenter="active = i"
                >
                    <span class="ns-main">
                        <span class="ns-name">{{ item.display_name }}</span>
                        <span v-if="item.alt_name && item.alt_name !== item.display_name" class="ns-alt">
                            {{ item.alt_name }}
                        </span>
                        <span v-if="item.is_hidden" class="ns-badge">{{ t('notation-search.hidden') }}</span>
                    </span>
                    <span class="ns-meta">
                        <span class="ns-id">{{ item.id }}</span>
                        <span v-if="item.category_path" class="ns-category">{{ item.category_path }}</span>
                    </span>
                </button>
                <div class="notation-search-footer">
                    <span>{{ t('notation-search.count', { n: String(results.length) }) }}</span>
                    <span>{{ t('notation-search.hint') }}</span>
                </div>
            </template>
        </div>
    </div>
</template>

<style scoped>
.notation-search {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
}

.notation-search-label {
    white-space: nowrap;
}

.notation-search-box {
    position: relative;
    display: inline-flex;
    align-items: center;
}

.toolbar .notation-search-box input[type='text'] {
    width: 190px;
    padding-right: 22px;
}

.toolbar .notation-search-clear {
    position: absolute;
    right: 3px;
    top: 50%;
    transform: translateY(-50%);
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--color-text-muted);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    min-width: 0;
}

.toolbar .notation-search-clear:hover {
    color: var(--color-text);
    background: var(--color-bg-hover);
}

.notation-search-dropdown {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 10001;
    min-width: 340px;
    max-width: min(560px, 90vw);
    max-height: 360px;
    overflow-y: auto;
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: 6px;
    box-shadow: 0 4px 12px var(--color-shadow);
    text-align: left;
}

.notation-search-empty {
    padding: 10px 12px;
    color: var(--color-text-secondary);
    font-size: 13px;
}

.toolbar .notation-search-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    min-width: 0;
    height: auto;
    padding: 6px 10px;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
    font-family: inherit;
    font-size: 14px;
    text-align: left;
}

.toolbar .notation-search-item:hover,
.toolbar .notation-search-item--active {
    background: var(--color-bg-hover);
}

.notation-search-item--current .ns-name {
    color: var(--color-primary-active);
    font-weight: 600;
}

.ns-main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    line-height: 1.3;
}

.ns-alt {
    color: var(--color-text-secondary);
    font-size: 12px;
}

.ns-badge {
    padding: 0 4px;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    color: var(--color-text-secondary);
    font-size: 11px;
}

.ns-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    color: var(--color-text-muted);
    font-size: 11px;
}

.ns-id {
    font-family: monospace;
}

.ns-category {
    overflow: hidden;
    max-width: 100%;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.notation-search-footer {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 10px;
    border-top: 1px solid var(--color-border-subtle);
    color: var(--color-text-muted);
    font-size: 11px;
}
</style>
