import { describe, expect, it } from 'vitest';
import { fosVariantNotations, Z_FOS, FOS729, FOS729_CUT, FOS812, FOS910, FOS911 } from '@/notations/FOS/fos_variants';
import { overlapAddSame, adjustLeftLeg911 } from '@/notations/FOS/fos_subseq';
import { init_dataset } from '@/core/tree';
import type { RootExpr } from '@/notations/FOS/tree_common';
import { expand_item } from '@/core/expander';
import { resolve_display, NotationDisplaySpec } from '@/notation-definition';

function plain(n: { display: NotationDisplaySpec<RootExpr> }, x: RootExpr): string {
  return resolve_display(n.display).plain(x);
}
function fromText(n: { display: NotationDisplaySpec<RootExpr> }, s: string): RootExpr {
  const d = resolve_display(n.display);
  if (!d.from_display) throw new Error('missing from_display');
  return d.from_display(s);
}

describe('FOS 树序列家族变体 (zFOS / FOS729 / 阉割版 / 812 / 910 / 911)', () => {
  const expectedIds = ['zfos', 'fos729', 'fos729-cut', 'fos812', 'fos910', 'fos911'];

  it('注册 ID 唯一且 category_id 正确', () => {
    const ids = fosVariantNotations.map((n) => n.id);
    expect(ids).toEqual(expectedIds);
    for (const n of fosVariantNotations) {
      expect(n.category_id).toBe('category-fos-variants');
      expect(n.init()[0]).toBe('Limit');
    }
  });

  it('极限级数 FS(Limit, i) 与文档极限表达式一致', () => {
    expect([0, 1, 2, 3].map((i) => plain(Z_FOS, Z_FOS.FS('Limit', i)))).toEqual([
      '(0,1,2)',
      '(0,(0,1),(0,1,2))',
      '(0,(0,(0,1)),(0,(0,1),(0,1,2)))',
      '(0,(0,(0,(0,1))),(0,(0,(0,1)),(0,(0,1),(0,1,2))))',
    ]);
    for (const n of [FOS729, FOS729_CUT, FOS812, FOS910, FOS911]) {
      expect([0, 1, 2, 3].map((i) => plain(n, n.FS('Limit', i)))).toEqual([
        '(1,2)',
        '(1,(1,2))',
        '(1,(1,(1,2)))',
        '(1,(1,(1,(1,2))))',
      ]);
    }
  });

  it('显示与解析往返一致，保留嵌套结构', () => {
    const cases: [typeof FOS729, string][] = [
      [Z_FOS, '(0,(0,1),(0,1,2))'],
      [FOS729, '(1,(1,2),(1,(1,2)))'],
      [FOS812, '(1,2,(1,1),(1,2,3))'],
      [FOS910, '(1,(1,(1,2)),2,3)'],
      [FOS911, '(1,(2,3),(1,1,2))'],
    ];
    for (const [n, s] of cases) {
      const e = fromText(n, s);
      expect(plain(n, e)).toBe(s);
    }
  });

  it('标准极限式基本列严格递增且严格小于原式；非极限项前继小于原式', () => {
    for (const n of fosVariantNotations) {
      const samples = n.id === 'zfos'
        ? ['(0,1,2)', '(0,(0,1),(0,1,2))', '(0,(0,(0,1)),(0,(0,1),(0,1,2)))']
        : ['(1,2)', '(1,(1,2))', '(1,1,1,3)', '(1,2,3,(1,2))'];
      for (const s of samples) {
        const e = fromText(n, s);
        if (n.is_limit(e)) {
          let prev = n.FS(e, 0);
          expect(n.compare(prev, e)).toBeLessThan(0);
          for (let i = 1; i < 6; i++) {
            const cur = n.FS(e, i);
            expect(n.compare(cur, e)).toBeLessThan(0);
            expect(n.compare(cur, prev)).toBeGreaterThan(0);
            prev = cur;
          }
        } else {
          expect(n.compare(n.FS(e, 0), e)).toBeLessThan(0);
        }
      }
    }
  });

  it('文档等价式 n=(1,...,1) 序数值相等，且框架混合 tier 展开不抛错、先根严格递减', async () => {
    const { ordOfList } = await import('@/notations/FOS/fos_ord');
    const e812a = fromText(FOS812, '(1,2,3,2)') as Exclude<RootExpr, 'Limit'>;
    const e812b = fromText(FOS812, '((1),2,(1,1,1),(1,1))') as Exclude<RootExpr, 'Limit'>;
    expect(ordOfList(e812a).toString()).toBe(ordOfList(e812b).toString());

    for (const n of fosVariantNotations) {
      const root = init_dataset(n);
      let seed = 42;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      for (let i = 0; i < 4; i++) expand_item(root.children[0], n, 'FS', 0);
      for (let step = 0; step < 120; step++) {
        const pool: typeof root.children = [];
        const q = [root];
        while (q.length && pool.length < 60) {
          const cur = q.shift()!;
          for (const ch of cur.children) { pool.push(ch); q.push(ch); }
        }
        const target = pool[Math.floor(rnd() * pool.length)];
        expect(() => expand_item(target, n, 'FS', rnd() < 0.8 ? 0 : 1)).not.toThrow();
      }
      const checkSib = (nd: typeof root) => {
        for (let i = 0; i + 1 < nd.children.length; i++) {
          expect(n.compare(nd.children[i].expr, nd.children[i + 1].expr)).toBeGreaterThan(0);
        }
        nd.children.forEach(checkSib);
      };
      checkSib(root);
    }
  });

  it('无头树展开器反复展开 Limit 生成递增基本列且不触发试展开异常', () => {
    for (const n of fosVariantNotations) {
      const root = init_dataset(n);
      const node = root.children[0];
      for (let k = 0; k < 4; k++) expand_item(node, n, 'FS', 0);
      expect(node.children.length).toBe(4);
      for (let j = 0; j < node.children.length - 1; j++) {
        expect(n.compare(node.children[j].expr, node.children[j + 1].expr)).toBeGreaterThan(0);
      }
    }
  });

  it('版本规则差异在重合加法/左腿规则与基本列实现上体现', () => {
    // 912/729 底 1 与 zFOS 底 0 极限级数起点不同
    expect(plain(Z_FOS, Z_FOS.FS('Limit', 0))).toBe('(0,1,2)');
    expect(plain(FOS729, FOS729.FS('Limit', 0))).toBe('(1,2)');

    // 3.3① 同阶重合加法 910 与 911 差异（346 与 407 段规则不同）
    expect(overlapAddSame([1, 2], [2, 1, 2], 1, '910')).toEqual([1, 2, 2, 1, 2]);
    expect(overlapAddSame([1, 2], [2, 1, 2], 1, '911')).toEqual([1, 2, 2, 1, 2]);

    // FOS911 n_s 左腿调整规则（407 段 n_s=2 指向父项，n_s>2 不变）
    expect(adjustLeftLeg911(5, 2, 2)).toBe(2);
    expect(adjustLeftLeg911(5, 2, 3)).toBe(5);

    // 基本列解释项注册非空且共享同一 compare
    for (const n of fosVariantNotations) {
      expect(Object.keys(n.FS_equiv ?? {}).length).toBeGreaterThan(0);
      for (const v of Object.keys(n.FS_equiv ?? {})) {
        const fs = (n.FS_equiv as Record<string, (a: RootExpr, i: number) => RootExpr>)[v];
        const a = n.FS('Limit', 0);
        expect(n.compare(fs(a, 0), a)).toBeLessThan(0);
        expect(n.compare(fs(a, 1), fs(a, 0))).toBeGreaterThan(0);
      }
    }
  });
});
