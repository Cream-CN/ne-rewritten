// zFOS / FOS729 / FOS729阉割版 / FOS812 / FOS910 / FOS911 的次序列、根集、后继与重合加法原语。
// 序列项用 Tree 表示，行内每一项的内项列表由 innerArrFos 精确给出，不做长度截断或数值权重近似。

import { Tree, cloneTree } from './tree_common';
import { compareOrdItemsStrict, compareOrdTreesStrict } from './fos_ord';

let idCounter = 1;
export function nextItemId(): number {
  return idCounter++;
}

export type RemKind = 'none' | 'chain' | 'root' | 'grand';

export interface Row {
  items: Tree[];
  ids: number[];
  parents: number[]; // 同行父项下标，-1 表示无父项
  rightLeg: number[]; // 上一行右腿项下标
  leftLeg: number[]; // 上一行左腿项下标
  remainders: Set<number>; // 被忽略余项的下标（当前行）
  colLabels: number[][]; // 各项列标
  srcIdx: number[]; // 直接来源的上一行项下标（0 行为自身下标）
  remKinds: RemKind[][]; // 各项所带余项类别（内项/项级标记按来源传递）
}

export function compareFosTree(a: Tree, b: Tree, base: 0 | 1 = 1): number {
  return compareOrdItemsStrict(a, b);
}

export function compareFosArray(a: Tree[], b: Tree[], base: 0 | 1 = 1): number {
  return compareOrdTreesStrict(a, b);
}

/** 自然数等价展开的内项列表：base=1 时 n=(1,...,1)；base=0 (zFOS) 时 n=(0,1,...,n)。 */
export function innerArrFos(t: Tree, leafBase: 0 | 1 = 1): Tree[] {
  if (Array.isArray(t)) return t.map(cloneTree);
  if (leafBase === 0) {
    if (t < 0) return [];
    return Array.from({ length: t + 1 }, (_, i) => i);
  }
  if (t <= 0) return [];
  return Array.from({ length: t }, () => 1);
}

/** 数组作为“内项列表”时的原值（避免把 [1] 当数字 1 而丢失内项结构）。 */
export function seqFromInners(inners: Tree[]): Tree {
  return inners.map(cloneTree);
}

/** 递归把可写成自然数形式的子数组折叠成数字（用于显示与 1 阶项判断，不改动比较结构）。 */
export function collapseNaturals(t: Tree, leafBase: 0 | 1 = 1): Tree {
  if (typeof t === 'number') return t;
  const ch = t.map((x) => collapseNaturals(x, leafBase));
  if (leafBase === 1) {
    if (ch.length === 0) return 0;
    if (ch.every((x) => x === 1)) return ch.length;
    return ch;
  }
  if (ch.length === 0) return 0;
  if (ch.every((x, i) => x === i)) return ch.length - 1;
  return ch;
}

export function isNatTree(t: Tree, base: 0 | 1 = 1): boolean {
  return typeof collapseNaturals(t, base) === 'number';
}

export function itemOrderFos(t: Tree, base: 0 | 1 = 1): number {
  if (isNatTree(t, base)) return 1;
  const inners = innerArrFos(t, base);
  if (inners.length === 0) return 1;
  let m = 1;
  for (const x of inners) m = Math.max(m, itemOrderFos(x, base));
  return m + 1;
}

export function itemStructuralOrder(t: Tree): number {
  return itemOrderFos(t, 1);
}

export function lastInnerOf(t: Tree, leafBase: 0 | 1 = 1): Tree {
  const inners = innerArrFos(t, leafBase);
  return inners.length ? cloneTree(inners[inners.length - 1]) : t;
}

export function firstInnerOf(t: Tree, leafBase: 0 | 1 = 1): Tree {
  const inners = innerArrFos(t, leafBase);
  return inners.length ? cloneTree(inners[0]) : t;
}

export function lastInnerChainFos(t: Tree, steps: number, base: 0 | 1 = 1): Tree {
  let cur = cloneTree(t);
  for (let i = 0; i < steps; i++) cur = lastInnerOf(cur, base);
  return cur;
}

/** 内项列表层面的父项：左方最右的小于自己的项。 */
export function parentInInnerList(inners: Tree[], i: number, base: 0 | 1 = 1): number {
  for (let j = i - 1; j >= 0; j--) {
    if (compareFosArray(innerArrFos(inners[j], base), innerArrFos(inners[i], base), base) < 0 || compareFosTree(inners[j], inners[i], base) < 0) {
      return j;
    }
  }
  return -1;
}

export function innerListParents(list: Tree[]): number[] {
  return list.map((_, i) => {
    for (let j = i - 1; j >= 0; j--) {
      if (compareFosTree(list[j], list[i], 1) < 0) return j;
    }
    return -1;
  });
}

export function isAncestorInParents(parents: number[], anc: number, node: number): boolean {
  if (anc < 0 || node < 0) return false;
  let cur = parents[node];
  let guard = 0;
  while (cur >= 0 && guard++ <= parents.length) {
    if (cur === anc) return true;
    cur = parents[cur];
  }
  return false;
}

export function ancestorsOf(parents: number[], node: number): number[] {
  const out: number[] = [];
  let cur = node >= 0 && node < parents.length ? parents[node] : -1;
  let guard = 0;
  while (cur >= 0 && guard++ <= parents.length) {
    out.push(cur);
    cur = parents[cur];
  }
  return out;
}

export function isParentValueLess(a: Tree, b: Tree): boolean {
  return compareFosTree(a, b, 1) < 0;
}

function valueOfInners(inners: Tree[], base: 0 | 1): Tree {
  return inners.map(cloneTree);
}

/** 行内父项：左方最右小于自己的项；d>=1 时要求与上一行该列元素的某祖先在同一列（按来源列追踪）。 */
export function computeRowParents(items: Tree[], srcIdx: number[], prev: Row | undefined, base: 0 | 1, colLabels: number[][]): number[] {
  const out: number[] = [];
  for (let i = 0; i < items.length; i++) {
    let found = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (compareFosTree(items[j], items[i], base) >= 0) continue;
      if (!prev) {
        found = j;
        break;
      }
      // 上一行中该项所在列元素 = prev.items[rightLegOf(j)]；其祖先列需与本项所在列一致。
      // 行内项 j 对应上一行项 srcIdx[j]；候选父项所在上一行列须是本项来源列在 prev 中的祖先列。
      const colSelf = srcIdx[i];
      const colCand = srcIdx[j];
      if (colSelf === undefined || colCand === undefined) continue;
      const ancCols = new Set<number>(ancestorsOf(prev.parents, colSelf));
      ancCols.add(colSelf);
      const sameColByLabel = labelsEqual(colLabels[j], colLabels[i]) || prev.colLabels[colCand] !== undefined && labelsEqual(prev.colLabels[colCand], prev.colLabels[colSelf]);
      if (ancCols.has(colCand) || sameColByLabel || (prev.parents[colSelf] === colCand)) {
        found = j;
        break;
      }
    }
    out.push(found);
  }
  return out;
}

function labelsEqual(a: number[], b: number[]): boolean {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return false;
  return true;
}

export function computeParents(items: Tree[], prev?: Row, rightLeg?: number[]): number[] {
  const src = rightLeg ?? items.map((_, i) => i);
  const cols = items.map((_, i) => (prev && prev.colLabels[src[i]] ? prev.colLabels[src[i]].slice() : [i + 1]));
  return computeRowParents(items, src, prev, 1, cols);
}

export function makeRootRow(items: Tree[], base: 0 | 1 = 1, seqOrder = 1): Row {
  const cloned = items.map(cloneTree);
  const parents = cloned.map((_, i) => {
    for (let j = i - 1; j >= 0; j--) {
      if (compareFosTree(cloned[j], cloned[i], base) < 0) return j;
    }
    return -1;
  });
  return {
    items: cloned,
    ids: cloned.map(() => nextItemId()),
    parents,
    rightLeg: cloned.map((_, i) => i),
    leftLeg: parents.slice(),
    remainders: new Set(),
    colLabels: cloned.map((_, i) => {
      const c = Array.from({ length: Math.max(1, seqOrder) }, () => 0);
      c[0] = i + 1;
      return c;
    }),
    srcIdx: cloned.map((_, i) => i),
    remKinds: cloned.map(() => ['none'] as RemKind[]),
  };
}

export function rootRowOrderTops(row: Row): Row {
  return makeRootRow(row.items);
}

/** k+1 阶后继（145/180/216/246）。 */
export function fosSuccessor(item: Tree, orderStep: number, leafBase: 0 | 1 = 1, variant = '729'): Tree {
  const base = (leafBase === 0 ? 0 : 1) as 0 | 1;
  if (orderStep <= 0) return cloneTree(item);
  if (orderStep === 1) {
    const inners = innerArrFos(item, base);
    const unit: Tree = base === 1 ? 1 : (inners.length ? Number(inners[inners.length - 1]) + 1 || 1 : 1);
    // 常规后继：自然数 n 添 1 得 n+1；数组项在末尾添单位内项。
    if (typeof item === 'number') return base === 1 ? item + 1 : item + 1;
    if (inners.length === 0) return base === 1 ? [1] : [0, 1];
    const lastNum = collapseNaturals(lastInnerOf(item, base), base);
    const addEnd: Tree = typeof lastNum === 'number' ? (base === 1 ? 1 : lastNum + 1) : (base === 1 ? 1 : 0);
    void unit;
    return seqFromInners([...inners.map(cloneTree), addEnd]);
  }
  if (variant === '812') {
    // 246: k+1 阶后继在末端添加一个 k 阶项（该项内部最左边的 k 阶项的 k 阶后继）
    const target = leftmostOrderItem(item, orderStep - 1, base);
    const added = fosSuccessor(target, orderStep - 1, base, variant);
    return seqFromInners([...innerArrFos(item, base), added]);
  }
  const fi = firstInnerOf(item, base);
  const added = fosSuccessor(fi, orderStep - 1, base, variant);
  return seqFromInners([...innerArrFos(item, base), added]);
}

function leftmostOrderItem(t: Tree, k: number, base: 0 | 1): Tree {
  const inners = innerArrFos(t, base);
  for (const x of inners) {
    if (itemOrderFos(x, base) === k) return x;
  }
  for (const x of inners) {
    if (Array.isArray(x)) {
      const r = leftmostOrderItem(x, k, base);
      if (itemOrderFos(r, base) === k) return r;
    }
  }
  return inners.length ? inners[0] : t;
}

/** 910/911 的 a 阶序列的 b 阶后继（304-307 / 365-368）。 */
export function seqOrderSuccessor(a: Tree, bOrder: number, seqOrder: number, base: 0 | 1 = 1): Tree {
  // 在 a 内末尾添加 max{a-1, b-1} 阶项作为内项
  const inners = innerArrFos(a, base);
  let added: Tree;
  if (bOrder === 1) {
    added = inners.length ? cloneTree(inners[0]) : 1;
  } else if (bOrder > seqOrder) {
    const firstK = firstKthOrderInner(a, bOrder - 1, base);
    added = fosSuccessor(firstK, bOrder - 1, base, '812');
  } else {
    const fi = inners.length ? inners[0] : 1;
    added = fosSuccessor(fi, bOrder - 1, base, '812');
  }
  void seqOrder; void a;
  return seqFromInners([...inners, added]);
}

function firstKthOrderInner(t: Tree, k: number, base: 0 | 1): Tree {
  const inners = innerArrFos(t, base);
  for (const x of inners) if (itemOrderFos(x, base) === k) return x;
  for (const x of inners) if (Array.isArray(x)) {
    const r = firstKthOrderInner(x, k, base);
    if (itemOrderFos(r, base) === k) return r;
  }
  return inners[0] ?? t;
}

export function matchSuccessorOrder(candidate: Tree, base: Tree, maxOrder: number, leafBase: 0 | 1 = 1): number | undefined {
  for (let k = 1; k <= Math.max(1, maxOrder); k++) {
    if (compareFosTree(fosSuccessor(base, k, leafBase), candidate, leafBase) === 0) return k;
  }
  return undefined;
}

export interface UnitPart {
  inners: Tree[]; // 该单位项的内项列表
  val: Tree; // 单位项的值（inners 数组形式）
  prevIdx: number; // 来源 prev 行项下标
  origInnerIdx: number[]; // 在来源项内项中的起始位置追踪
}

/** 把序列拆分为一个个 <= k 阶的项单位（高阶项递归拆为其内项，保留原值结构）。 */
export function splitToUnits(items: Tree[], k: number, base: 0 | 1 = 1, srcIdx?: number[]): UnitPart[] {
  const out: UnitPart[] = [];
  const walk = (t: Tree, pIdx: number) => {
    if (itemOrderFos(t, base) > k && Array.isArray(t) && t.length > 0) {
      for (const ch of t) walk(ch, pIdx);
      return;
    }
    const inners = innerArrFos(t, base);
    out.push({ inners, val: seqFromInners(inners), prevIdx: pIdx, origInnerIdx: inners.map((_, i) => i) });
  };
  items.forEach((t, i) => walk(t, srcIdx ? srcIdx[i] : i));
  return out;
}

/** 按文档“除所有得到项的首内项外最小的内项”求 PS（141/176/273/264）。 */
export function findPS(containers: Tree[][], base: 0 | 1 = 1): Tree | undefined {
  let best: Tree | undefined;
  for (const c of containers) {
    for (let j = 1; j < c.length; j++) {
      if (best === undefined || compareFosTree(c[j], best, base) < 0) best = c[j];
    }
  }
  return best === undefined ? undefined : cloneTree(best);
}

export function computePS(containers: Tree[][]): { ps: Tree; lastIdx: number; lastContainerIndex: number } {
  const ps = findPS(containers, 1) ?? (containers[0] && containers[0].length ? cloneTree(containers[0][0]) : 1);
  let lastContainerIndex = 0;
  let lastIdx = 0;
  for (let ci = 0; ci < containers.length; ci++) {
    const c = containers[ci];
    for (let j = c.length - 1; j >= 0; j--) {
      if (compareFosTree(c[j], ps, 1) === 0) {
        lastContainerIndex = ci;
        lastIdx = j;
        ci = containers.length; // break outer
        break;
      }
    }
  }
  // 取包含 PS 的最后一个单位及其最右位置（上面 break 写法的兜底精确重算）
  lastContainerIndex = 0;
  lastIdx = 0;
  for (let ci = containers.length - 1; ci >= 0; ci--) {
    const c = containers[ci];
    let hit = -1;
    for (let j = c.length - 1; j >= 0; j--) {
      if (compareFosTree(c[j], ps, 1) === 0) { hit = j; break; }
    }
    if (hit >= 0) { lastContainerIndex = ci; lastIdx = hit; break; }
  }
  return { ps, lastIdx, lastContainerIndex };
}

/** 910/911 的 PS_k（324/385）：内项坐标 d(#,a,0&k-2) 的最小值；d!=0 时 a!=1（排除各单位首内项）。 */
export function findPS910(units: UnitPart[], rowDepth: number, psExcludeFirstAtZero = false, base: 0 | 1 = 1): Tree | undefined {
  let best: Tree | undefined;
  for (const u of units) {
    const start = rowDepth !== 0 || psExcludeFirstAtZero ? 1 : 0;
    for (let j = start; j < u.inners.length; j++) {
      if (best === undefined || compareFosTree(u.inners[j], best, base) < 0) best = u.inners[j];
    }
  }
  return best === undefined ? undefined : cloneTree(best);
}

export interface SubseqOptions {
  k: number;
  rowDepth?: number;
  leafBase?: 0 | 1;
  variant?: string;
  seqOrder?: number;
  psExcludeFirstAtZero?: boolean; // 910/911 PS_k 在 d=0 也排除首内项的解释选项
  remapRemainders?: boolean;
}

export interface SubseqResult {
  row: Row;
  ps: Tree | undefined;
  preIdx: number; // 预次项在末 k 阶单位内项列表中的下标
  selectedLastUnit: boolean; // 末 k 阶项是否被选中（729/zFOS 判定）
  preIsLastInner: boolean; // 预次项是否为末 k 阶项的末内项（812 2.1① 判定）
  keptStartIndices: number[]; // 每个单位保留起始下标
  unitsCount: number;
}

function isRemOf(row: Row, idx: number): boolean {
  return row.remainders.has(idx);
}

/** 求当前行的 s 阶预次项信息（不生成新行，供 2.1 判定与 2.3 祖父余项使用）。 */
export function preSubInfo(prev: Row, k: number, rowDepth: number, base: 0 | 1, variant: string, psExcludeFirstAtZero = false): {
  units: UnitPart[];
  ps: Tree | undefined;
  lastUnitIdx: number;
  preIdx: number;
  preIdxInLastUnit: number;
} {
  // 忽略当前行标记的余项：余项在判定时视为不存在，拆单位时跳过对应项
  const keptItems: Tree[] = [];
  const keptSrc: number[] = [];
  for (let i = 0; i < prev.items.length; i++) {
    if (isRemOf(prev, i)) continue;
    keptItems.push(prev.items[i]);
    keptSrc.push(prev.srcIdx[i] ?? i);
  }
  const units = splitToUnits(keptItems, k, base, keptSrc);
  const is910 = variant === '910' || variant === '911';
  const ps = is910
    ? findPS910(units, rowDepth, psExcludeFirstAtZero, base)
    : findPS(units.map((u) => u.inners), base);
  const lastUnitIdx = units.length - 1;
  let preIdxInLastUnit = -1;
  if (lastUnitIdx >= 0 && ps !== undefined) {
    const inners = units[lastUnitIdx].inners;
    for (let j = inners.length - 1; j >= 0; j--) {
      if (compareFosTree(inners[j], ps, base) === 0) { preIdxInLastUnit = j; break; }
    }
  }
  return { units, ps, lastUnitIdx, preIdx: preIdxInLastUnit, preIdxInLastUnit };
}

export function canTakeSubK(prev: Row, k: number, rowDepth: number, base: 0 | 1, variant: string, psExcludeFirstAtZero = false): boolean {
  const info = preSubInfo(prev, k, rowDepth, base, variant, psExcludeFirstAtZero);
  if (info.units.length === 0) return false;
  if (variant === '812') {
    // 2.1①：k 阶预次项是其外项（末 k 阶项）中的末内项则不可做
    if (info.ps === undefined) return true;
    const lastIn = info.units[info.lastUnitIdx].inners;
    return !(info.preIdxInLastUnit === lastIn.length - 1 && info.preIdxInLastUnit >= 0);
  }
  // 729 / zFOS：末 k 阶项被选中（预次项落在末 k 阶单位内、导致它左边的内项被删掉）则不可做
  return info.lastUnitIdx >= 0 && info.lastUnitIdx < info.units.length - 1;
}

export function subsequenceRow(prev: Row, opts: SubseqOptions): Row & { psInfo: { ps: Tree; lastIdx: number; outerLen: number } } {
  const k = opts.k;
  const base = opts.leafBase ?? 1;
  const rowDepth = opts.rowDepth ?? 1;
  const variant = opts.variant ?? '812';
  const is910 = variant === '910' || variant === '911';
  const ignoreRemOfLevel = prev.remainders;

  const keptItems: Tree[] = [];
  const keptSrc: number[] = [];
  for (let i = 0; i < prev.items.length; i++) {
    if (ignoreRemOfLevel.has(i)) continue;
    keptItems.push(prev.items[i]);
    keptSrc.push(prev.srcIdx[i] ?? i);
  }
  const units = splitToUnits(keptItems, k, base, keptSrc);
  const ps = is910
    ? findPS910(units, rowDepth, opts.psExcludeFirstAtZero ?? false, base)
    : findPS(units.map((u) => u.inners), base);

  const outItems: Tree[] = [];
  const rightLeg: number[] = [];
  const srcIdx: number[] = [];
  const colLabels: number[][] = [];
  const ids: number[] = [];
  const keptStartIndices: number[] = [];
  const vLen = Math.max(1, opts.seqOrder ?? 1);

  for (let ui = 0; ui < units.length; ui++) {
    const u = units[ui];
    if (u.inners.length === 0) continue;
    let startIdx = -1;
    if (ps !== undefined) {
      if (is910) {
        for (let j = u.inners.length - 1; j >= 0; j--) {
          if (compareFosTree(u.inners[j], ps, base) === 0) { startIdx = j; break; }
        }
        if (startIdx < 0) {
          // 335 没有 PS_k 时：保留末内项祖先链上最左边的大于 PS_k 的项及以右
          const inParents = u.inners.map((_, j) => parentInInnerList(u.inners, j, base));
          const chain: number[] = [];
          let cur = u.inners.length - 1;
          while (cur >= 0) { chain.push(cur); cur = inParents[cur]; }
          const leftMostGt = chain.filter((idx) => compareFosTree(u.inners[idx], ps, base) > 0).pop();
          startIdx = leftMostGt !== undefined ? leftMostGt : u.inners.length - 1;
        }
      } else {
        for (let j = u.inners.length - 1; j >= 0; j--) {
          if (compareFosTree(u.inners[j], ps, base) === 0) { startIdx = j; break; }
        }
      }
    }
    if (startIdx < 0) {
      // 没有 PS（或 PS 不在该项内）：保留最右边的等于首内项的内项及以右
      for (let j = u.inners.length - 1; j >= 0; j--) {
        if (compareFosTree(u.inners[j], u.inners[0], base) === 0) { startIdx = j; break; }
      }
    }
    if (startIdx < 0) startIdx = 0;
    keptStartIndices.push(startIdx);
    const kept = u.inners.slice(startIdx).map(cloneTree);
    if (kept.length === 0) continue;
    outItems.push(seqFromInners(kept));
    // 右腿连向上一行来源项（301 同列 d(#,c,O)），来源取单位所在上一行项
    const rIdx = Math.min(prev.items.length - 1, Math.max(0, u.prevIdx));
    rightLeg.push(rIdx);
    srcIdx.push(u.prevIdx);
    const baseCol = prev.colLabels[rIdx] ? prev.colLabels[rIdx].slice() : [rIdx + 1, ...Array(Math.max(0, vLen - 1)).fill(0)];
    // 358: 内项列标 = 将来源列标中最左边的 0 改成内项序号（取 1 基序号）
    const zPos = baseCol.indexOf(0);
    if (zPos >= 0) baseCol[zPos] = startIdx + 1;
    colLabels.push(baseCol);
    ids.push(nextItemId());
  }

  const leftLeg = rightLeg.map((r) => (r >= 0 && prev.parents[r] !== undefined ? prev.parents[r] : -1));
  const parents = computeRowParents(outItems, srcIdx, prev, base, colLabels);
  // 父项关系若同列约束筛空，回退到按内项序列值右最左小（保持与原序列顺序和父项关系）
  for (let i = 0; i < outItems.length; i++) {
    if (parents[i] < 0) {
      for (let j = i - 1; j >= 0; j--) {
        if (compareFosArray(innerArrFos(outItems[j], base), innerArrFos(outItems[i], base), base) < 0 || compareFosTree(outItems[j], outItems[i], base) < 0) {
          parents[i] = j;
          break;
        }
      }
    }
  }

  const lastIdx = ps !== undefined ? units.length - 1 : 0;
  void lastIdx;
  let preLastIdx = 0;
  if (ps !== undefined && units.length) {
    const inL = units[units.length - 1].inners;
    for (let j = inL.length - 1; j >= 0; j--) if (compareFosTree(inL[j], ps, base) === 0) { preLastIdx = j; break; }
  }

  const newRow: Row & { psInfo: { ps: Tree; lastIdx: number; outerLen: number } } = {
    items: outItems,
    ids,
    parents,
    rightLeg,
    leftLeg,
    remainders: new Set(),
    colLabels,
    srcIdx,
    remKinds: outItems.map(() => ['none'] as RemKind[]),
    psInfo: { ps: ps ?? 1, lastIdx: preLastIdx, outerLen: prev.items.length },
  };
  // 原本是余项的元素在取次序列后若得到保留则仍是余项（272/395）
  for (let i = 0; i < newRow.items.length; i++) {
    if (keptStartIndices.length === 0) break;
    const origPrevIdx = findOrigPrevIndex(prev, newRow.srcIdx[i]);
    if (origPrevIdx >= 0 && prev.remainders.has(origPrevIdx)) newRow.remainders.add(i);
  }
  return newRow;
}

function findOrigPrevIndex(prev: Row, src: number): number {
  for (let i = 0; i < prev.srcIdx.length; i++) if (prev.srcIdx[i] === src) return i;
  return src < prev.items.length ? src : -1;
}

/** k 阶次序列的内项序列结果（供重合加法内部比较两个次序列大小，不伪造、不拍平）。 */
export function kthSubseqItems(items: Tree[], k: number, base: 0 | 1 = 1, variant = '812'): Tree[] {
  if (items.length === 0) return [];
  const fakeRow = makeRootRow(items, base, Math.max(1, k));
  const next = subsequenceRow(fakeRow, { k: Math.max(1, k), rowDepth: 1, leafBase: base, variant, seqOrder: Math.max(1, k) });
  return next.items.map(cloneTree);
}

/** 根集：由末项内项逐步删末内项直到最小根项（最小根项在内项列表中的长度 minRootLen 由调用方给定）。 */
export function rootSetPrefixes(lastItem: Tree, minRootLen: number, base: 0 | 1 = 1): Tree[][] {
  const inners = innerArrFos(lastItem, base);
  const set: Tree[][] = [];
  const target = Math.max(0, Math.min(minRootLen, inners.length));
  for (let len = inners.length; len >= target; len--) {
    set.push(inners.slice(0, len).map(cloneTree));
  }
  if (set.length === 0) set.push([]);
  return set;
}

export function rootSetOfItem(lastItem: Tree, leafBase: 0 | 1 = 1, minRootLen?: number): Tree[][] {
  const inners = innerArrFos(lastItem, leafBase);
  const fallbackMin = minRootLen ?? Math.max(0, inners.length - 1);
  return rootSetPrefixes(lastItem, fallbackMin, leafBase as 0 | 1);
}

export function inRootSet(item: Tree, rootSet: Tree[][], leafBase: 0 | 1 = 1): boolean {
  const inner = innerArrFos(item, leafBase);
  for (const r of rootSet) {
    if (compareFosArray(inner, r, leafBase as 0 | 1) === 0) return true;
  }
  return false;
}

/** 同阶重合加法 a +_p b（a、b 为内项列表/序列，142/177/284/346）。 */
export function overlapAddSame(a: Tree[], b: Tree[], order = 1, version = '812', subOrder?: number, base: 0 | 1 = 1): Tree[] {
  if (a.length === 0) return b.map(cloneTree);
  let ov = 0;
  const maxOv = Math.min(a.length, b.length);
  for (let x = maxOv; x >= 1; x--) {
    let ok = true;
    for (let j = 0; j < x; j++) {
      if (compareFosTree(a[a.length - x + j], b[j], base) !== 0) { ok = false; break; }
    }
    if (ok) { ov = x; break; }
  }
  if (version === '911') {
    // 407: C(1~k)=A(1~k), C(k+a)=B(a)；C 去掉部分末项后等于 A 的最小 k 为 a.length
    return [...a.map(cloneTree), ...b.map(cloneTree)];
  }
  const bTail = b.slice(ov);
  // 346: B 重合以右部分的 [B的阶数减1] 阶次序列 与 完整 B 的同阶次序列 比较
  const bOrder = order;
  const sK = subOrder ?? Math.max(1, bOrder - 1);
  const tailSub = kthSubseqItems(bTail, Math.max(1, sK), base, version);
  const fullSub = kthSubseqItems(b, Math.max(1, sK), base, version);
  const useTail = bTail.length > 0 && compareFosArray(tailSub, fullSub, base) > 0;
  return [...a.map(cloneTree), ...(useTail ? bTail : b).map(cloneTree)];
}

export type OverlapAddFn = (a: Tree[], b: Tree[], order: number) => Tree[];

/** 不同阶重合加法 a +_p b（178-179 / 285-286 / 347 舍弃法）。输入 a,b 为 k+1 阶项序列（每项为 Tree），拆为 k 阶项序列后组合。 */
export function overlapAddDiff(a: Tree[], b: Tree[], level: number, version = '812', base: 0 | 1 = 1, subOrder?: number): Tree[] {
  const k = Math.max(1, level);
  // 把 a、b 拆为 k 阶项序列（每个 k 阶项是 Tree，其内项列表保持为数组值）
  const toKItems = (seq: Tree[]): Tree[] => {
    const out: Tree[] = [];
    const walk = (t: Tree) => {
      if (itemOrderFos(t, base) > k && Array.isArray(t) && t.length) {
        for (const ch of t) walk(ch);
      } else {
        out.push(seqFromInners(innerArrFos(t, base)));
      }
    };
    seq.forEach(walk);
    return out;
  };
  const seqA = toKItems(a);
  const seqB = toKItems(b);
  if (seqB.length === 0) return a.map(cloneTree);
  if (seqA.length === 0) return b.map(cloneTree);

  // b 在 k 阶项序列中的父项下标（内项序列的父项关系）
  const parentB: number[] = seqB.map((x, j) => {
    for (let p = j - 1; p >= 0; p--) {
      if (compareFosTree(seqB[p], x, base) < 0) return p;
    }
    return -1;
  });

  const combine = (remA: Tree[]): Tree[] => {
    if (remA.length === 0) return seqB.map(cloneTree);
    const C: Tree[] = [];
    for (let j = 0; j < seqB.length; j++) {
      const bIn = innerArrFos(seqB[j], base);
      let aSideIn: Tree[];
      if (j === 0) {
        aSideIn = innerArrFos(remA[remA.length - 1], base);
      } else {
        const pb = parentB[j];
        // 347 括号注：C 的父项到 C 的距离与 B 的相同 -> C 中对应父项位置的结果（若 j 的根级父项则退到 remA 末项）
        const srcParentItem = pb >= 0 ? C[pb] : remA[remA.length - 1];
        aSideIn = innerArrFos(srcParentItem, base);
      }
      const combIn = version === '911' && j === 0
        ? overlapAddDiffInner911(remA, seqB[j], k, base)
        : overlapAddSame(aSideIn, bIn, k, version, subOrder, base);
      C.push(seqFromInners(combIn));
    }
    return [...remA.map(cloneTree), ...C.map(cloneTree)];
  };

  for (let cut = seqA.length; cut >= 1; cut--) {
    const remA = seqA.slice(0, seqA.length - cut);
    const deleted = seqA.slice(seqA.length - cut);
    const full = combine(remA);
    const tail = full.slice(remA.length);
    if (cut >= seqA.length) return seqB.map(cloneTree); // a 全删则 a+_p b = b
    // deleted 被 tail 还原（前缀匹配或顺序子序列匹配）且还有多余项
    if (tail.length > deleted.length) {
      let matchPrefix = true;
      for (let i = 0; i < deleted.length; i++) {
        if (compareFosTree(tail[i], deleted[i], base) !== 0) { matchPrefix = false; break; }
      }
      if (matchPrefix) return full;
      // 子序列匹配
      let p = 0;
      for (const t of tail) {
        if (p < deleted.length && compareFosTree(t, deleted[p], base) === 0) p++;
      }
      if (p === deleted.length) return full;
    }
  }
  return combine(seqA);
}

function overlapAddDiffInner911(remA: Tree[], b0: Tree, k: number, base: 0 | 1): Tree[] {
  const lastIn = innerArrFos(remA[remA.length - 1], base);
  return overlapAddSame(lastIn, innerArrFos(b0, base), k, '812', undefined, base);
}

/** FOS911 3.3① 左腿规则（407）：n_s=2 时左腿指向展开前左腿的父项；n_s>2 时不变。 */
export function adjustLeftLeg911(beforeLeftLegIndex: number, parentOfLeftLegIndex: number, ns: number): number {
  return ns === 2 ? parentOfLeftLegIndex : beforeLeftLegIndex;
}
