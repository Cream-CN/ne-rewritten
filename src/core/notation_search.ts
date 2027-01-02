export interface SearchableNotation {
    id: string;
    name: string;
    simple_name?: string;
    category_path?: string;
    extra_terms?: string;
}

export type NotationSearchMatch<T extends SearchableNotation> = T & {
    item: T;
    score: number;
};

function compact(value: string): string {
    return value
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[\s\-_/.,()[\]{}]+/g, '');
}

function loose(value: string): string {
    return value.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function field_score(query_compact: string, field: string): number {
    if (!query_compact) return 0;
    const compact_field = compact(field);
    if (!compact_field) return 0;
    if (compact_field === query_compact) return 100;
    if (compact_field.startsWith(query_compact)) return 75;
    if (compact_field.includes(query_compact)) return 50;
    return 0;
}

/**
 * 按记号名搜索并排序。匹配范围包括 id、全称、简称、分类路径和额外词条。
 * 空白分隔的多个关键词需全部命中；大小写、空白与常见分隔符不敏感。
 */
export function search_notations<T extends SearchableNotation>(query: string, items: T[]): NotationSearchMatch<T>[] {
    const raw = query.trim();
    const query_compact = compact(raw);
    if (!query_compact) return [];

    const tokens = loose(raw).split(' ').filter(Boolean);
    const results: NotationSearchMatch<T>[] = [];

    for (const item of items) {
        let score = 0;
        score = Math.max(score, field_score(query_compact, item.id));
        score = Math.max(score, field_score(query_compact, item.name));
        if (item.simple_name) score = Math.max(score, field_score(query_compact, item.simple_name) * 0.98);
        if (item.category_path) score = Math.max(score, field_score(query_compact, item.category_path) * 0.5);
        if (item.extra_terms) score = Math.max(score, field_score(query_compact, item.extra_terms) * 0.4);

        if (score === 0) {
            const haystack = compact(
                [item.id, item.name, item.simple_name ?? '', item.category_path ?? '', item.extra_terms ?? ''].join(
                    ' ',
                ),
            );
            if (tokens.every((token) => haystack.includes(compact(token)))) {
                score = 25;
            }
        }

        if (score > 0) {
            results.push({ ...item, item, score });
        }
    }

    // 稳定排序: 分数降序, 同分保持注册表原顺序
    return results
        .map((result, index) => ({ result, index }))
        .sort((a, b) => b.result.score - a.result.score || a.index - b.index)
        .map(({ result }) => result);
}
