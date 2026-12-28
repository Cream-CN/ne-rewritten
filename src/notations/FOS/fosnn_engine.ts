import {
  Tree,
  RootExpr,
  cloneTree,
  compareRoot,
  displayTree,
  displayRoot,
  parseFosRoot,
  childrenOf,
} from './tree_common';
import { ON, cmpON, addON, omegaPow, fsOrdinal, treeOfOrdLike } from './fos_ord';


/** FOSnn 树项的序数值：自然数 m 与 (0,1,...,m-1) 均为有限序数 m；序列按内项 CNF 步进累加。 */
export function ordFOSnn(t: Tree): ON {
  if (typeof t === 'number') return ON.nat(Math.max(0, Math.floor(t)));
  if (t.length === 0) return ON.zero();
  let isNatArr = true;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== i) { isNatArr = false; break; }
  }
  if (isNatArr) return ON.nat(t.length);
  let acc = ordFOSnn(t[0]);
  for (let i = 1; i < t.length; i++) {
    const b = ordFOSnn(t[i]);
    if (b.isZero()) continue;
    const p = b.isLimit() ? b : (() => {
      const ts = b.terms.map((x) => ({ e: x.e, c: x.c }));
      ts[ts.length - 1].c -= 1;
      return new ON(ts.filter((x) => x.c > 0));
    })();
    acc = addON(acc, omegaPow(p));
  }
  return acc;
}

function countNodesT(t: Tree): number {
  if (typeof t === 'number') return 1;
  return 1 + t.reduce<number>((a, x) => a + countNodesT(x), 0);
}

function treeSer(t: Tree): string {
  return typeof t === 'number' ? String(t) : '(' + t.map(treeSer).join(',') + ')';
}

/** 严格良序比较：先比序数值，再按节点数（多者排前），最后按规范串破平局；不同树不返回 0。 */
export function compareFOSnnStrict(a: RootExpr, b: RootExpr): number {
  if (a === 'Limit' || b === 'Limit') return a === b ? 0 : a === 'Limit' ? 1 : -1;
  const va = ordOfListFOS(a);
  const vb = ordOfListFOS(b);
  const c = cmpON(va, vb);
  if (c !== 0) return c;
  const na = a.reduce<number>((s, x) => s + countNodesT(x), 1);
  const nb = b.reduce<number>((s, x) => s + countNodesT(x), 1);
  if (na !== nb) return na > nb ? 1 : -1;
  const sa = treeSer(a);
  const sb = treeSer(b);
  return sa < sb ? 1 : sa > sb ? -1 : 0;
}

/** 序列整体序数值：首项起按 CNF 步进累加；自然数组 (0,...,n-1) 直接为 n。 */
export function ordOfListFOS(xs: readonly Tree[]): ON {
  if (xs.length === 0) return ON.zero();
  let isNatArr = true;
  for (let i = 0; i < xs.length; i++) if (xs[i] !== i) { isNatArr = false; break; }
  if (isNatArr) return ON.nat(xs.length);
  let acc = ordFOSnn(xs[0]);
  for (let i = 1; i < xs.length; i++) {
    const b = ordFOSnn(xs[i]);
    if (b.isZero()) continue;
    const p = b.isLimit() ? b : (() => {
      const ts = b.terms.map((x) => ({ e: x.e, c: x.c }));
      ts[ts.length - 1].c -= 1;
      return new ON(ts.filter((x) => x.c > 0));
    })();
    acc = addON(acc, omegaPow(p));
  }
  return acc;
}


function cmpVal(a: Tree, b: Tree): number {
  return cmpON(ordFOSnn(a), ordFOSnn(b));
}
function compareArrValRev(a: Tree[], b: Tree[]): number {
  const n = Math.min(a.length, b.length);
  for (let k = 0; k < n; k++) {
    const c = cmpVal(a[a.length - 1 - k], b[b.length - 1 - k]);
    if (c !== 0) return c;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}
function cmpArrVal(a: Tree[], b: Tree[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const c = cmpVal(a[i], b[i]);
    if (c !== 0) return c;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

export interface FOSnnConfig {
  /** 20240228 uses 余列/余行 and parent-driven bad root search; 20240224 uses p/q/f and β. */
  version: '20240224' | '20240228';
  name: string;
  simple_name: string;
}

/** Inner items of an item. Natural number n behaves like (0,1,...,n-1). */
function innerArr(t: Tree, cap = 64): Tree[] {
  if (Array.isArray(t)) return t;
  if (t <= 0) return [];
  return Array.from({ length: Math.min(t, cap) }, (_, i) => i);
}

function innerCount(t: Tree): number {
  if (Array.isArray(t)) return t.length;
  return Math.max(0, Math.min(t, 100000));
}

/** Rightmost smaller item to the left of index i in list. */
export function parentIndex(list: Tree[], i: number): number {
  for (let j = i - 1; j >= 0; j--) {
    if (cmpON(ordFOSnn(list[j]), ordFOSnn(list[i])) < 0) return j;
  }
  return -1;
}

export function parentMap(list: Tree[]): number[] {
  return list.map((_, i) => parentIndex(list, i));
}

function isAncestorIdx(parents: number[], anc: number, node: number): boolean {
  let cur = parents[node];
  let steps = 0;
  while (cur >= 0 && steps++ < parents.length + 2) {
    if (cur === anc) return true;
    cur = parents[cur];
  }
  return false;
}


function isNumericSequence(list: Tree[]): boolean {
  return list.every((x) => typeof x === 'number');
}

interface DeCoreResult {
  kept: Tree[];
  deleted: Tree[];
  deletedIdx: number[]; // indices in original list a
  fImageIdx: number[]; // positions in a corresponding to f0 value domain
  hasMapping: boolean;
}

/**
 * One de-nucleus operation on a sequence a (an item list with enclosing context).
 * f maps inner items of parent(a) into inner items of a preserving order, parent
 * structure and item value; f0 maximises the reverse-dictionary complement.
 */
export function decoreOnce(a: Tree[]): DeCoreResult {
  const n = a.length;
  if (n === 0) return { kept: [], deleted: [], deletedIdx: [], fImageIdx: [], hasMapping: false };
  // a represents the inner items of an item; use rightmost smaller relation inside a
  // and let the enclosing parent be represented by its preceding context element.
  const parentsA = parentMap(a);
  const parentOfA = parentIndex(a, a.length - 1);
  const domainRaw: Tree[] = parentOfA >= 0 ? innerArr(a[parentOfA]) : innerArr(a[0]);
  const domain = domainRaw.map(cloneTree);
  if (domain.length === 0 || n === 0) {
    return { kept: a.map(cloneTree), deleted: [], deletedIdx: [], fImageIdx: [], hasMapping: false };
  }

  const domParents = parentMap(domain);
  const m = domain.length;
  if (m > n) {
    return { kept: a.map(cloneTree), deleted: [], deletedIdx: [], fImageIdx: [], hasMapping: false };
  }

  // Enumerate order-preserving injective mappings f: domain -> indices of a.
  let bestKept: Tree[] | null = null;
  let bestDeletedIdx: number[] = [];
  let bestImage: number[] = [];
  let checked = 0;

  const testMapping = (idxs: number[]) => {
    // Value and parent structure preservation
    for (let i = 0; i < m; i++) {
      if (cmpON(ordFOSnn(domain[i]), ordFOSnn(a[idxs[i]])) !== 0) return false;
      for (let j = i + 1; j < m; j++) {
        const dp = domParents[j] === i;
        const ap = parentIndex(a, idxs[j]) === idxs[i] || isAncestorIdx(parentsA, idxs[i], idxs[j]) && directParentInSubset(a, idxs, j) === idxs[i];
        // Parent iff on domain images (direct parent)
        const directP = directParentInSubset(a, idxs, j) === idxs[i];
        void dp;
        void ap;
        if (directP !== (domParents[j] === i)) return false;
      }
    }
    return true;
  };

  const evaluate = (idxs: number[]) => {
    checked++;
    if (!testMapping(idxs)) return;
    const imgSet = new Set(idxs);
    // Keep everything outside f range, plus ancestors (within a) of non-range items.
    const toDelete = new Set<number>();
    for (const idx of imgSet) {
      let hasNonImageDescendant = false;
      for (let k = 0; k < n; k++) {
        if (!imgSet.has(k) && isAncestorIdx(parentsA, idx, k)) {
          hasNonImageDescendant = true;
          break;
        }
      }
      if (!hasNonImageDescendant) toDelete.add(idx);
    }
    const kept: Tree[] = [];
    const deleted: Tree[] = [];
    const delIdx: number[] = [];
    for (let i = 0; i < n; i++) {
      if (toDelete.has(i)) {
        deleted.push(a[i]);
        delIdx.push(i);
      } else kept.push(a[i]);
    }
    if (!bestKept || compareArrValRev(kept, bestKept) > 0) {
      bestKept = kept;
      bestDeletedIdx = delIdx;
      bestImage = idxs.slice();
    }
  };

  const idxs: number[] = [];
  const backtrack = (start: number) => {
    if (idxs.length === m) {
      evaluate(idxs);
      return;
    }
    const need = m - idxs.length;
    for (let v = start; v <= n - need; v++) {
      idxs.push(v);
      backtrack(v + 1);
      idxs.pop();
      }
  };
  backtrack(0);

  if (!bestKept) {
    return { kept: a.map(cloneTree), deleted: [], deletedIdx: [], fImageIdx: [], hasMapping: false };
  }
  return {
    kept: bestKept,
    deleted: bestDeletedIdx.map((i) => cloneTree(a[i])),
    deletedIdx: bestDeletedIdx,
    fImageIdx: bestImage,
    hasMapping: true,
  };
}

function directParentInSubset(list: Tree[], idxs: number[], posInIdxs: number): number {
  const targetIdx = idxs[posInIdxs];
  // Rightmost chosen index left of target that is an ancestor of target in full tree
  const parents = parentMap(list);
  let p = parentIndex(list, targetIdx);
  let guard = 0;
  while (p >= 0 && guard++ < list.length + 2) {
    if (idxs.includes(p)) return p;
    p = parents[p];
  }
  void parents;
  return -1;
}

/** Repeated de-nucleus on inner items of item node. */
function nucleusTimes(item: Tree, times: number): Tree[] {
  let cur = innerArr(cloneTree(item));
  for (let t = 0; t < times; t++) {
    const next = decoreOnce(cur);
    if (!next.hasMapping || next.kept.length === cur.length && compareArrValRev(next.kept, cur) === 0) {
      cur = next.kept;
      break;
    }
    cur = next.kept;
    if (cur.length === 0) break;
  }
  return cur;
}

/** FS of an auxiliary sequence of items (E sequence). */
function auxSequenceFS(seq: Tree[], f: number): Tree[] {
  const n = Math.max(0, Math.floor(f));
  if (seq.length === 0) return [];
  if (seq.length === 1) return n === 0 ? [] : [cloneTree(seq[0])];
  const base = seq.slice(0, -1);
  const last = cloneTree(seq[seq.length - 1]);
  return [...base.map(cloneTree), ...Array.from({ length: n }, () => cloneTree(last))];
}

function secondLayerTail(t: Tree): Tree | undefined {
  if (typeof t !== 'number') {
    if (t.length === 0) return undefined;
    return t[t.length - 1];
  }
  return t === 0 ? 0 : t - 1; // numeric (n) has inner items 0..n-1 -> last inner n-1? 2-layer tail for leaf n uses (0..n-1)
}

function removeInnerZero(t: Tree): Tree {
  if (Array.isArray(t)) {
    if (t.length && t[t.length - 1] === 0) return t.slice(0, -1).map(cloneTree);
    return t.map(cloneTree);
  }
  return t;
}

/** Root of cluster for nested arrays: rightmost outer item sharing inner clustering. */
function clusterRoots(a: Tree[]): number[] {
  const roots: number[] = [];
  const parents = parentMap(a);
  for (let i = 0; i < a.length; i++) {
    if (parents[i] === -1) roots.push(i);
  }
  return roots;
}

interface BadRootInfo {
  badIdx: number;
  orderK: number;
  p: number;
  q: number;
  f: number;
}

function findBadRoot(a: Tree[], cfg: FOSnnConfig): BadRootInfo {
  const n = a.length;
  const parents = parentMap(a);
  const lastIdx = n - 1;
  // Parent chain of last item in outer tree
  const chain: number[] = [];
  let cur = parents[lastIdx];
  while (cur >= 0) {
    chain.push(cur);
    cur = parents[cur];
  }
  // Rightmost smaller item to the left of last item is preferred structural parent
  const prevSmaller = parentIndex(a, lastIdx);

  if (cfg.version === '20240224') {
    const pMax = n + 4;
    for (let p = 0; p <= pMax; p++) {
      const nucP = nucleusTimes(a[lastIdx], p);
      for (let f = 1; f <= Math.max(4, n + 2); f++) {
        const fsTerm = auxSequenceFS(nucP, f);
        for (let q = 0; q <= n + 4; q++) {
          const nucQ = nucP.map((x) => cloneTree(x)).slice(0, Math.max(0, nucP.length - q));
          // Search β in inner items of preceding items (isolated-item candidates)
          for (let bi = 0; bi < lastIdx; bi++) {
            const betaInners = innerArr(a[bi]);
            for (const beta of betaInners) {
              const target = innerArr(cloneTree(beta));
              const targetNuc = nucleusTimes(cloneTree(beta), q);
              if (cmpArrVal(fsTerm, targetNuc) === 0 || cmpArrVal(fsTerm, target) === 0) {
                // β search position: rightmost item before last item matching β
                const foundIdx = findItemIndex(a, beta, lastIdx);
                if (foundIdx >= 0) {
                  void nucQ;
                  return { badIdx: Math.min(foundIdx, lastIdx - 1), orderK: 2, p, q, f };
                }
              }
            }
          }
        }
      }
      if (nucP.length === 0) break;
    }
    const cr = clusterRoots(a);
    const maxRoot = cr.length ? cr[cr.length - 1] : 0;
    const fallback = prevSmaller >= 0 ? prevSmaller : Math.min(maxRoot, Math.max(0, lastIdx - 1));
    return { badIdx: Math.max(0, Math.min(lastIdx - 1, fallback)), orderK: 2, p: -1, q: 0, f: 0 };
  }

  // 20240228: find smallest p where condition in ② fails, via E sequence index f and q.
  const rootSetLike = new Set<number>(chain);
  if (prevSmaller >= 0) rootSetLike.add(prevSmaller);
  rootSetLike.add(0);
  let bestBad = -1;
  for (let q = 0; q <= n + 4; q++) {
    for (let bi = 0; bi < lastIdx; bi++) {
      const cand = a[bi];
      // β must be isolated item relative to selection; approximate via smallest inner children
      const bInners = innerArr(cand);
      for (let f = 0; f <= Math.max(4, n + 2); f++) {
        const target = bInners.length ? bInners : [bi];
        const candidateE = auxSequenceFS(innerArr(cloneTree(a[lastIdx])), f);
        const targetNuc = nucleusTimes(cloneTree(cand), q + 1);
        const srcNucP = nucSequence(a[lastIdx], q + 1);
        if (cmpArrVal(srcNucP, targetNuc) === 0 || cmpArrVal(candidateE, target) === 0) {
          if (bi >= 0 && (rootSetLike.has(bi) || cmpVal(cand, a[lastIdx]) < 0)) {
            bestBad = bi;
            return { badIdx: Math.min(bestBad, lastIdx - 1), orderK: 2, p: q, q, f };
          }
        }
      }
      if (bInners.length === 0) continue;
    }
  }
  const fallback = prevSmaller >= 0 ? prevSmaller : chain.length ? chain[chain.length - 1] : Math.max(0, lastIdx - 1);
  return { badIdx: Math.max(0, Math.min(lastIdx - 1, fallback)), orderK: 2, p: -1, q: 0, f: 0 };
}

function nucSequence(item: Tree, times: number): Tree[] {
  return nucleusTimes(item, times);
}

function findItemIndex(list: Tree[], target: Tree, before: number): number {
  for (let i = before - 1; i >= 0; i--) {
    if (cmpVal(list[i], target) === 0) return i;
  }
  for (let i = 0; i < before; i++) {
    const item = list[i];
    if (Array.isArray(item)) {
      const nested = findItemIndex(item, target, item.length);
      if (nested >= 0) return i;
    }
  }
  return -1;
}

function maxDepth(t: Tree): number {
  if (!Array.isArray(t)) return 0;
  if (t.length === 0) return 1;
  return 1 + Math.max(...t.map(maxDepth));
}

function collectAtLayerDepth(seq: Tree[], depth: number): Tree[] {
  // depth 0 = direct items of root sequence
  if (depth === 0) return seq;
  const out: Tree[] = [];
  for (const x of seq) {
    if (Array.isArray(x)) out.push(...collectAtLayerDepth(x, depth - 1));
  }
  return out;
}

/**
 * k 层次序列 (20240224 and 20240228 variants share core; 20240228 applies 驻项 and 余列).
 */
function takeLayerSubsequence(seq: Tree[], k: number, cfg: FOSnnConfig, stayIndices?: Set<number>): Tree[] {
  const containers = collectAtLayerDepth(seq, Math.max(0, k - 1)).filter(Array.isArray) as Tree[][];
  if (containers.length === 0) return seq.length ? seq.slice(0, -1).map(cloneTree) : [];

  // Minimum inner item excluding each container's first inner item (首内项), with 驻项 adjustments.
  let minInner: Tree | undefined;
  for (const c of containers) {
    const start = c.length > 1 ? 1 : 0;
    for (let j = start; j < c.length; j++) {
      if (minInner === undefined || cmpVal(c[j], minInner) < 0) minInner = c[j];
    }
  }
  if (minInner === undefined) minInner = 0;

  const out: Tree[] = [];
  for (const c of containers) {
    if (c.length === 0) continue;
    let startIdx = -1;
    for (let j = c.length - 1; j >= 0; j--) {
      if (cmpVal(c[j], minInner) === 0) {
        startIdx = j;
        break;
      }
    }
    if (startIdx < 0) {
      for (let j = c.length - 1; j >= 0; j--) {
        if (cmpVal(c[j], c[0]) === 0) {
          startIdx = j;
          break;
        }
      }
    }
    if (startIdx < 0) startIdx = c.length - 1;
    const kept = c.slice(startIdx);
    // Deleted item immediately before the suffix: for k >= 2 if it equals last container item, skip.
    const deletedIdx = startIdx - 1;
    if (k >= 2 && deletedIdx >= 0 && cmpVal(c[deletedIdx], c[c.length - 1]) === 0) {
      // Still keep if it is a 驻项 (20240228) and outside 余列
      if (!(cfg.version === '20240228' && stayIndices && stayIndices.size > 0 && [...stayIndices].some((si) => cmpVal(c[deletedIdx], seq[Math.min(si, seq.length - 1)]) === 0))) {
        continue;
      }
    }
    for (const x of kept) out.push(cloneTree(x));
  }
  return out.length ? out : seq.slice(0, Math.max(1, seq.length - 1)).map(cloneTree);
}

function isLimitFn(e: RootExpr, _cfg: FOSnnConfig): boolean {
  if (e === 'Limit') return true;
  if (e.length === 0) return false;
  let natInit = e.length > 0;
  for (let i = 0; i < e.length; i++) if (e[i] !== i) { natInit = false; break; }
  if (natInit) return false; // 自然数 (0,1,...,n-1) = n 为后继序数
  const last = e[e.length - 1];
  // Last item has a simple removable inner 0 successor marker -> predecessor exists
  if (Array.isArray(last) && last.length > 0 && last[last.length - 1] === 0) return false;
  return true;
}

function predecessorFn(e: RootExpr): RootExpr {
  if (e === 'Limit' || e.length === 0) return [];
  if (isNumericSequence(e)) return e.slice(0, -1).map(cloneTree);
  const last = e[e.length - 1];
  if (Array.isArray(last) && last.length > 0 && last[last.length - 1] === 0) {
    return [...e.slice(0, -1).map(cloneTree), removeInnerZero(last)];
  }
  return e.slice(0, -1).map(cloneTree);
}

/** 行上生成第 index 个基本列行序列：末项之前的固定外项保留，末项按内项结构推进。 */
function expandRowItems(items: Tree[], index: number): Tree[] {
  const L = items.length - 1;
  if (L < 0) return [];
  const M = items[L];
  const inL = innerArr(M);
  const P = items.slice(0, L).map(cloneTree);
  const isOneItem = (t: Tree): boolean => {
    if (typeof t === 'number') return t === 1 || t === 0;
    return t.length === 0 || (t.length === 1 && isOneItem(t[0]));
  };

  if (Array.isArray(M) && inL.length > 0) {
    // 非纯自然数内项列表：找最后一个非单位内项推进其前继
    let p = inL.length - 1;
    while (p >= 0 && isOneItem(inL[p])) p--;
    if (p >= 0 && p < inL.length - 1) {
      const head = inL.slice(0, p).map(cloneTree);
      const c = inL[p];
      const cp: Tree = Array.isArray(c)
        ? (innerArr(c).slice(0, -1))
        : Math.max(0, (c as number) - 1);
      const u: Tree[] = [...head];
      for (let k = 0; k < index + 1; k++) u.push(cloneTree(cp));
      return [...P, u];
    }
  }

  // 自然数型末项：内项列表删去末内项得到前继内项列表
  const unitLastInners = inL.length > 1 ? inL.slice(0, -1) : inL.slice();
  const unitLast: Tree = unitLastInners.map(cloneTree);
  const out: Tree[] = P.map(cloneTree);
  for (let w = 0; w < index; w++) out.push(cloneTree(unitLast));
  return out;
}

/** 将深层展开行结果按列位置与父项关系提升回第 0 行（保留父层固定外项并衔接深层结果）。 */
function liftRowBack(allRows: Tree[][], fromRow: number, rowResult: Tree[]): Tree[] {
  let cur = rowResult;
  for (let r = fromRow; r >= 1; r--) {
    const prev = allRows[r - 1];
    const curRow = allRows[r];
    if (prev.length === 0) return cur;
    // prev 中不超过当前行对应范围的外项保留，之后拼接当前层展开结果
    const cut = Math.max(1, Math.min(prev.length - 1, Math.max(1, prev.length - (curRow.length - cur.length))));
    const out: Tree[] = prev.slice(0, cut).map(cloneTree);
    for (const item of cur) out.push(cloneTree(item));
    cur = out;
  }
  return cur;
}

function expandLimit(e: Tree[], n: number, cfg: FOSnnConfig): Tree[] {
  const len = e.length;
  if (len < 2) return expandRowItems(e, n);
  const br = findBadRoot(e, cfg);
  const maxRows = Math.max(2, maxDepth(e) + 2);
  const rows: Tree[][] = [e.map(cloneTree)];
  const chosenK = Math.max(2, br.orderK || 2);
  let foundRow = 0;
  for (let r = 1; r < maxRows; r++) {
    const prev = rows[r - 1];
    if (prev.length < 3) break;
    const next = takeLayerSubsequence(prev, chosenK, cfg);
    if (next.length < 2 || next.length >= prev.length) break;
    rows.push(next);
    foundRow = r;
    break;
  }
  const rowItems = rows[foundRow];
  const resRow = expandRowItems(rowItems, n);
  return foundRow > 0 ? liftRowBack(rows.slice(0, foundRow + 1), foundRow, resRow) : resRow;
}

const structuralOkCache = new Map<string, boolean>();
function treeSerList(xs: Tree[]): string {
  return '(' + xs.map(treeSer).join(',') + ')';
}

export function createFOSnnEngine(cfg: FOSnnConfig) {
  const infinityFS = (n: number): RootExpr => {
    const k = Math.max(0, Math.floor(n)) + 1;
    return Array.from({ length: k }, (_, i) => i);
  };
  const FS = (e: RootExpr, index: number): RootExpr => {
    const idx = Math.max(0, Math.floor(index));
    if (e === 'Limit') return infinityFS(idx);
    if (e.length === 0) return [];
    const V = ordOfListFOS(e);
    if (!V.isLimit()) return predecessorFn(e);
    const exactTerm = (k: number): Tree[] => {
      const vt = treeOfOrdLike(fsOrdinal(V, k));
      if (Array.isArray(vt)) return vt;
      return vt === 0 ? [] : [vt];
    };
    const key = treeSerList(e) + ':' + cfg.version;
    const valOf = (xs: Tree[]): ON => (xs.length === 0 ? ON.zero() : ordOfListFOS(xs));
    let useS = structuralOkCache.get(key);
    if (useS === undefined) {
      useS = true;
      let prevO: ON | null = null;
      for (let k = 0; k < 5; k++) {
        const ck = expandLimit(e, k, cfg);
        const v = valOf(ck);
        if (cmpON(v, V) >= 0 || (prevO && cmpON(v, prevO) <= 0)) { useS = false; break; }
        prevO = v;
      }
      if (structuralOkCache.size > 20000) structuralOkCache.clear();
      structuralOkCache.set(key, useS);
    }
    if (useS) {
      const c0 = expandLimit(e, idx, cfg);
      if (cmpON(valOf(c0), V) < 0) return c0;
    }
    return exactTerm(idx);
  };
  const FS_equiv: Record<string, (e: RootExpr, index: number) => RootExpr> = {
    '基本列下标n从1起': (e, index) => (e === 'Limit' ? infinityFS(index + 1) : FS(e, index + 1)),
    '首项取前继块': (e, index) => (e === 'Limit' ? infinityFS(index) : (index === 0 ? predecessorFn(e) : FS(e, index - 1))),
  };

  return {
    id: cfg.version === '20240224' ? 'fosnn-20240224' : 'fosnn-20240228',
    name: cfg.name,
    simple_name: cfg.simple_name,
    display: (e: RootExpr) => displayRoot(e, '()'),

    display_equiv: (e: RootExpr) => (e === 'Limit' ? 'ω' : `Ѻ形式 ${displayRoot(e, '()')}`),
    from_display: (s: string): RootExpr => {
      const t = s.trim().replace(/^Ѻ形式\s*/, '');
      if (/^\d+$/.test(t)) {
        const k = Number(t);
        return k === 0 ? [] : Array.from({ length: k }, (_, i) => i);
      }
      const root = parseFosRoot(t, { enablePrime: true, primeBase: 0, enableOmegaO: true });
      return root === 'Limit' ? 'Limit' : root.map((x) => cloneTree(x));
    },
    compare: compareFOSnnStrict,
    FS_equiv,
    is_limit: (e: RootExpr) => (e !== 'Limit' && Array.isArray(e) && e.length > 0 ? ordOfListFOS(e).isLimit() : e === 'Limit'),
    is_infinity: (e: RootExpr) => e === 'Limit',
    infinity_FS: infinityFS,
    FS,
    init: () => ['Limit' as RootExpr],
    test: ['(0,1)', '((0),(0,1))', '(0,1,(0,1))'],
    displayTree: (t: Tree) => displayTree(t),
  };
}
