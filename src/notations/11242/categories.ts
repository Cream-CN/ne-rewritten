import type { NotationCategoryDefinition } from '@/notation-definition.ts';

export const category_11242: NotationCategoryDefinition = {
    id: 'category-11242',
    name: { id: '11242.category' },
    simple_name: { id: '11242.category' },
};
export const category_11242_ta0: NotationCategoryDefinition = {
    id: 'category-11242-ta0',
    name: 'ta0',
    parent_id: category_11242.id,
};

/** conhmexpander 新增记号按原目录结构组织在 11242 系列下的分类。 */
export const category_11242_external: NotationCategoryDefinition = {
    id: 'category-11242-external',
    name: 'external',
    parent_id: category_11242.id,
};

export const category_11242_notations: NotationCategoryDefinition = {
    id: 'category-11242-notations',
    name: 'notations',
    parent_id: category_11242.id,
};

export const category_11242_research: NotationCategoryDefinition = {
    id: 'category-11242-research',
    name: 'research',
    parent_id: category_11242.id,
};

export const category_11242_srpd_tbms: NotationCategoryDefinition = {
    id: 'category-11242-srpd-tbms',
    name: 'srpd-tbms',
    parent_id: category_11242_research.id,
};

export const category_11242_zw_design: NotationCategoryDefinition = {
    id: 'category-11242-zw-design',
    name: 'zw-design',
    parent_id: category_11242_research.id,
};

export const category_11242_zw_matrices: NotationCategoryDefinition = {
    id: 'category-11242-zw-matrices',
    name: '01-matrices',
    parent_id: category_11242_zw_design.id,
};

export const category_11242_zw_gwc: NotationCategoryDefinition = {
    id: 'category-11242-zw-gwc',
    name: '02-gwc',
    parent_id: category_11242_zw_design.id,
};

export const category_11242_zw_variants: NotationCategoryDefinition = {
    id: 'category-11242-zw-variants',
    name: '04-variants',
    parent_id: category_11242_zw_design.id,
};

export const category_11242_zw_pibms: NotationCategoryDefinition = {
    id: 'category-11242-zw-pibms',
    name: '05-pibms',
    parent_id: category_11242_zw_design.id,
};

export const category_11242_zw_fold: NotationCategoryDefinition = {
    id: 'category-11242-zw-fold',
    name: '06-fold',
    parent_id: category_11242_zw_design.id,
};

/** 截图中列出的记号统一归入 Z_ω系列记号。 */
export const category_11242_zomega: NotationCategoryDefinition = {
    id: 'category-11242-zomega',
    name: 'Z_ω系列记号',
    parent_id: category_11242.id,
};

/** 注册顺序：父分类必须先于子分类。 */
export const extra_11242_categories: NotationCategoryDefinition[] = [
    category_11242_zomega,
    category_11242_external,
    category_11242_notations,
    category_11242_research,
    category_11242_srpd_tbms,
    category_11242_zw_design,
    category_11242_zw_matrices,
    category_11242_zw_gwc,
    category_11242_zw_variants,
    category_11242_zw_pibms,
    category_11242_zw_fold,
];
