<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { I18N_KEY } from '@/composables/use_i18n.ts';
import { SETTINGS_KEY } from '@/composables/use_settings.ts';
import { SAVE_LOAD_KEY } from '@/composables/use_save_load.ts';
import { use_ui_states } from '@/composables/use_ui_states.ts';
import { use_diagram } from '@/composables/use_diagram.ts';
import { expand_all_pending, import_analysis_eager } from '@/core/analysis.ts';
import { resolve_display, resolve_display_name } from '@/notation-definition.ts';
import { resolve_diagram_equiv } from '@/core/settings.ts';
import { active_FS_variant, FS_variant_label, list_FS_variants } from '@/core/fs_variants.ts';
import { COMPAT_URL, IS_COMPAT } from '@/core/deployment.ts';
import { focus_node_input } from '@/composables/use_focus_tracker.ts';
import { reload_all } from '@/core/user_defined_notation.ts';
import ModalDialog from './ModalDialog.vue';
import NotationSearch from './NotationSearch.vue';

const settings = inject(SETTINGS_KEY)!;
const t = inject(I18N_KEY)!;
const save_load = inject(SAVE_LOAD_KEY)!;
const ui = use_ui_states();
const { notation, root } = save_load;
const { hide, show: show_diagram, dispatch_action } = use_diagram();

const find_input = ref<HTMLInputElement>();
const show_equiv_config = ref(false);
const DISPLAY_MODES = ['plain', 'html', 'latex'] as const;

// 用户记号恢复：页面加载时不自动加载，等用户确认后再执行
const user_scripts_recovered = ref(false);
const has_pending_scripts = computed(
    () => !user_scripts_recovered.value && settings.user_scripts.some((s) => s.enabled),
);

function resume_scripts(): void {
    reload_all(settings.user_scripts);
    user_scripts_recovered.value = true;
    ui.registry_notifier.notify();
}

function disable_all(): void {
    for (const sc of settings.user_scripts) {
        sc.enabled = false;
    }
    settings.user_scripts = [...settings.user_scripts];
    user_scripts_recovered.value = true;
}

interface EquivOption {
    id: string;
    label: string;
}

/** 当前记号可用的展开变体(只列出实际存在的; 自定义变体显示字段名)。 */
const FS_variant_options = computed<string[]>(() => (notation.value ? list_FS_variants(notation.value) : []));
const active_FS_variant_id = computed<string>(() =>
    notation.value ? active_FS_variant(settings, notation.value) : '',
);

function on_FS_variant_change(e: Event) {
    const n = notation.value;
    if (!n) return;
    settings.FS_active = { ...settings.FS_active, [n.id]: (e.target as HTMLSelectElement).value || undefined };
}

const equiv_options = computed<EquivOption[]>(() => {
    const n = notation.value;
    if (!n?.display_equiv) return [];
    return Object.keys(n.display_equiv).map((id) => {
        const spec = n.display_equiv![id];
        return { id, label: resolve_display_name(spec, t) ?? id };
    });
});

function toggle_diagram() {
    settings.show_diagram = !settings.show_diagram;
    if (settings.show_diagram) settings.show_latex = false;
}

function on_show_description_change(e: Event) {
    const checked = (e.target as HTMLInputElement).checked;
    settings.show_description = checked;
    ui.description_visible.value = checked;
}

function handle_expand_all() {
    const n = notation.value;
    const r = root.value;
    if (!n || !r) return;
    expand_all_pending(r, n, active_FS_variant(settings, n));
}

function toggle_latex() {
    settings.show_latex = !settings.show_latex;
    if (settings.show_latex) settings.show_diagram = false;
}

function go_compat() {
    location.href = COMPAT_URL;
}

function toggle_display_mode() {
    const idx = DISPLAY_MODES.indexOf(settings.display_mode);
    settings.display_mode = DISPLAY_MODES[(idx + 1) % DISPLAY_MODES.length];
}

function handle_find() {
    const n = notation.value;
    const r = root.value;
    const val = find_input.value?.value;
    if (!n || !r || !val) return;
    const equiv_name = settings.equiv_active[n.id];
    const display_spec =
        equiv_name && n.display_equiv?.[equiv_name]
            ? resolve_display(n.display_equiv[equiv_name])
            : resolve_display(n.display);
    if (!display_spec.from_display) {
        console.error('import: current notation (or active equivalence) has no from_display; lookup aborted.');
        return;
    }
    try {
        const expr = display_spec.from_display(val);
        const matched = import_analysis_eager(r, [{ expr, analysis: [] }], n, active_FS_variant(settings, n));
        if (matched.length > 0) {
            focus_node_input(matched[0]);
        } else {
            alert(t('import.error'));
        }
    } catch (e) {
        console.error('import: failed to parse "' + val + '":', e);
        alert(t('import.error'));
    }
}

function on_find_input() {
    const n = notation.value;
    const val = find_input.value?.value;
    if (!n || !val) {
        hide();
        return;
    }
    const dc = n.draw_diagram;
    if (!dc || !settings.show_diagram) return;
    const equiv_name = settings.equiv_active[n.id];
    const display_spec =
        equiv_name && n.display_equiv?.[equiv_name]
            ? resolve_display(n.display_equiv[equiv_name])
            : resolve_display(n.display);
    if (!display_spec.from_display) return;
    try {
        const expr = display_spec.from_display(val);
        const el = find_input.value;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        show_diagram(dc, expr, rect.left, 60 + rect.height, resolve_diagram_equiv(settings, n.id), n.id);
    } catch {
        hide();
    }
}

function on_find_focus(e: FocusEvent) {
    const el = e.target as HTMLInputElement;
    const rect = el.getBoundingClientRect();
    const target_scroll = rect.top + window.scrollY - 60;
    window.scrollTo({ top: target_scroll, behavior: 'smooth' });
    on_find_input();
}

function on_find_keydown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
        e.preventDefault();
        handle_find();
    } else if (e.key === 'ArrowUp' && e.ctrlKey) {
        e.preventDefault();
        dispatch_action({ type: 'scroll', direction: 'up', step: 1 });
    } else if (e.key === 'ArrowDown' && e.ctrlKey) {
        e.preventDefault();
        dispatch_action({ type: 'scroll', direction: 'down', step: 1 });
    } else if (e.key === 'ArrowLeft' && e.ctrlKey) {
        e.preventDefault();
        dispatch_action({ type: 'scroll', direction: 'left', step: 1 });
    } else if (e.key === 'ArrowRight' && e.ctrlKey) {
        e.preventDefault();
        dispatch_action({ type: 'scroll', direction: 'right', step: 1 });
    }
}
</script>

<template>
    <div class="settings-box">
        <div class="toolbar">
            <div class="toolbar-row">
                <NotationSearch />
                <label class="find-label">
                    {{ t('find-notation.label') }}
                    <input
                        ref="find_input"
                        type="text"
                        spellcheck="false"
                        @focus="on_find_focus"
                        @input="on_find_input"
                        @keydown="on_find_keydown"
                    />
                    <button @mousedown.prevent="handle_find">{{ t('find-notation.find') }}</button>
                </label>
            </div>
            <div class="toolbar-row">
                <span style="margin-right: 8px">
                    {{ t('display.label') }}
                    <button class="toggle-btn" @mousedown="toggle_display_mode">
                        {{ t('display.' + settings.display_mode) }}
                    </button>
                </span>
                <label v-if="FS_variant_options.length > 0">
                    {{ t('fs-variant.label') }}
                    <select :value="active_FS_variant_id" @mousedown.stop @change="on_FS_variant_change">
                        <option v-for="id in FS_variant_options" :key="id" :value="id">
                            {{ FS_variant_label(id, t) }}
                        </option>
                    </select>
                </label>
                <span v-if="equiv_options.length > 0" style="margin-left: 8px">
                    <label>
                        {{ t('equiv.label') }}
                        <select
                            :value="settings.equiv_active[settings.current_notation_id] ?? ''"
                            @mousedown.stop
                            @change="
                                (e: any) => {
                                    settings.equiv_active = {
                                        ...settings.equiv_active,
                                        [settings.current_notation_id]:
                                            (e.target as HTMLSelectElement).value || undefined,
                                    };
                                }
                            "
                        >
                            <option value="">(None)</option>
                            <option v-for="k in equiv_options" :key="k.id" :value="k.id">
                                {{ k.label }}
                            </option>
                        </select>
                    </label>
                    <label style="margin-left: 8px" v-if="settings.equiv_active[settings.current_notation_id]">
                        <input
                            type="checkbox"
                            :checked="settings.equiv_hide_original[settings.current_notation_id] ?? true"
                            @change="
                                (e: any) => {
                                    settings.equiv_hide_original = {
                                        ...settings.equiv_hide_original,
                                        [settings.current_notation_id]: (e.target as HTMLInputElement).checked,
                                    };
                                }
                            "
                        />
                        {{ t('equiv.hide-original') }}
                    </label>
                    <span style="margin-left: 8px" v-if="equiv_options.length > 0">
                        {{ t('equiv.extra') }}
                        <button class="toggle-btn" @mousedown="show_equiv_config = true">
                            {{ t('equiv.extra-configure') }}
                        </button>
                    </span>
                </span>
                <label>
                    <input type="checkbox" :checked="settings.show_description" @change="on_show_description_change" />
                    {{ t('description.show-default') }}
                </label>
            </div>
            <div class="toolbar-row">
                <label v-if="notation?.draw_diagram">
                    <input type="checkbox" :checked="settings.show_diagram" @change="toggle_diagram" />
                    {{ t('diagram.show') }}
                </label>
                <label>
                    <input type="checkbox" :checked="settings.show_latex" @change="toggle_latex" />
                    {{ t('latex.show') }}
                </label>
            </div>
            <div class="toolbar-row">
                <button class="reset-btn" @mousedown="ui.show_reset.value = true">{{ t('toolbar.reset') }}</button>
                <button @mousedown="save_load.handle_export()">{{ t('toolbar.export') }}</button>
                <button @mousedown="save_load.handle_import()">{{ t('toolbar.import') }}</button>
                <button @mousedown="save_load.save_analysis()">{{ t('toolbar.save') }}</button>
                <button @mousedown="ui.show_hotkeys.value = true">{{ t('toolbar.hotkeys') }}</button>
                <button class="toolbar-btn-tips" @mousedown="ui.show_tips.value = true">{{ t('toolbar.tips') }}</button>
                <button @mousedown="ui.show_color_theme.value = true">{{ t('toolbar.theme') }}</button>
                <button v-if="!IS_COMPAT" @mousedown="go_compat">{{ t('toolbar.compat') }}</button>
                <button class="settings-btn" @mousedown="ui.show_settings.value = true">
                    {{ t('settings.title') }}
                </button>
            </div>
            <div class="toolbar-row">
                <span>{{ t('expand-all.label') }}</span>
                <button @mousedown="handle_expand_all">{{ t('expand-all.expand') }}</button>
            </div>
            <div class="toolbar-row">
                <span>{{ t('user-defined.label') }}</span>
                <template v-if="has_pending_scripts">
                    <button @mousedown="resume_scripts">{{ t('user-defined.resume') }}</button>
                    <button @mousedown="disable_all">{{ t('user-defined.disable-all') }}</button>
                </template>
                <template v-else>
                    <button @mousedown="ui.show_user_defined.value = true">{{ t('user-defined.configure') }}</button>
                </template>
            </div>
        </div>
    </div>
    <ModalDialog :show="show_equiv_config" :title="t('equiv.extra-title')" @close="show_equiv_config = false">
        <div class="equiv-config-list">
            <label v-for="opt in equiv_options" :key="opt.id" class="equiv-config-row">
                <input
                    type="checkbox"
                    :checked="settings.shown_equiv[settings.current_notation_id]?.[opt.id] ?? false"
                    @change="
                        (e: any) => {
                            const checked = (e.target as HTMLInputElement).checked;
                            const current = { ...(settings.shown_equiv[settings.current_notation_id] ?? {}) };
                            current[opt.id] = checked;
                            settings.shown_equiv = {
                                ...settings.shown_equiv,
                                [settings.current_notation_id]: current,
                            };
                        }
                    "
                />
                {{ opt.label }}
            </label>
        </div>
    </ModalDialog>
</template>
<style scoped>
.equiv-config-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 0;
}
.equiv-config-row {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    font-size: 14px;
}

.settings-btn {
    border-color: var(--color-accent) !important;
    color: var(--color-accent);
    font-weight: 600;
}

.settings-btn:hover {
    background: var(--color-accent-bg) !important;
}
</style>
