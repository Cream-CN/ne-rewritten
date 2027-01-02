<script setup lang="ts">
import { computed, inject, ref, watch, watchEffect } from 'vue';
import { I18N_KEY } from '@/composables/use_i18n.ts';
import { SETTINGS_KEY } from '@/composables/use_settings.ts';
import { use_ui_states } from '@/composables/use_ui_states.ts';
import { resolve_display, resolve_display_name, resolve_name, type NotationDefinition } from '@/notation-definition.ts';
import { get_init_variant_meta, get_notation } from '@/core/registry.ts';
import { active_FS_variant, FS_variant_label, list_FS_variants, resolve_FS } from '@/core/fs_variants.ts';
import NotationSearch from '@/components/NotationSearch.vue';
import RenderLatex from '@/components/RenderLatex.vue';
import SiteFooter from '@/components/SiteFooter.vue';

const props = defineProps<{ initial_notation_id?: string }>();

const settings = inject(SETTINGS_KEY)!;
const t = inject(I18N_KEY)!;
const ui = use_ui_states();

watchEffect(() => {
    document.title = t('traditional.title');
});

if (props.initial_notation_id && get_notation(props.initial_notation_id)) {
    settings.current_notation_id = props.initial_notation_id;
}

const notation = computed<NotationDefinition<unknown> | undefined>(() => {
    ui.registry_notifier.listen();
    return get_notation(settings.current_notation_id);
});

const current_label = computed(() => {
    const n = notation.value;
    if (!n) return settings.current_notation_id;
    const meta = get_init_variant_meta(n.id);
    const base = meta ? (get_notation(meta.base_id) ?? n) : n;
    const spec = settings.notation_name_mode === 'simple' && base.simple_name ? base.simple_name : base.name;
    const label = resolve_name(spec, t) ?? base.id;
    return meta ? label + ' (variant ' + meta.seq + ')' : label;
});

interface EquivOption {
    id: string;
    label: string;
}

const equiv_options = computed<EquivOption[]>(() => {
    const n = notation.value;
    if (!n?.display_equiv) return [];
    return Object.keys(n.display_equiv).map((id) => {
        const spec = n.display_equiv![id];
        return { id, label: resolve_display_name(spec, t) ?? id };
    });
});

const equiv_id = computed(() => {
    const n = notation.value;
    if (!n?.display_equiv) return '';
    const chosen = settings.equiv_active[n.id];
    return chosen && n.display_equiv[chosen] ? chosen : '';
});

function on_equiv_change(e: Event) {
    const n = notation.value;
    if (!n) return;
    settings.equiv_active = {
        ...settings.equiv_active,
        [n.id]: (e.target as HTMLSelectElement).value || undefined,
    };
}

const variant_options = computed<string[]>(() => (notation.value ? list_FS_variants(notation.value) : []));
const active_variant_id = computed(() => (notation.value ? active_FS_variant(settings, notation.value) : ''));

function on_variant_change(e: Event) {
    const n = notation.value;
    if (!n) return;
    settings.FS_active = {
        ...settings.FS_active,
        [n.id]: (e.target as HTMLSelectElement).value || undefined,
    };
}

const display_spec = computed(() => {
    const n = notation.value;
    if (!n) return null;
    const id = equiv_id.value;
    if (id && n.display_equiv?.[id]) return resolve_display(n.display_equiv[id]);
    return resolve_display(n.display);
});

const input_text = ref('');
const fs_index = ref(1);

type ExpandResult =
    { kind: 'empty' } | { kind: 'ok'; plain: string; html: string; latex: string } | { kind: 'error'; message: string };

const result = ref<ExpandResult>({ kind: 'empty' });
const display_mode = computed(() => settings.display_mode);

function default_input(): string {
    const n = notation.value;
    const spec = display_spec.value;
    if (!n || !spec) return '';
    try {
        return spec.plain(n.init()[0]);
    } catch {
        return '';
    }
}

function reset_for_notation() {
    input_text.value = default_input();
    fs_index.value = 1;
    result.value = { kind: 'empty' };
}

reset_for_notation();

watch(
    () => settings.current_notation_id,
    () => {
        reset_for_notation();
        const url = new URL(window.location.href);
        url.searchParams.set('notation', settings.current_notation_id);
        window.history.replaceState(null, '', url.toString());
    },
);

watch(equiv_id, () => {
    reset_for_notation();
});

function do_expand() {
    const n = notation.value;
    const spec = display_spec.value;
    if (!n || !spec) {
        result.value = { kind: 'error', message: t('traditional.error-no-notation') };
        return;
    }
    if (!spec.from_display) {
        result.value = {
            kind: 'error',
            message: t('expand.error-no-from-display', { name: current_label.value }),
        };
        return;
    }

    let expr: unknown;
    try {
        expr = spec.from_display(input_text.value);
    } catch (e) {
        console.error('traditional expander: failed to parse input:', e);
        result.value = { kind: 'error', message: t('expand.error-parse') };
        return;
    }

    const raw_index = Number(fs_index.value);
    const index = Number.isFinite(raw_index) ? Math.max(0, Math.floor(raw_index)) : 0;
    fs_index.value = index;

    try {
        const fs = resolve_FS(n, active_variant_id.value);
        const expanded = fs(expr, index);
        result.value = {
            kind: 'ok',
            plain: spec.plain(expanded),
            html: spec.html(expanded),
            latex: spec.latex(expanded),
        };
    } catch (e) {
        console.error('traditional expander: FS computation failed:', e);
        result.value = { kind: 'error', message: t('expand.error-fs') };
    }
}

const description_lines = computed<string[]>(() => {
    const d = notation.value?.description;
    if (!d) return [];
    const list = Array.isArray(d) ? d : [d];
    return list.map((item) => resolve_name(item, t)).filter((item): item is string => !!item);
});
</script>

<template>
    <div class="traditional-page">
        <header class="traditional-header">
            <h1 class="traditional-title">{{ t('traditional.title') }}</h1>
            <span class="traditional-sep">|</span>
            <span class="traditional-current"> {{ t('traditional.current-notation') }}{{ current_label }} </span>
        </header>

        <div class="traditional-search toolbar">
            <NotationSearch :label="t('traditional.search-label')" :placeholder="t('notation-search.placeholder')" />
        </div>

        <main class="traditional-panel">
            <textarea
                v-model="input_text"
                class="traditional-input"
                rows="4"
                spellcheck="false"
                :placeholder="t('traditional.input-placeholder')"
                :aria-label="t('traditional.input-placeholder')"
            ></textarea>

            <div class="traditional-controls">
                <button type="button" class="traditional-expand-btn" @mousedown.prevent="do_expand">
                    {{ t('traditional.expand') }}
                </button>
                <label class="traditional-field">
                    <span>{{ t('traditional.expand-count') }}</span>
                    <input v-model.number="fs_index" type="number" min="0" step="1" />
                </label>
                <label v-if="equiv_options.length > 0" class="traditional-field">
                    <span>{{ t('equiv.label') }}</span>
                    <select :value="equiv_id" @change="on_equiv_change">
                        <option value="">(None)</option>
                        <option v-for="opt in equiv_options" :key="opt.id" :value="opt.id">
                            {{ opt.label }}
                        </option>
                    </select>
                </label>
                <label v-if="variant_options.length > 0" class="traditional-field">
                    <span>{{ t('fs-variant.label') }}</span>
                    <select :value="active_variant_id" @change="on_variant_change">
                        <option v-for="id in variant_options" :key="id" :value="id">
                            {{ FS_variant_label(id, t) }}
                        </option>
                    </select>
                </label>
            </div>

            <div class="traditional-output-label">{{ t('traditional.output') }}</div>
            <div
                class="traditional-output"
                :class="{ 'traditional-output--error': result.kind === 'error' }"
                role="status"
                aria-live="polite"
            >
                <template v-if="result.kind === 'empty'">
                    <span class="traditional-placeholder">{{ t('traditional.output-placeholder') }}</span>
                </template>
                <template v-else-if="result.kind === 'error'">{{ result.message }}</template>
                <template v-else>
                    <RenderLatex v-if="display_mode === 'latex'" :latex="result.latex" />
                    <span v-else-if="display_mode === 'html'" v-html="result.html"></span>
                    <span v-else class="traditional-plain">{{ result.plain }}</span>
                </template>
            </div>
        </main>

        <section class="traditional-description">
            <h2 class="traditional-description-title">{{ t('traditional.description') }}</h2>
            <div v-if="description_lines.length > 0" class="traditional-description-body">
                <div v-for="(line, i) in description_lines" :key="i">{{ line }}</div>
            </div>
            <div v-else class="traditional-placeholder">{{ t('traditional.no-description') }}</div>
        </section>

        <SiteFooter />
    </div>
</template>

<style scoped>
.traditional-page {
    max-width: 960px;
    margin: 0 auto;
    padding: 8px 4px 0;
}

.traditional-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 4px 0 10px;
    border-bottom: 2px solid var(--color-border);
}

.traditional-title {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
    color: var(--color-text);
}

.traditional-sep {
    color: var(--color-text-muted);
}

.traditional-current {
    font-size: 16px;
    color: var(--color-text);
}

.traditional-search {
    margin: 12px 0;
}

.traditional-search :deep(.notation-search-box input[type='text']) {
    width: 320px;
}

.traditional-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border: 2px solid var(--color-border-light);
    border-radius: 8px;
    background: var(--color-bg);
}

.traditional-input {
    width: 100%;
    box-sizing: border-box;
    min-height: 76px;
    padding: 6px 8px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg);
    color: var(--color-text);
    font-family: inherit;
    font-size: 15px;
    line-height: 1.5;
    resize: vertical;
}

.traditional-input:focus {
    outline: none;
    border-color: #7af;
    box-shadow: 0 0 0 2px rgba(100, 160, 255, 0.25);
}

.traditional-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 16px;
}

.traditional-expand-btn {
    padding: 3px 16px;
    height: 26px;
    border: 1px solid var(--color-accent);
    border-radius: 5px;
    background: var(--color-accent-bg);
    color: var(--color-accent-active);
    cursor: pointer;
    font-family: inherit;
    font-size: 14px;
    font-weight: 600;
}

.traditional-expand-btn:hover {
    background: var(--color-accent-hover);
    color: var(--color-bg);
}

.traditional-field {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 14px;
}

.traditional-field input[type='number'],
.traditional-field select {
    padding: 2px 6px;
    height: 24px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg-secondary);
    color: var(--color-text);
    font-family: inherit;
    font-size: 13px;
    box-sizing: border-box;
}

.traditional-field input[type='number'] {
    width: 76px;
}

.traditional-output-label {
    margin-top: 2px;
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-secondary);
}

.traditional-output {
    min-height: 72px;
    padding: 8px 10px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg-secondary);
    color: var(--color-text);
    font-size: 16px;
    line-height: 1.6;
    word-break: break-word;
    overflow-wrap: anywhere;
}

.traditional-output :deep(.katex) {
    font-size: 1.1em;
}

.traditional-output--error {
    border-color: var(--color-danger);
    color: var(--color-danger);
}

.traditional-plain {
    white-space: pre-wrap;
}

.traditional-placeholder {
    color: var(--color-text-muted);
    font-size: 13px;
}

.traditional-description {
    margin-top: 16px;
    padding: 10px 12px;
    border: 1px solid var(--color-border-subtle);
    border-radius: 8px;
    background: var(--color-bg-secondary);
}

.traditional-description-title {
    margin: 0 0 6px;
    font-size: 15px;
    font-weight: 600;
    color: var(--color-text);
}

.traditional-description-body {
    color: var(--color-text-secondary);
    font-size: 13px;
    line-height: 1.6;
}
</style>
