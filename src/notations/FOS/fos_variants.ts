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
];

const built = configs.map(({ cfg, desc }) => makeFosNotationDef(cfg, category_fos_variants.id, desc));

export const Z_FOS: NotationDefinition<RootExpr> = built[0].notation;

export const fosVariantNotations = built.map((b) => b.notation);
export const fosVariantEngines: FosEngineHandle[] = built.map((b) => b.engine);
