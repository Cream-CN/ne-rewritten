import { describe, expect, it } from 'vitest';
import { FOSnn_20240224, FOSnn_20240228 } from '@/notations/FOS/fosnn';

describe.each([FOSnn_20240224, FOSnn_20240228])('$id', (notation) => {
    const displayObj = notation.display as Exclude<typeof notation.display, Function>;
    const from = displayObj.from_display!;
    const show = displayObj.plain;

    it('parses and displays document natural-number and shorthand examples', () => {
        expect(show(from('0'))).toBe('()');
        expect(show(from('(0)'))).toBe('(0)');
        expect(show(from('Ѻ(2)'))).toBe('(0,1)');
        expect(show(from('2\''))).toBe('(0,1)');
        expect(show(from('3\''))).toBe('(0,1,2)');
    });

    it('treats finite numeric lists as successors and computes predecessors', () => {
        const two = from('(0,0)');
        expect(notation.is_limit(two)).toBe(false);
        expect(show(notation.FS(two, 0))).toBe('(0)');
        const lim = 'Limit' as Parameters<typeof notation.FS>[0];
        const fs0 = notation.FS(lim, 0);
        const fs1 = notation.FS(lim, 1);
        const fs2 = notation.FS(lim, 2);
        expect(show(fs0)).toBe('(1)');
        expect(show(fs1)).toBe('(2)');
        expect(show(fs2)).toBe('(3)');
        expect(notation.compare(fs1, lim)).toBeLessThan(0);
        const omega = from('(0,1)');
        expect(notation.is_limit(omega)).toBe(true);
        expect(show(notation.FS(omega, 0))).toBe('(0,0)');
    });

    it('produces strictly increasing fundamental sequences below limit expressions', () => {
        for (const s of ['((0),(0,1))', '((0),(0,1),((0),(0,1)))', '(0,1,(0,1))']) {
            const e = from(s);
            expect(notation.is_limit(e)).toBe(true);
            const terms = [0, 1, 2, 3].map((i) => notation.FS(e, i));
            expect(notation.compare(terms[0], e)).toBeLessThan(0);
            for (let i = 1; i < terms.length; i++) {
                expect(notation.compare(terms[i], terms[i - 1])).toBeGreaterThan(0);
            }
        }
    });
});

describe.each([FOSnn_20240224, FOSnn_20240228])('$id 基本列性质', (notation) => {
    it('FS_equiv 首项小于原式', () => {
        const e = from0(notation, '(0,1,(0,1))');
        for (const key of Object.keys(notation.FS_equiv ?? {})) {
            const fs = notation.FS_equiv![key];
            expect(notation.compare(fs(e, 0), e)).toBeLessThan(0);
        }
    });
});
function from0(n: any, s: string) {
    const d = n.display as { from_display: (s: string) => any };
    return d.from_display(s);
}
