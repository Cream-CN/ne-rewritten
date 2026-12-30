import type { NotationCategoryDefinition, NotationDefinition } from '@/notation-definition.ts';
import { RootExpr } from './tree_common';
import { createFOSnnEngine } from './fosnn_engine';

export const category_fos = {
    id: 'category-fos',
    name: 'FOS / bFOS / zFOS series',
    simple_name: 'FOS',
} satisfies NotationCategoryDefinition;

export const category_fosnn = {
    id: 'category-fosnn',
    name: 'FOSnn (FOS 2.0)',
    simple_name: 'FOSnn',
    parent_id: category_fos.id,
} satisfies NotationCategoryDefinition;

const e24 = createFOSnnEngine({
    version: '20240224',
    name: 'FOSnn (20240224)',
    simple_name: 'FOSnn 0224',
});

const e28 = createFOSnnEngine({
    version: '20240228',
    name: 'FOSnn (20240228)',
    simple_name: 'FOSnn 0228',
});

function wrapFOSnn(e: ReturnType<typeof createFOSnnEngine>, description: string): NotationDefinition<RootExpr> {
    return {
        id: e.id,
        name: e.name,
        simple_name: e.simple_name,
        category_id: category_fosnn.id,
        description,
        display: { plain: e.display, from_display: e.from_display },
        display_equiv: {
            omega: { plain: e.display_equiv, from_display: e.from_display, name: 'Ѻ/Limit 等价显示' },
        },
        is_limit: e.is_limit,
        compare: e.compare,
        FS: e.FS,
        FS_equiv: e.FS_equiv,
        init: e.init,
        debug: { infinity_FS: e.infinity_FS },
    };
}

export const FOSnn_20240224 = wrapFOSnn(
    e24,
    'FOSnn 2024-02-24 版：空序列=0，支持 k\' 简写、去核/夹项/支项/驻项、坏根 p/q/f 搜索与标准基本列；比较、极限判定与基本列统一于序数值估值。',
);
export const FOSnn_20240228 = wrapFOSnn(
    e28,
    'FOSnn 2024-02-28 版：父项定义为左边最右的更小项，使用 LCMNPC/f0 去核、余列与余行展开；基本列经序数值夹逼保证收敛与单调。',
);
