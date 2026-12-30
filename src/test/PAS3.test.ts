import { describe, expect, it } from 'vitest';
import { PAS3, parsePAS, displayPAS, compareItem, containsItem, addItem, postProcessCol, getParentSnapshot } from '@/notations/PAS/pas3';
import { init_dataset } from '@/core/tree';
import { expand_item } from '@/core/expander';

describe('3阶PAS (同位高阶山脉序列)', () => {
  it('文档示例表达式解析/显示往返字节级一致', () => {
    const samples = [
      '0',
      '(1)(2)(3)',
      '(1,1)(2,2)(3,1)',
      '0,(1)(2)(3),(1,1)(2,2)(3,1),(1,1,1)(2,1,1)(3,1,1)(2,2)(3,1)',
    ];
    for (const s of samples) {
      expect(displayPAS(parsePAS(s))).toBe(s);
    }
  });

  it('项比大小、包含、项加法、后处理符合定义', () => {
    // 行数优先于大行标数值: 3 行 > 2 行, 哪怕 2 行数字更大
    expect(compareItem([1, 1, 1], [9, 9])).toBeGreaterThan(0);
    // 同 2 行先比大行标(下标 1, 底部数)
    expect(compareItem([1, 5], [4, 2])).toBeGreaterThan(0);
    // 包含: B 所有行 >= A 同行
    expect(containsItem([3, 2], [2, 2])).toBe(true);
    expect(containsItem([3, 1], [2, 2])).toBe(false);
    // 项加法: 插到最大行标同值数之下
    expect(addItem([1, 2, 1], [1])).toEqual([1, 2, 1, 1]);
    // 后处理: 紧邻前项包含则删除, 0 值删除
    expect(postProcessCol([[1, 1], [2, 2], [2, 2], [3, 0, 1]])).toEqual([[1, 1], [2, 2], [3, 1]]);
  });

  it('父母项快照在展开过程中保持不变', () => {
    const e = parsePAS('(1)(2)(3),(1,1)(2,2)(3,2)');
    const snap = getParentSnapshot(e as Exclude<typeof e, 'Limit'>);
    const p11 = snap.parentOf(1, 0); // (1,1) 的父母项
    expect(p11?.item).toEqual([1]);
    const p22 = snap.parentOf(1, 1);
    expect(p22?.item).toEqual([2]);
    // 计算 FS 后快照引用不变
    PAS3.FS(e, 0);
    PAS3.FS(e, 3);
    expect(snap.parentOf(1, 0)?.item).toEqual([1]);
    expect(snap.parentOf(1, 1)?.item).toEqual([2]);
  });

  it('无穷基本列与极限式基本列严格递增且小于原式', () => {
    expect([0, 1, 2, 3].map((i) => displayPAS(PAS3.FS('Limit', i) as ReturnType<typeof parsePAS>))).toEqual([
      '0,(1)(2)', '0,(1)(2)(3)', '0,(1)(2)(3)(4)', '0,(1)(2)(3)(4)(5)',
    ]);
    const lims = ['(1)(2)(3),(1,1)(2,2)(3,2)', '(1)(2)(3),(1,1)(2,2)(3,3)', '(1)(2)(3),(1,1)(2,2)(3,2),(1,1,1)(2,1,1)(3,2,1)'];
    for (const s of lims) {
      const e = parsePAS(s);
      expect(PAS3.is_limit(e)).toBe(true);
      let prev = PAS3.FS(e, 0);
      expect(PAS3.compare(prev, e)).toBeLessThan(0);
      for (let i = 1; i < 8; i++) {
        const cur = PAS3.FS(e, i);
        expect(PAS3.compare(cur, e)).toBeLessThan(0);
        expect(PAS3.compare(cur, prev)).toBeGreaterThan(0);
        prev = cur;
      }
    }
    // 非极限(无末项父母项)前继 < 原式
    const nl = parsePAS('(1),(1)');
    expect(PAS3.is_limit(nl)).toBe(false);
    expect(PAS3.compare(PAS3.FS(nl, 0), nl)).toBeLessThan(0);
  });

  it('无头树展开器展开 Limit 生成递增序列', () => {
    const root = init_dataset(PAS3);
    const ch = root.children[0];
    for (let k = 0; k < 4; k++) expand_item(ch, PAS3, 'FS', 0);
    expect(ch.children.length).toBe(4);
    for (let j = 0; j < ch.children.length - 1; j++) {
      expect(PAS3.compare(ch.children[j].expr, ch.children[j + 1].expr)).toBeGreaterThan(0);
    }
  });
});
