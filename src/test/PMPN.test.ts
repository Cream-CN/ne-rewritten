import { describe, it, expect } from 'vitest';
import { NotationDisplaySpec, resolve_display } from '@/notation-definition';
import { init_dataset } from '@/core/tree';
import { expand_item } from '@/core/expander';
import { ppNotations, ppmpnForwardNotation } from '@/notations/PMPN/ppmpn';
import { HPM } from '@/notations/PMPN/hpmpn';
import type { PExpr } from '@/notations/PMPN/pmpn_common';

function plainOf<T>(spec: NotationDisplaySpec<T>) {
  return resolve_display(spec).plain;
}
function fromText(n: { display: NotationDisplaySpec<PExpr> }, s: string): PExpr {
  const disp = resolve_display(n.display);
  if (!disp.from_display) throw new Error('missing from_display');
  return disp.from_display(s);
}

describe('PMPN family (0209 / 0312 / u / s / M combinations and hPMPN)', () => {
  it('roundtrips limit expressions byte-for-byte', () => {
    const pLims = ['(0)', '(0)(,1,,1)', "(0)(,1,,1)(,2,,2',2,,2)", "(0)(,1,,1)(,2,,2',2,,2)(,3,,3',3,,3',3,,3)"];
    const uLims = ['(0)', "(0)(,1',1,,1)", "(0)(,1',1,,1)(,2',2,,2',2,,2)", "(0)(,1',1,,1)(,2',2,,2',2,,2)(,3',3,,3',3,,3',3,,3)"];
    for (const n of ppNotations) {
      const isU = n.simple_name === 'upPMPN' || n.simple_name === 'uspPMPN' || n.simple_name === 'MupPMPN' || n.simple_name === 'MuspPMPN';
      for (const s of isU ? uLims : pLims) {
        const plain = plainOf(n.display);
        expect(plain(fromText(n, s))).toBe(s);
      }
    }
    const hLims = [
      '(0)',
      '(0)(,1,,1)',
      "(0)(,1,,1)(,2,,2',2)",
      "(0)(,1,,1)(,2,,2',2)(,3,,3',3',3)",
      "(0)(,1,,1)(,2,,2',2)(,3,,3',3',3)(,4,,4',4',4',4)",
    ];
    const hPlain = plainOf(HPM.display);
    for (const s of hLims) expect(hPlain(fromText(HPM, s))).toBe(s);
  });

  it('infinity_FS matches the exact limit series from the document', () => {
    const d = plainOf(ppNotations[0].display);
    expect(d(ppNotations[0].FS('Limit', 0))).toBe('(0)(,1,,1)');
    expect(d(ppNotations[0].FS('Limit', 1))).toBe("(0)(,1,,1)(,2,,2',2,,2)");
    expect(d(ppNotations[0].FS('Limit', 2))).toBe("(0)(,1,,1)(,2,,2',2,,2)(,3,,3',3,,3',3,,3)");
    const up = ppNotations.find((n) => n.id === 'uppmpn')!;
    expect(d(up.FS('Limit', 0))).toBe("(0)(,1',1,,1)");
    expect(d(up.FS('Limit', 1))).toBe("(0)(,1',1,,1)(,2',2,,2',2,,2)");
    const dh = plainOf(HPM.display);
    expect(dh(HPM.FS('Limit', 0))).toBe('(0)(,1,,1)');
    expect(dh(HPM.FS('Limit', 1))).toBe("(0)(,1,,1)(,2,,2',2)");
    expect(dh(HPM.FS('Limit', 2))).toBe("(0)(,1,,1)(,2,,2',2)(,3,,3',3',3)");
    expect(dh(HPM.FS('Limit', 3))).toBe("(0)(,1,,1)(,2,,2',2)(,3,,3',3',3)(,4,,4',4',4',4)");
  });

  it('produces strictly increasing fundamental sequences below limit expressions and roundtrips FS outputs', () => {
    for (const n of [...ppNotations, HPM]) {
      const plain = plainOf(n.display);
      const sample = fromText(n, '(0)(,1,,1)(,2,,2\',2,,2)');
      expect(n.is_limit(sample)).toBe(true);
      for (let i = 0; i < 10; i++) {
        const term = n.FS(sample, i);
        expect(n.compare(term, sample)).toBeLessThan(0);
        if (i > 0) expect(n.compare(term, n.FS(sample, i - 1))).toBeGreaterThan(0);
        const round = fromText(n, plain(term));
        expect(n.compare(round, term)).toBe(0);
      }
      // Non-limit predecessor is strictly smaller
      const nonLim = fromText(n, '(1)');
      expect(n.is_limit(nonLim)).toBe(false);
      const pred = n.FS(nonLim, 0);
      expect(n.compare(pred, nonLim)).toBeLessThan(0);
    }
  });

  it('differentiates 0209 vs 0312, u, s and M rule changes on concrete witnesses', () => {
    const byId = Object.fromEntries(ppNotations.map((n) => [n.id, n]));
    const witnesses: [string, string, string, number][] = [
      ['ppmpn-20260209', 'ppmpn-20260312', '(0)(,1,,1)(,,2)(,1,,,2)', 1],
      ['ppmpn-20260209', 'mpmpn', "(,1',1,,1)(,1',1,,1)(,1,,,2)", 1],
      ['ppmpn-20260209', 'sppmpn', "(,2,,2',2,,2)(,2',1)(,2,,2',1',,1)(,1,,1',2)", 1],
      ['ppmpn-20260209', 'uppmpn', "(0)(,',1',1)(,1,,1',2)", 1],
    ];
    for (const [ia, ib, s, idx] of witnesses) {
      const A = byId[ia], B = byId[ib];
      const ea = fromText(A, s), eb = fromText(B, s);
      const fa = A.FS(ea, idx), fb = B.FS(eb, idx);
      expect(A.compare(fa, ea)).toBeLessThan(0);
      expect(B.compare(fb, eb)).toBeLessThan(0);
      expect(A.compare(fa, fb)).not.toBe(0);
    }
  });

  it('supports repeated UI expand_item calls on Limit root for all 10 PMPN notations', () => {
    for (const n of [...ppNotations, HPM]) {
      const root = init_dataset(n);
      const child = root.children[0];
      expect(child).toBeDefined();
      for (let k = 0; k < 4; k++) {
        expect(() => expand_item(child, n, 'FS', 0)).not.toThrow();
      }
      expect(child.children.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('supports forward column-order alternative with strict well-founded FS and index-shift variant', () => {
    const n = ppmpnForwardNotation;
    const sample = fromText(n, "(0)(,1,,1)(,2,,2',2,,2)");
    expect(n.is_limit(sample)).toBe(true);
    for (let i = 0; i < 12; i++) {
      const t = n.FS(sample, i);
      expect(n.compare(t, sample)).toBeLessThan(0);
      if (i > 0) expect(n.compare(t, n.FS(sample, i - 1))).toBeGreaterThan(0);
      expect(n.compare(fromText(n, plainOf(n.display)(t)), t)).toBe(0);
      const t1 = n.FS_equiv!['基本列下标n从1起'](sample, i);
      expect(n.compare(t1, sample)).toBeLessThan(0);
      expect(n.compare(t1, t)).not.toBe(0);
    }
    const a = fromText(n, '(0)(,1,,1)(,1)');
    const b = fromText(n, '(0)(,1)(,1,,1)');
    expect(Math.sign(n.compare(a, b))).toBe(-Math.sign(n.compare(b, a)));

    const root = init_dataset(n);
    for (let k = 0; k < 10; k++) expand_item(root.children[0], n, 'FS', 0);
    expect(root.children[0].children.length).toBeGreaterThanOrEqual(10);
  });
});
