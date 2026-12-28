import type { NotationCategoryDefinition, NotationDefinition } from '@/notation-definition.ts';
import { RootExpr } from './tree_common';
import { FosVersionConfig, makeFosNotationDef, FosEngineHandle } from './fos_engine';

export const category_fos_variants = {
    id: 'category-fos-variants',
    name: 'zFOS / FOS729 / FOS812 / FOS910 / FOS911',
    simple_name: 'FOS variants',
    parent_id: 'category-fos',
} satisfies NotationCategoryDefinition;

const configs: { cfg: FosVersionConfig; desc: string }[] = [
    {
        cfg: { variant: 'zfos', id: 'zfos', name: 'zFOS', simple_name: 'zFOS', leafBase: 0 },
        desc: 'ζ点传递型基本序数序列（20240721）：0=(0)、1=(0,1)，阶数按最末尾1的外项计算，含 k 阶次序列、根集、根集/祖父余项、余项提前与重合加法返回。',
    },
    {
        cfg: { variant: '729', id: 'fos729', name: 'FOS729', simple_name: 'FOS729', leafBase: 1 },
        desc: 'FOS729 完整版（20250729）：阶数观察第三项，展开判定包含“以坏根内可找元素在末项的映射项为父项”（排除 k≥3 次序列产生的不可找元素）。',
    },
    {
        cfg: { variant: '729cut', id: 'fos729-cut', name: 'FOS729阉割版', simple_name: 'FOS729阉割', leafBase: 1 },
        desc: 'FOS729 阉割版：与 FOS729 相同骨架，但展开可展开条件不含可找元素/不可找元素的父项限制。',
    },
    {
        cfg: { variant: '812', id: 'fos812', name: 'FOS812', simple_name: 'FOS812', leafBase: 1 },
        desc: 'FOS812（20250812）：v 阶观察第二项，2.1~2.5 循环含可做次序列判定、链节余项、祖父余项、预根与 2.4.3 两种展开分支、3.1①②③ 余项提前及 3.3 重合加法返回。',
    },
    {
        cfg: { variant: '910', id: 'fos910', name: 'FOS910', simple_name: 'FOS910', leafBase: 1 },
        desc: 'FOS910（20250910）：PS_k 判定 s、链节余项、祖父余项、psd 根集余项与内坏根层级查找、3.1 余项提前及 3.3①② 重合加法返回。',
    },
    {
        cfg: { variant: '911', id: 'fos911', name: 'FOS911', simple_name: 'FOS911', leafBase: 1 },
        desc: 'FOS911（20250911）：在 FOS910 基础上增加 2.1 忽略 s-1 阶余项、2.4.1 找不到 p 时跳到 2.5、2.4.2 记录后继阶数 n_s，以及新版 3.3 左腿规则。',
    },
];

const built = configs.map(({ cfg, desc }) => makeFosNotationDef(cfg, category_fos_variants.id, desc));

export const Z_FOS: NotationDefinition<RootExpr> = built[0].notation;
export const FOS729: NotationDefinition<RootExpr> = built[1].notation;
export const FOS729_CUT: NotationDefinition<RootExpr> = built[2].notation;
export const FOS812: NotationDefinition<RootExpr> = built[3].notation;
export const FOS910: NotationDefinition<RootExpr> = built[4].notation;
export const FOS911: NotationDefinition<RootExpr> = built[5].notation;

export const fosVariantNotations = built.map((b) => b.notation);
export const fosVariantEngines: FosEngineHandle[] = built.map((b) => b.engine);
