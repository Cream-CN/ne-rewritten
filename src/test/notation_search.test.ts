import { describe, expect, it } from 'vitest';
import { search_notations, type SearchableNotation } from '@/core/notation_search.ts';

const items: SearchableNotation[] = [
    { id: 'bm4', name: 'Bashicu matrix system', simple_name: 'BMS', category_path: 'BM-like' },
    { id: 'tri-bm4', name: 'Triangular BMS', simple_name: '1Y-BMS', category_path: 'BM-like' },
    { id: 'omega-y', name: 'ωY sequence', simple_name: 'ωY', category_path: 'Y' },
    {
        id: 'den',
        name: 'Dimensional BMS',
        simple_name: 'DEN',
        category_path: 'IBLP',
        extra_terms: 'Bashicu Matrix-like notation',
    },
];

describe('search_notations', () => {
    it('returns nothing for blank queries', () => {
        expect(search_notations('', items)).toEqual([]);
        expect(search_notations('   ', items)).toEqual([]);
    });

    it('matches case-insensitively and ranks exact/simple names first', () => {
        const results = search_notations('bms', items);
        expect(results.map((r) => r.item.id)).toEqual(['bm4', 'tri-bm4', 'den']);
        expect(results[0].score).toBeGreaterThan(results[1].score);
    });

    it('matches ids and full names', () => {
        expect(search_notations('tri-bm4', items)[0].item.id).toBe('tri-bm4');
        expect(search_notations('bashicu matrix', items)[0].item.id).toBe('bm4');
        expect(search_notations('ωy', items)[0].item.id).toBe('omega-y');
    });

    it('matches multiple whitespace-separated terms and category names', () => {
        const results = search_notations('triangular bms', items);
        expect(results.map((r) => r.item.id)).toContain('tri-bm4');
        const category = search_notations('notation', items);
        expect(category.map((r) => r.item.id)).toContain('den');
    });
});
