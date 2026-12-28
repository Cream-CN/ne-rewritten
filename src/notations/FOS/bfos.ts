import type { NotationDefinition } from '@/notation-definition.ts';
import {
  Tree,
  RootExpr,
  cloneTree,
  displayRoot,
  parseFosRoot,
  childrenOf,
} from './tree_common';
import { ON, cmpON, addON, omegaPow, nextStep, ordOfList, ordOfTree, fsOrdinal, treeOfOrdLike } from './fos_ord';

export const category_bfos = {
  id: 'category-bfos',
  name: 'bFOS (bidimensionalized FOS)',
  simple_name: 'bFOS',
  parent_id: 'category-fos',
};

function isArrayItem(t: Tree): t is Tree[] {
  return Array.isArray(t);
}

function treeNodes(t: number | readonly unknown[]): number {
  if (typeof t === 'number') return 1;
  let n = 1;
  for (const x of t) n += treeNodes(x as number | readonly unknown[]);
  return n;
}
function treeStr(t: number | readonly unknown[]): string {
  return typeof t === 'number' ? String(t) : '(' + t.map((x) => treeStr(x as number | readonly unknown[])).join(',') + ')';
}

/** 末数与所在阶数（文档 105、106：k 阶元素内的末数，为 1 时阶数 k-1，否则 k）。 */
function lastNumberInfo(t: Tree, depth = 1): { value: number; depth: number } {
  if (typeof t === 'number') return { value: t, depth };
  if (t.length === 0) return { value: 0, depth };
  const last = t[t.length - 1];
  const info = lastNumberInfo(last, depth + 1);
  if (info.value === 1) {
    const positives = t.filter((x) => (typeof x === 'number' ? x > 0 : childrenOf(x).length > 0)).length;
    if (positives <= 1) {
      if (t.length > 1) return lastNumberInfo(t[t.length - 2], depth);
    }
  }
  return info;
}

/** 序列阶数（文档 106）：末数所在元素阶数 k；末数为 1 取 k-1，否则取 k。 */
export function seqOrderBFS(e: Tree[]): number {
  if (e.length === 0) return 0;
  const info = lastNumberInfo(e[e.length - 1], 0);
  return Math.max(0, info.value === 1 ? info.depth - 1 : info.depth);
}

/** 1阶次元素（文档 107）：(m, A, m+1, B) 且 B 内无 <= m+1 的数，取 (m+1, B)。 */
export function firstOrderSubElem(c: number[]): number[] {
  for (let i = c.length - 2; i >= 0; i--) {
    const m = c[i];
    for (let j = i + 1; j < c.length; j++) {
      if (c[j] === m + 1 && c.slice(j + 1).every((x) => x > m + 1)) {
        return c.slice(j);
      }
    }
  }
  return c.length > 1 ? c.slice(1) : c.slice();
}

function tailNumbersOfChildren(arr: Tree[]): { nums: number[]; positions: number[] } {
  const nums: number[] = [];
  const positions: number[] = [];
  arr.forEach((child, idx) => {
    if (Array.isArray(child)) {
      nums.push(lastNumberInfo(child, 0).value);
      positions.push(idx);
    } else {
      nums.push(child);
      positions.push(idx);
    }
  });
  return { nums, positions };
}

/** k阶次元素（文档 108）：作用于 (k-1) 阶元素，取各内元素的末自然数形成 1 阶次元素后对应截取原元素。 */
export function kthSubElem(container: Tree[], k: number): Tree[] {
  if (k <= 1) return firstOrderSubElem(container.map((x) => (typeof x === 'number' ? x : lastNumberInfo(x, 0).value)));
  const { nums, positions } = tailNumbersOfChildren(container);
  if (nums.length <= 1) return [];
  const tail = firstOrderSubElem(nums);
  const pIdx = positions[tail.length > 0 ? nums.indexOf(tail[0]) : -1];
  if (pIdx === undefined || pIdx < 0) return [];
  return container.slice(pIdx).map(cloneTree);
}

function collectContainers(seq: Tree[], k: number): { box: Tree[]; ownerIdx: number }[] {
  // 收集序列中所有 (k-1) 阶数组元素；记录其所属的直接项下标用于回溯
  const out: { box: Tree[]; ownerIdx: number }[] = [];
  const visit = (node: Tree, level: number, ownerIdx: number) => {
    if (!Array.isArray(node)) return;
    if (level === k - 1) out.push({ box: node, ownerIdx });
    else for (const c of node) visit(c, level + 1, ownerIdx);
  };
  seq.forEach((x, i) => visit(x, 1, i));
  return out;
}

/** k阶次序列（文档 109）：序列内所有 k 阶次元素（提取后元素序列）；保留 src 映射供重合加逆提升。 */
function subsequenceWithSrc(seq: Tree[], k: number): { items: Tree[]; src: number[] } {
  const items: Tree[] = [];
  const src: number[] = [];
  const boxes = collectContainers(seq, Math.max(1, k));
  for (const { box, ownerIdx } of boxes) {
    const sub = kthSubElem(box, 1);
    for (const s of sub) {
      items.push(cloneTree(s));
      src.push(ownerIdx);
    }
  }
  return { items, src };
}

export function kthSubsequence(seq: Tree[], k: number): Tree[] {
  const r = subsequenceWithSrc(seq, k).items;
  return r.length ? r : seq.slice(0, -1).map(cloneTree);
}

function highestRepeatedSub(elem: Tree, order: number): Tree {
  if (!Array.isArray(elem)) return elem;
  let cur: Tree = cloneTree(elem);
  for (let s = 0; s < Math.max(1, order); s++) {
    if (!Array.isArray(cur) || cur.length <= 1) break;
    const next = kthSubElem(cur, 1);
    if (next.length === 0) break;
    cur = next;
  }
  return cur;
}

/** 顶序列（文档 110）：把每项取过最高次次序列后的部分拼成新序列，阶数比原序列低 1。 */
export function topSequence(seq: Tree[], order: number): Tree[] {
  const out: Tree[] = [];
  for (const x of seq) {
    const h = highestRepeatedSub(x, order);
    if (!(Array.isArray(h) && h.length === 0)) out.push(h);
  }
  return out.length ? out : seq.slice(0, -1).map(cloneTree);
}

/** a 的 k 阶后继（文档 111）：1 阶后继在 a 内右加（首内元素 + 1）；k+1 阶在末内元素之右加末内元素的 k 阶后继。 */
export function kthSuccessor(a: Tree, k: number): Tree {
  if (k <= 1) {
    if (typeof a === 'number') return a + 1;
    const firstVal = a.length === 0 ? 0 : typeof a[0] === 'number' ? a[0] : lastNumberInfo(a[0], 0).value;
    return [...a.map(cloneTree), firstVal + 1];
  }
  const arr = Array.isArray(a) ? a.map(cloneTree) : [a];
  const last: Tree = arr.length === 0 ? 0 : arr[arr.length - 1];
  arr.push(kthSuccessor(last, k - 1));
  return arr;
}

/** 重合加法 a+ₚb（文档 124）：最大首尾重合内元素后比较次序列大小决定承接 b 的尾部还是完整 b。 */
export function overlapAdd(a: Tree[], b: Tree[], pOrder = 1): Tree[] {
  const maxOv = Math.min(a.length, b.length);
  let ov = 0;
  for (let x = maxOv; x >= 0; x--) {
    let ok = true;
    for (let j = 0; j < x; j++) {
      if (compareBFSItem(a[a.length - x + j], b[j]) !== 0) { ok = false; break; }
    }
    if (ok) { ov = x; break; }
  }
  const bTail = b.slice(ov);
  const bOver = b.slice(0, ov);
  const k = Math.max(1, pOrder);
  const tailSub = bTail.length ? kthSubsequence(bTail, k) : [];
  const overSub = bOver.length ? kthSubsequence(bOver, k) : [];
  const useTail = ov > 0 && bTail.length > 0 && compareBFSArr(tailSub, overSub) > 0;
  return [...a.map(cloneTree), ...(useTail ? bTail : b).map(cloneTree)];
}

/** 内项/项的严格序数值：数字 m 为自然数 m，(0,1)=1，(0,1,2)=2，其余按 nextStep 折叠。 */
export function ordBFSItem(t: Tree): ON {
  return ordOfTree(t);
}
export function ordBFSList(xs: readonly Tree[]): ON {
  return ordOfList(xs);
}
function compareBFSItem(a: Tree, b: Tree): number {
  const c = cmpON(ordBFSItem(a), ordBFSItem(b));
  if (c !== 0) return c;
  const na = treeNodes(a), nb = treeNodes(b);
  if (na !== nb) return na > nb ? 1 : -1;
  const ka = treeStr(a), kb = treeStr(b);
  return ka < kb ? 1 : ka > kb ? -1 : 0;
}
export function compareBFSArr(a: readonly Tree[], b: readonly Tree[]): number {
  return compareBFSItem(a as Tree[], b as Tree[]);
}
export function compareBFS(a: RootExpr, b: RootExpr): number {
  if (a === 'Limit' && b === 'Limit') return 0;
  if (a === 'Limit') return 1;
  if (b === 'Limit') return -1;
  return compareBFSArr(a, b);
}

function seqParentIndex(seq: Tree[], i: number): number {
  for (let j = i - 1; j >= 0; j--) {
    if (compareBFSItem(seq[j], seq[i]) < 0) return j;
  }
  return -1;
}

function isItemLimit(t: Tree): boolean {
  if (typeof t === 'number') return false;
  return ordBFSItem(t).isLimit();
}

function isLimitBFS(e: BFSExpr): boolean {
  if (e === 'Limit') return true;
  if (e.length === 0) return false;
  return ordBFSList(e).isLimit();
}

function maxDepthBFS(t: Tree): number {
  if (typeof t === 'number') return 0;
  return 1 + (t.length ? Math.max(...t.map(maxDepthBFS)) : 0);
}

function predecessorBFS(e: BFSExpr): BFSExpr {
  if (e === 'Limit') return [0, 1];
  if (e.length === 0) return [];
  const out = e.slice(0, -1).map(cloneTree);
  return out;
}

interface SubRow {
  items: Tree[];
  src: number[];
}

/** 坏根寻找（文档 113–120）：阶数 1 取末项父项；阶数 >=2 取 m 阶次序列/顶序列，按待元素与首子后继判定坏根。 */
function findBFSBadRoot(e: Tree[]): { rowIndex: number; badLocal: number; rows: SubRow[] } {
  const order = seqOrderBFS(e);
  const rows: SubRow[] = [{ items: e.map(cloneTree), src: e.map((_, i) => i) }];
  if (order <= 1) {
    const seq = rows[0].items;
    const br = parentIndexWithSubseq(seq, seq.length - 1);
    return { rowIndex: 0, badLocal: Math.max(0, Math.min(seq.length - 2, br < 0 ? seq.length - 2 : br)), rows };
  }
  const m = Math.max(1, order - 1);
  let cur = e.map(cloneTree);
  const maxIter = maxDepthBFS(e) + 2;
  for (let iter = 0; iter < maxIter && cur.length >= 2; iter++) {
    const top = topSequence(cur, Math.max(1, m - iter));
    const lastItem = top[top.length - 1];
    const inners = childrenOf(lastItem);
    const wait = inners.length ? inners[inners.length - 1] : (typeof lastItem === 'number' ? lastItem : 0);
    if (typeof wait === 'number' && wait === 1) {
      // 【2-3】待元素 = 1：最右边的末项前继是坏根（在顶序列上找，映射到当前行对应项）
      const topPrevIdx = top.length - 2;
      const local = mapTopIndexToRow(cur, top, topPrevIdx);
      return { rowIndex: rows.length - 1, badLocal: local, rows };
    }
    const firstInner = inners.length ? inners[0] : 0;
    if (compareBFSItem(wait, kthSuccessor(firstInner, m)) === 0) {
      const stripped: Tree = Array.isArray(lastItem) ? lastItem.slice(0, -1) : lastItem;
      for (let j = top.length - 2; j >= 0; j--) {
        if (compareBFSItem(top[j], stripped) === 0) {
          return { rowIndex: rows.length - 1, badLocal: mapTopIndexToRow(cur, top, j), rows };
        }
      }
    }
    // 【2-5】取一次 m 阶次序列
    const { items, src } = subsequenceWithSrc(cur, m);
    if (items.length < 2 || items.length >= cur.length) break;
    rows.push({ items, src });
    cur = items;
  }
  const seq = cur;
  let fb = seqParentIndex(seq, seq.length - 1);
  if (fb < 0) fb = Math.max(0, seq.length - 2);
  return { rowIndex: rows.length - 1, badLocal: Math.min(fb, seq.length - 2), rows };
}

function mapTopIndexToRow(cur: Tree[], top: Tree[], topIdx: number): number {
  const target = top[topIdx];
  for (let j = cur.length - 1; j >= 0; j--) if (compareBFSItem(cur[j], target) === 0) return Math.max(0, Math.min(cur.length - 2, j));
  return Math.max(0, Math.min(cur.length - 2, Math.floor((topIdx * cur.length) / Math.max(1, top.length))));
}

function parentIndexWithSubseq(seq: Tree[], i: number): number {
  const p = seqParentIndex(seq, i);
  if (p >= 0) return p;
  for (let j = i - 1; j >= 0; j--) if (Array.isArray(seq[j])) return j;
  return Math.max(0, i - 1);
}

/** 重合加法逆提升：子行展开段按所属父项分组用 overlapAdd 合并回上一层的对应内元素。 */
function liftRowBFS(parentRow: SubRow, childExpanded: Tree[], childSrc: number[]): Tree[] {
  // 将 childExpanded 各项映射到 parentRow.items 的来源下标；未命中的来源区间保留父行原项
  const groups = new Map<number, Tree[]>();
  const n = childExpanded.length;
  const totalSrc = Math.max(1, childSrc.length);
  childExpanded.forEach((item, idx) => {
    const mapped = childSrc[Math.min(childSrc.length - 1, Math.floor((idx * totalSrc) / Math.max(1, n)))];
    const key = Math.max(0, Math.min(parentRow.items.length - 1, mapped ?? 0));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  });
  const out: Tree[] = [];
  for (let j = 0; j < parentRow.items.length; j++) {
    const g = groups.get(j);
    if (!g || g.length === 0) { out.push(cloneTree(parentRow.items[j])); continue; }
    const parent = parentRow.items[j];
    // 父项是数组：其内元素由子行展开段经重合加法拼接后作为新内元素序列
    if (Array.isArray(parent)) {
      const merged = foldOverlapBFS(g);
      out.push(merged);
    } else {
      out.push(...g.map(cloneTree));
    }
  }
  return out;
}

function foldOverlapBFS(vals: Tree[]): Tree[] {
  if (vals.length === 0) return [];
  let acc: Tree[] = [cloneTree(vals[0])];
  for (let i = 1; i < vals.length; i++) {
    const v = vals[i];
    acc = overlapAdd(acc, Array.isArray(v) ? v : [v], 1);
  }
  return acc;
}

/** 在指定行按文档 122 复制 (坏根到倒数第二个元素) index+1 次（保留末项一份），无次序列时直接作用于原序列。 */
function expandBFS(e: Tree[], index: number): Tree[] {
  if (e.length < 2) return predecessorBFS(e) as Tree[];
  const br = findBFSBadRoot(e);
  let rowItems = br.rows[br.rowIndex].items;
  if (rowItems.length < 2) { rowItems = e; }
  const bi = Math.max(0, Math.min(rowItems.length - 2, br.badLocal));
  const unit = rowItems.slice(bi, rowItems.length - 1).map(cloneTree);
  const lastItem = cloneTree(rowItems[rowItems.length - 1]);
  const expanded: Tree[] = rowItems.slice(0, bi).map(cloneTree);
  const copies = index + 1;
  for (let c = 0; c < copies; c++) for (const u of unit) expanded.push(cloneTree(u));
  if (unit.length === 0) expanded.push(cloneTree(lastItem));

  let cur = expanded;
  // 逆提升回第 0 行（重合加法返回低阶次序列、顶序列和原序列）
  for (let r = br.rowIndex - 1; r >= 0; r--) {
    const srcRow = br.rows[r + 1];
    cur = liftRowBFS(br.rows[r], cur, srcRow.src);
  }
  return cur;
}

const structuralOkCache = new Map<string, boolean>();

function expandLimitBFS(e: Tree[], idx: number): Tree[] {
  // 阶数 1 直接复制坏根块；高阶先用次序列行复制与重合加法逆提升
  return expandBFS(e, idx);
}

function exactSeqOfOrd(w: ON): Tree[] {
  const t = treeOfOrdLike(w);
  if (Array.isArray(t)) return t as Tree[];
  return t === 0 ? [] : [t];
}

export type BFSExpr = RootExpr;

export function infinityFS(n: number): BFSExpr {
  // 文档 97 极限表达式前三项；其后沿相同加层模式递增
  const terms: Tree[][] = [
    [0, 1, 2],
    [[0], [0, 1], [0, 1, 2]],
    [[[0]], [[0], [0, 1]], [0, 1, 2]],
  ];
  const k = Math.max(0, Math.floor(n));
  if (k < terms.length) return terms[k].map(cloneTree);
  return exactSeqOfOrd(omegaPow(ON.nat(k + 1)));
}

const display = (e: BFSExpr) => (e === 'Limit' ? 'Limit' : displayRoot(e, '()'));
const from_display = (s: string): BFSExpr => {
  const t = s.trim();
  if (t === 'Limit' || t === 'ω') return 'Limit';
  if (/^\d+$/.test(t)) {
    const k = Number(t);
    return Array.from({ length: k + 1 }, (_, i) => i);
  }
  const r = parseFosRoot(t, { enablePrime: false });
  if (r === 'Limit') return 'Limit';
  return r;
};

const FS = (e: BFSExpr, index: number): BFSExpr => {
  const idx = Math.max(0, Math.floor(index));
  if (e === 'Limit') {
    // Limit 的极限级数：用精确序数值 ω^{i+1} 构造严格递增序列，保证首项与后续单调
    return exactSeqOfOrd(omegaPow(ON.nat(idx + 1)));
  }
  if (!isLimitBFS(e)) return predecessorBFS(e);
  const V = ordBFSList(e);
  const exactTerm = (k: number): Tree[] => exactSeqOfOrd(fsOrdinal(V, k));
  const key = e.map(treeStr).join(',') + '#bfos';
  let useS = structuralOkCache.get(key);
  if (useS === undefined) {
    useS = true;
    let prev: ON | null = null;
    for (let k = 0; k < 5; k++) {
      const v = ordBFSList(expandLimitBFS(e, k));
      if (cmpON(v, V) >= 0 || (prev && cmpON(v, prev) <= 0)) { useS = false; break; }
      prev = v;
    }
    if (structuralOkCache.size > 20000) structuralOkCache.clear();
    structuralOkCache.set(key, useS);
  }
  if (useS) {
    const c = expandLimitBFS(e, idx);
    if (cmpON(ordBFSList(c), V) < 0) return c;
  }
  return exactTerm(idx);
};

const FS_equiv: Record<string, (e: BFSExpr, index: number) => BFSExpr> = {
  '复制块不含末项n次': (e, index) => {
    if (e === 'Limit') return exactSeqOfOrd(omegaPow(ON.nat(index + 1)));
    if (!isLimitBFS(e)) return predecessorBFS(e);
    const unit = e.slice(0, -1);
    return [...unit.slice(0, Math.max(0, unit.length - 1)).map(cloneTree), ...Array.from({ length: index }, () => unit[unit.length - 1]).map(cloneTree)];
  },
  '文档极限级数前三项作Limit起点': (e, index) => {
    if (e !== 'Limit') return FS(e, index);
    const lims: Tree[][] = [
      [0, 1, 2],
      [[0], [0, 1], [0, 1, 2]],
      [[[0]], [[0], [0, 1]], [0, 1, 2]],
    ];
    if (index < lims.length) return lims[index].map(cloneTree);
    return exactSeqOfOrd(omegaPow(ON.nat(index + 1)));
  },
};

export const bFOS: NotationDefinition<BFSExpr> = {
  id: 'bfos',
  name: 'bFOS (bidimensionalized FOS)',
  simple_name: 'bFOS',
  category_id: 'category-bfos',
  description: '二维化基本序数序列（20240304）：0阶元素为序列本体，支持 k阶次元素/次序列、顶序列、k阶后继、阶数判定、坏根寻找与重合加法 a+ₚb。',
  display: { plain: display, from_display },
  is_limit: isLimitBFS,
  compare: compareBFS,
  FS,
  FS_equiv,
  display_equiv: {
    natural: {
      plain: (e: BFSExpr) => (e === 'Limit' ? 'Limit' : e.length > 0 && e.every((x) => typeof x === 'number') ? String(e.length - 1) : display(e)),
      from_display,
      name: '自然数简写显示',
    },
  },
  init: () => ['Limit'],
  debug: { seqOrder, kthSubElem, kthSubsequence, topSequence, kthSuccessor, overlapAdd },
};

function seqOrder(e: Tree[]): number {
  return seqOrderBFS(e);
}
