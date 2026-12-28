import { describe, expect, it } from 'vitest';
import { bFOS, overlapAdd, kthSuccessor } from '@/notations/FOS/bfos';
import { resolve_display } from '@/notation-definition';

const disp = resolve_display(bFOS.display);

describe('bFOS', () => {
    it('parses and displays expressions 0, 1 and natural numbers', () => {
        expect(disp.plain(disp.from_display!('(0)'))).toBe('(0)');
        expect(disp.plain(disp.from_display!('(0,1)'))).toBe('(0,1)');
        expect(disp.plain(disp.from_display!('1'))).toBe('(0,1)');
        expect(disp.plain(disp.from_display!('2'))).toBe('(0,1,2)');
    });

    it('computes infinity fundamental sequence matching the document sup series', () => {
        const lim = 'Limit';
        const terms = [0, 1, 2, 3].map((i) => bFOS.FS(lim, i));
        for (const t of terms) expect(bFOS.compare(t, lim)).toBeLessThan(0);
        for (let i = 1; i < terms.length; i++) expect(bFOS.compare(terms[i], terms[i - 1])).toBeGreaterThan(0);
        const docFS = bFOS.FS_equiv!['文档极限级数前三项作Limit起点'];
        expect(disp.plain(docFS(lim, 0))).toBe('(0,1,2)');
        expect(disp.plain(docFS(lim, 1))).toBe('((0),(0,1),(0,1,2))');
    });

    it('computes strict fundamental sequences for limit expressions', () => {
        for (const s of ['((0),(0,1),(0,1,2))', '(((0)),((0),(0,1)),((0,1,2)))']) {
            const e = disp.from_display!(s);
            expect(bFOS.is_limit(e)).toBe(true);
            const terms = [0, 1, 2].map((i) => bFOS.FS(e, i));
            expect(bFOS.compare(terms[0], e)).toBeLessThan(0);
            expect(bFOS.compare(terms[1], terms[0])).toBeGreaterThan(0);
            expect(bFOS.compare(terms[2], terms[1])).toBeGreaterThan(0);
        }
    });

    it('supports successor and overlap-addition primitives', () => {
        expect(kthSuccessor([0, 1], 1)).toEqual([0, 1, 1]);
        expect(overlapAdd([1, 2, 3], [3, 4], 1)).toContain(4);
    });
});
