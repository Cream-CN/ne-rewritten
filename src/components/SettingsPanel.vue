<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { I18N_KEY } from '@/composables/use_i18n.ts';
import { SETTINGS_KEY } from '@/composables/use_settings.ts';
import { SAVE_LOAD_KEY } from '@/composables/use_save_load.ts';
import { use_ui_states } from '@/composables/use_ui_states.ts';
import { resolve_display_name } from '@/notation-definition.ts';
import { COMPAT_URL, IS_COMPAT } from '@/core/deployment.ts';
import ModalDialog from './ModalDialog.vue';
import DiagramSettingsPanel from './DiagramSettingsPanel.vue';

const t = inject(I18N_KEY)!;
const settings = inject(SETTINGS_KEY)!;
const save_load = inject(SAVE_LOAD_KEY)!;
const ui = use_ui_states();
const { notation } = save_load;

const font_options = ['DEFAULT', 'Comic Sans MS', 'Consolas', 'Microsoft YaHei UI'];
const DISPLAY_MODES = ['plain', 'html', 'latex'] as const;
const active_tab = ref<'display' | 'danger'>('display');
const has_diagram_settings = computed(() => (notation.value?.draw_diagram?.settings?.length ?? 0) > 0);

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

const tier_name = computed(() => {
    const ti = settings.tier;
    const key = 'tier.' + ti;
    const label = t(key);
    if (label !== key) return label;
    return ti + '-fold expansion';
});

/** 弹窗基本列的当前取值说明: 实际列出的是 0..max_popup_fs 各项。 */
const popup_fs_range = computed(() => '0-' + settings.max_popup_fs);

function on_diagram_use_equiv_change(e: Event) {
    settings.diagram_use_equiv = (e.target as HTMLInputElement).checked;
}

function on_diagram_equiv_change(e: Event) {
    settings.diagram_equiv = {
        ...settings.diagram_equiv,
        [settings.current_notation_id]: (e.target as HTMLSelectElement).value || undefined,
    };
}

function open_diagram_settings() {
    ui.show_settings.value = false;
    ui.show_diagram_settings.value = true;
}

function open_latex_settings() {
    ui.show_settings.value = false;
    ui.show_latex_analysis.value = true;
}

function open_config_display() {
    ui.set_config_mode(true);
    ui.show_settings.value = false;
}

function toggle_display_mode() {
    const idx = DISPLAY_MODES.indexOf(settings.display_mode);
    settings.display_mode = DISPLAY_MODES[(idx + 1) % DISPLAY_MODES.length];
}

function toggle_latex() {
    settings.show_latex = !settings.show_latex;
    if (settings.show_latex) settings.show_diagram = false;
}

function open_color_theme() {
    ui.show_settings.value = false;
    ui.show_color_theme.value = true;
}

function go_compat() {
    location.href = COMPAT_URL;
}

function open_reset() {
    ui.show_settings.value = false;
    ui.show_reset.value = true;
}
</script>

<template>
    <ModalDialog
        :show="ui.show_settings.value"
        :title="t('settings.title')"
        wide
        @close="ui.show_settings.value = false"
    >
        <div class="sp-tabs" role="tablist">
            <button
                type="button"
                class="sp-tab"
                :class="{ 'sp-tab--active': active_tab === 'display' }"
                role="tab"
                :aria-selected="active_tab === 'display'"
                @mousedown.prevent="active_tab = 'display'"
            >
                {{ t('settings-panel.tab-display') }}
            </button>
            <button
                type="button"
                class="sp-tab sp-tab--danger"
                :class="{ 'sp-tab--active': active_tab === 'danger' }"
                role="tab"
                :aria-selected="active_tab === 'danger'"
                @mousedown.prevent="active_tab = 'danger'"
            >
                {{ t('settings-panel.tab-danger') }}
            </button>
        </div>
        <div v-if="active_tab === 'display'" class="sp-sections">
            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-notation') }}</h3>
                <div class="sp-row">
                    <span class="sp-label">{{ t('notation-name.mode-label') }}</span>
                    <button
                        class="sp-btn"
                        @mousedown="
                            settings.notation_name_mode = settings.notation_name_mode === 'full' ? 'simple' : 'full'
                        "
                    >
                        {{ t('notation-name.' + settings.notation_name_mode) }}
                    </button>
                </div>
                <div class="sp-row">
                    <span class="sp-label">{{ t('nav-mode.label') }}</span>
                    <button
                        class="sp-btn"
                        @mousedown="settings.nav_mode = settings.nav_mode === 'grouped' ? 'flat' : 'grouped'"
                    >
                        {{ t('nav-mode.' + settings.nav_mode) }}
                    </button>
                </div>
                <div class="sp-row">
                    <span class="sp-label">{{ t('config-display.label') }}</span>
                    <button class="sp-btn" @mousedown="open_config_display">
                        {{ t('config-display.configure') }}
                    </button>
                </div>
            </section>

            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-expand') }}</h3>
                <div class="sp-row">
                    <span class="sp-label">{{ t('tier.label') }}</span>
                    <span class="sp-stepper">
                        <button class="sp-step-btn" @mousedown="settings.tier = Math.max(settings.tier - 1, 0)">
                            −
                        </button>
                        <span class="sp-step-value">{{ tier_name }}</span>
                        <button class="sp-step-btn" @mousedown="settings.tier = settings.tier + 1">+</button>
                    </span>
                </div>
                <div class="sp-row">
                    <span class="sp-label">{{ t('popup-fs.label') }}</span>
                    <span class="sp-stepper">
                        <button
                            class="sp-step-btn"
                            @mousedown="settings.max_popup_fs = Math.max(settings.max_popup_fs - 1, 0)"
                        >
                            −
                        </button>
                        <span class="sp-step-value">{{ popup_fs_range }}</span>
                        <button class="sp-step-btn" @mousedown="settings.max_popup_fs = settings.max_popup_fs + 1">
                            +
                        </button>
                    </span>
                </div>
                <div class="sp-row">
                    <span class="sp-label">{{ t('find-notation.max-fs') }}</span>
                    <input type="number" class="sp-number" min="1" max="9999" v-model.number="settings.max_find_fs" />
                </div>
            </section>

            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-input') }}</h3>
                <div class="sp-row">
                    <span class="sp-label">{{ t('analysis-input.label') }}</span>
                    <button class="sp-btn" @mousedown="settings.show_input = !settings.show_input">
                        {{ settings.show_input ? t('analysis-input.show') : t('analysis-input.hide') }}
                    </button>
                </div>
                <div class="sp-row" v-if="settings.show_input">
                    <span class="sp-label">{{ t('analysis-input.width') }}</span>
                    <span class="sp-range-wrap">
                        <input type="range" min="60" max="600" v-model.number="settings.input_width" />
                        <span class="sp-range-value">{{ settings.input_width }}px</span>
                    </span>
                </div>
                <label class="sp-check">
                    <input type="checkbox" v-model="settings.use_delete_to_clear" />
                    <span>{{ t('analysis-input.use-delete') }}</span>
                </label>
                <label class="sp-check">
                    <input type="checkbox" v-model="settings.scroll_on_focus" />
                    <span>{{ t('analysis-input.scroll-on-focus') }}</span>
                </label>
            </section>

            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-diagram') }}</h3>
                <template v-if="notation?.draw_diagram">
                    <label class="sp-check">
                        <input
                            type="checkbox"
                            :checked="settings.diagram_use_equiv"
                            @change="on_diagram_use_equiv_change"
                        />
                        <span>{{ t('diagram.use-equiv') }}</span>
                    </label>
                    <div class="sp-row sp-row--indent">
                        <select
                            class="sp-select"
                            :value="settings.diagram_equiv[settings.current_notation_id] ?? ''"
                            @change="on_diagram_equiv_change"
                        >
                            <option value="">(None)</option>
                            <option v-for="k in equiv_options" :key="k.id" :value="k.id">{{ k.label }}</option>
                        </select>
                    </div>
                    <div class="sp-row" v-if="has_diagram_settings">
                        <span class="sp-label">{{ t('diagram.settings') }}</span>
                        <button class="sp-btn" @mousedown="open_diagram_settings">{{ t('diagram.settings') }}</button>
                    </div>
                </template>
                <div class="sp-row">
                    <span class="sp-label">{{ t('latex-analysis.title') }}</span>
                    <button class="sp-btn" @mousedown="open_latex_settings">{{ t('settings-panel.configure') }}</button>
                </div>
            </section>

            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-appearance') }}</h3>
                <div class="sp-row">
                    <span class="sp-label">{{ t('display.label') }}</span>
                    <button class="sp-btn" @mousedown="toggle_display_mode">
                        {{ t('display.' + settings.display_mode) }}
                    </button>
                </div>
                <label class="sp-check">
                    <input type="checkbox" :checked="settings.show_latex" @change="toggle_latex" />
                    <span>{{ t('latex.show') }}</span>
                </label>
                <div class="sp-row">
                    <span class="sp-label">{{ t('font.label') }}</span>
                    <select class="sp-select" v-model="settings.font_family">
                        <option v-for="f in font_options" :key="f" :value="f">
                            {{ f === 'DEFAULT' ? t('font.system-default') : f }}
                        </option>
                    </select>
                </div>
                <div class="sp-row">
                    <span class="sp-label">{{ t('language.label') }}</span>
                    <select class="sp-select" v-model="settings.language">
                        <option value="zh">中文</option>
                        <option value="en">English</option>
                    </select>
                </div>
                <div class="sp-actions">
                    <button class="sp-btn" @mousedown="open_color_theme">{{ t('toolbar.theme') }}</button>
                    <button v-if="!IS_COMPAT" class="sp-btn" @mousedown="go_compat">{{ t('toolbar.compat') }}</button>
                </div>
            </section>

            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-misc') }}</h3>
                <label class="sp-check">
                    <input type="checkbox" v-model="settings.expand_all_on_import" />
                    <span>{{ t('expand-all.on-import') }}</span>
                </label>
            </section>

            <section class="sp-section">
                <h3 class="sp-heading">{{ t('settings-panel.section-custom-css') }}</h3>
                <div class="sp-hint">{{ t('settings-panel.custom-css-hint') }}</div>
                <textarea
                    v-model="settings.custom_css"
                    class="sp-css-input"
                    rows="8"
                    spellcheck="false"
                    :placeholder="t('settings-panel.custom-css-placeholder')"
                    :aria-label="t('settings-panel.section-custom-css')"
                ></textarea>
            </section>
        </div>
        <div v-else class="sp-danger">
            <h3 class="sp-heading">{{ t('settings-panel.danger-title') }}</h3>
            <p class="sp-danger-desc">{{ t('settings-panel.danger-desc') }}</p>
            <button type="button" class="sp-danger-btn" @mousedown="open_reset">{{ t('toolbar.reset') }}</button>
        </div>
    </ModalDialog>
    <DiagramSettingsPanel :control="notation?.draw_diagram ?? null" />
</template>

<style scoped>
.sp-tabs {
    display: flex;
    gap: 4px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--color-border-subtle);
}

.sp-tab {
    padding: 6px 16px;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--color-text-secondary);
    cursor: pointer;
    font-family: inherit;
    font-size: 14px;
    margin-bottom: -1px;
}

.sp-tab:hover {
    color: var(--color-text);
}

.sp-tab--active {
    color: var(--color-accent);
    border-bottom-color: var(--color-accent);
    font-weight: 600;
}

.sp-tab--danger.sp-tab--active {
    color: var(--color-danger);
    border-bottom-color: var(--color-danger);
}

.sp-sections {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.sp-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.sp-section + .sp-section {
    padding-top: 14px;
    border-top: 1px solid var(--color-border-subtle);
}

.sp-heading {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-secondary);
}

.sp-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 26px;
}

.sp-row--indent {
    padding-left: 24px;
}

.sp-label {
    font-size: 14px;
}

.sp-check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    cursor: pointer;
}

.sp-check input[type='checkbox'] {
    margin: 0;
    width: 15px;
    height: 15px;
    cursor: pointer;
}

.sp-btn,
.sp-step-btn {
    padding: 2px 10px;
    height: 24px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg-secondary);
    color: var(--color-text);
    cursor: pointer;
    font-size: 13px;
    font-family: inherit;
    white-space: nowrap;
}

.sp-btn:hover,
.sp-step-btn:hover {
    background: var(--color-bg-hover);
}

.sp-step-btn {
    width: 26px;
    padding: 0;
    font-size: 15px;
    line-height: 1;
}

.sp-stepper {
    display: inline-flex;
    align-items: center;
    gap: 8px;
}

.sp-step-value {
    min-width: 86px;
    text-align: center;
    font-size: 13px;
}

.sp-number {
    width: 72px;
    height: 24px;
    box-sizing: border-box;
    padding: 2px 6px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg);
    color: var(--color-text);
    font-family: inherit;
    font-size: 13px;
}

.sp-select {
    height: 24px;
    max-width: 240px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg-secondary);
    color: var(--color-text);
    font-family: inherit;
    font-size: 13px;
}

.sp-range-wrap {
    display: inline-flex;
    align-items: center;
    gap: 8px;
}

.sp-range-value {
    min-width: 42px;
    text-align: right;
    font-size: 13px;
    color: var(--color-text-secondary);
}

.sp-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.sp-hint {
    color: var(--color-text-secondary);
    font-size: 12px;
}

.sp-css-input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-bg-secondary);
    color: var(--color-text);
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 13px;
    line-height: 1.5;
    resize: vertical;
}

.sp-danger {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 0;
}

.sp-danger-desc {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: 13px;
    line-height: 1.6;
}

.sp-danger-btn {
    align-self: flex-start;
    padding: 4px 14px;
    height: 28px;
    border: 1px solid var(--color-danger);
    border-radius: 5px;
    background: transparent;
    color: var(--color-danger);
    cursor: pointer;
    font-family: inherit;
    font-size: 13px;
    font-weight: 600;
}

.sp-danger-btn:hover {
    background: var(--color-danger);
    color: var(--color-bg);
}
</style>
