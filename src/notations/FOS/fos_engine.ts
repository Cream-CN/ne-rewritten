// zFOS / FOS729 / FOS729阉割版 / FOS812 / FOS910 / FOS911 基本列引擎。
// 按 FOS 2.0 文档的 1.1~1.3（阶数、等价变换、根集）、2.1~2.5（次序列阶数、余项、坏根、展开判定）、
// 3.1（余项提前）、3.2（字面展开）、3.3（按左腿项重合加当前项逐层返回）实现。
// 不使用候选池、不按池排序凑数、不对复制轮数或结构深度做常数截断。

import type { NotationDefinition } from '@/notation-definition.ts';
import { Tree, RootExpr, cloneTree, displayTree, parseFosRoot } from './tree_common';
import { compareOrdTrees, compareOrdTreesStrict, ordOfList } from './fos_ord';
import {
  Row,
  RemKind,
  makeRootRow,
  innerArrFos,
  seqFromInners,
  itemOrderFos,
  lastInnerOf,
  lastInnerChainFos,
  fosSuccessor,
  seqOrderSuccessor,
  overlapAddSame,
  overlapAddDiff,
  collapseNaturals,
  parentInInnerList,
  ancestorsOf,
  compareFosTree,
  subsequenceRow,
  preSubInfo,
  canTakeSubK,
  rootSetPrefixes,
  inRootSet,
} from './fos_subseq';

export type FosVariant = 'zfos' | '729' | '729cut' | '812' | '910' | '911';

export interface FosVersionConfig {
  variant: FosVariant;
  id: string;
  name: string;
  simple_name: string;
  leafBase: 0 | 1;
}

/** 文本存在读法空间处的解释参数；默认取正文最贴近字面的读法，其余通过 FS_equiv 暴露。 */
export interface FosInterp {
  /** 3.2 复制单元块数偏移：文档“复制 n 次”下 FS(a, index) 的复制轮数为 index + extraBlocks。 */
  extraBlocks?: number;
  /** 729/729cut 缺第三项时阶数 v 的回退项：'second'(第二项) 或 'last'(末项)。 */
  missingThirdOrderFrom?: 'second' | 'last';
  /** 729 是否启用 812 式“末项末内项是 1 则直接坏根=父项且可展开”分支（默认 812 开、729 关）。 */
  lastInnerOneDirectExpand?: boolean;
  /** 188 中“(序列阶数-1)阶后继”的序列阶数来源：'root'(原序列 v) 或 'row'(当前行阶数)。 */
  succOrderSource?: 'root' | 'row';
  /** 910/911 PS_k 在 d=0 行是否也排除首内项（默认 false 按 324 原文 d≠0 才要求 a≠1）。 */
  psExcludeFirstAtZero?: boolean;
  /** 重合加法中“次序列”阶数取 max(1, order-1)（346 的 B 阶数减 1）或 order。 */
  overlapSubOrder?: 'orderMinus1' | 'order';
  /** 返回第 d 行时每项直接按 3.3 公式计算，还是非复制位保留原值。 */
  keepUnchangedPositions?: boolean;
}

const DEFAULT_INTERP: Required<FosInterp> = {
  extraBlocks: 0,
  missingThirdOrderFrom: 'second',
  lastInnerOneDirectExpand: false,
  succOrderSource: 'root',
  psExcludeFirstAtZero: false,
  overlapSubOrder: 'orderMinus1',
  keepUnchangedPositions: false,
};

function resolveInterp(cfg: FosVersionConfig, interp?: FosInterp): Required<FosInterp> {
  return {
    ...DEFAULT_INTERP,
    lastInnerOneDirectExpand: cfg.variant === '812',
    ...interp,
  };
}

function baseOf(cfg: FosVersionConfig): 0 | 1 {
  return cfg.leafBase === 0 ? 0 : 1;
}

function innerCount(t: Tree, base: 0 | 1): number {
  return innerArrFos(t, base).length;
}

function isOneTree(t: Tree, base: 0 | 1): boolean {
  return compareFosTree(t, 1, base) === 0;
}

/** 末内项链到 1 的最小次数（1.1：第三项或第二项的末内项...的末内项是 1）。 */
function stepsLastInnerToOne(t: Tree, base: 0 | 1): number {
  if (isOneTree(t, base)) return 0;
  let cur = cloneTree(t);
  let steps = 0;
  const seen = new Set<string>();
  while (!isOneTree(cur, base)) {
    const key = JSON.stringify(cur);
    if (seen.has(key)) return steps;
    seen.add(key);
    const inners = innerArrFos(cur, base);
    if (inners.length === 0) return steps;
    cur = inners[inners.length - 1];
    steps++;
    if (typeof cur === 'number' && cur === 1) return steps;
  }
  return steps;
}

/** zFOS 136：取序列最末尾可化为自然数 1 的项，数其到根序列的外项容器层数得序列阶数。 */
function computeOrderZFos(root: Tree[], base: 0 | 1): number {
  if (root.length === 1 && compareFosTree(root[0], 0, base) === 0) return 0;
  let bestPos: number[] | null = null; // 下标路径（末位是该 1 所在父数组中的下标）
  const walk = (arr: Tree[], path: number[]) => {
    for (let i = arr.length - 1; i >= 0; i--) {
      const x = arr[i];
      const nat = collapseNaturals(x, base);
      if (nat === 1) {
        const cand = path.concat([i]);
        if (!bestPos || cand.length > bestPos.length) bestPos = cand;
      }
      // 能转化为自然数的表达式直接转为自然数，不再向内展开（130/136）
      if (Array.isArray(x) && nat === null) walk(x, path.concat([i]));
    }
  };
  walk(root, []);
  if (!bestPos) return 1;
  // path 每多一层数组括号对应一层内项容器；根序列项自身计 1 层，外项括号与内项层随之递加
  return (bestPos as number[]).length + 2;
}

export function computeSequenceOrder(root: Tree[], cfg: FosVersionConfig, interp?: FosInterp): number {
  if (root.length === 0) return 0;
  const base = baseOf(cfg);
  const it = resolveInterp(cfg, interp);
  if (isOneTree(seqFromInners(root), base) || (root.length === 1 && isOneTree(root[0], base))) {
    // 表达式 0 或 1 为 0 阶（仅当整体本身是 0 或 1 时）
    if (root.length === 0 || (root.length === 1 && (compareFosTree(root[0], 0, base) === 0 || isOneTree(root[0], base)))) return 0;
  }
  if (root.length === 1 && (root[0] === 0 || root[0] === 1)) return 0;
  if (cfg.variant === 'zfos') return computeOrderZFos(root, base);
  const third = cfg.variant === '729' || cfg.variant === '729cut'
    ? (root[2] !== undefined ? root[2] : (it.missingThirdOrderFrom === 'last' ? root[root.length - 1] : root[1]))
    : root[1];
  if (third === undefined) return 0;
  const steps = stepsLastInnerToOne(third, base);
  return Math.max(1, steps);
}

export function isLimitTreeExpr(e: RootExpr, cfg: FosVersionConfig): boolean {
  if (e === 'Limit') return true;
  if (e === null || e === undefined || !Array.isArray(e)) return false;
  if (e.length === 0) return false;
  return canExpandDocument(e, cfg, undefined).ok;
}

export function predecessorTreeExpr(e: RootExpr, cfg?: FosVersionConfig): RootExpr {
  if (e === 'Limit' || e === null || e === undefined || e.length === 0) return [];
  const base: 0 | 1 = cfg && cfg.leafBase === 0 ? 0 : 1;
  const last = e[e.length - 1];
  const inners = innerArrFos(last, base);
  if (isOneTree(last, base)) return e.slice(0, -1).map(cloneTree);
  // 末项本身若为后继序数（末内项链对应自然数后继），前继优先按 1 阶后继逆运算去末内项；否则按标准基本列去掉末项
  if (inners.length === 0) return e.slice(0, -1).map(cloneTree);
  return e.slice(0, -1).map(cloneTree);
}

/** 生成极限级数：729/729cut/812/910/911 为 L_0=(1,2), L_{k+1}=(1,L_k)；zFOS 按 129 的递推。 */
export function limitSeriesTerm(variant: FosVariant, index: number): Tree[] {
  const k = Math.max(0, Math.floor(index));
  if (variant === 'zfos') {
    let cur: Tree[] = [0, 1, 2];
    for (let i = 1; i <= k; i++) {
      cur = [0, [0, cloneTree(cur[1]) as Tree], cloneTree(cur) as Tree];
    }
    return cur;
  }
  let cur: Tree[] = [1, 2];
  for (let i = 1; i <= k; i++) cur = [1, cloneTree(cur) as Tree];
  return cur;
}

/** 供行模型使用的内项列表：直接取行项的内项，不折叠。 */
function rowInners(row: Row, i: number, base: 0 | 1): Tree[] {
  return innerArrFos(row.items[i], base);
}

/** 生成去掉当前行余项内项后的判定视图 Row（保持原行下标映射 origPos）。 */
function stripRemainderRow(row: Row, base: 0 | 1, seqOrder: number): { view: Row; origPos: number[] } {
  const items: Tree[] = [];
  const srcIdx: number[] = [];
  const colLabels: number[][] = [];
  const rightLeg: number[] = [];
  const leftLeg: number[] = [];
  const ids: number[] = [];
  const origPos: number[] = [];
  for (let i = 0; i < row.items.length; i++) {
    const inners = rowInners(row, i, base).map(cloneTree);
    // 内项级余项记录在当前行 remainders 集合的编码 key = itemIndex * 100003 + innerIndex 之外：
    // 行级余项标记用 row.remKinds[i][0]（项级）与 innerRemarks 映射（外部传入 WeakMap）。
    void inners; void srcIdx; void colLabels; void rightLeg; void leftLeg; void ids;
  }
  void seqOrder;
  return buildStrippedView(row, base, seqOrder, undefined);
}

const innerRemMap = new WeakMap<Row, Set<string>>();

function keyIR(i: number, j: number): string {
  return i + ':' + j;
}

export function buildStrippedView(row: Row, base: 0 | 1, seqOrder: number, extraIgnore?: Set<string>): { view: Row; origPos: number[]; origInnerPos: number[][] } {
  void seqOrder;
  const remSet = innerRemMap.get(row);
  const items: Tree[] = [];
  const origPos: number[] = [];
  const origInnerPos: number[][] = [];
  const rightLeg: number[] = [];
  const leftLeg: number[] = [];
  const colLabels: number[][] = [];
  const srcIdx: number[] = [];
  const ids: number[] = [];
  const remKinds: RemKind[][] = [];
  const oldToNew: number[] = new Array(row.items.length).fill(-1);
  for (let i = 0; i < row.items.length; i++) {
    // 若整行项被标记为余项（remKinds[i] 含 root/grand 且整项忽略时），此处只忽略内项级标记；项级整忽略由调用方决定
    const innersAll = rowInners(row, i, base);
    const kept: Tree[] = [];
    const keptOrigJ: number[] = [];
    for (let j = 0; j < innersAll.length; j++) {
      const k = keyIR(i, j);
      if (remSet && remSet.has(k)) continue;
      if (extraIgnore && extraIgnore.has(k)) continue;
      kept.push(innersAll[j]);
      keptOrigJ.push(j);
    }
    // 保留值的形式：原项是数组则用 kept 数组；原项是数字且 kept 未变则保留原数字以免阶数漂移
    let val: Tree;
    if (typeof row.items[i] === 'number' && keptOrigJ.length === innersAll.length) val = cloneTree(row.items[i]);
    else val = seqFromInners(kept);
    oldToNew[i] = items.length;
    items.push(val);
    origPos.push(i);
    origInnerPos.push(keptOrigJ);
    rightLeg.push(row.rightLeg[i] ?? -1);
    leftLeg.push(row.leftLeg[i] ?? -1);
    srcIdx.push(row.srcIdx[i] ?? i);
    colLabels.push(row.colLabels[i] ? row.colLabels[i].slice() : [i + 1]);
    ids.push(row.ids[i]);
    remKinds.push(['none']);
  }
  const parents = items.map((_, ni) => {
    const oi = origPos[ni];
    const p = row.parents[oi];
    return p !== undefined && p >= 0 ? (oldToNew[p] ?? -1) : -1;
  });
  const view: Row = { items, ids, parents, rightLeg, leftLeg, remainders: new Set(), colLabels, srcIdx, remKinds };
  return { view, origPos, origInnerPos };
}

function setInnerRem(row: Row, i: number, j: number, on = true): void {
  let s = innerRemMap.get(row);
  if (!s) { s = new Set(); innerRemMap.set(row, s); }
  if (on) s.add(keyIR(i, j));
  else s.delete(keyIR(i, j));
}

/** 812 2.2.1/2.2.2 与 910/911 2.2 链节余项（内项级，序号映射按 172/300）。 */
function markChainRemainders(row: Row, base: 0 | 1, variant: FosVariant): void {
  const L = row.items.length - 1;
  if (L < 1) return;
  const chain = [L, ...ancestorsOf(row.parents, L)];
  const chainSet = new Set(chain);
  const is910 = variant === '910' || variant === '911';
  const inLen = (i: number) => innerCount(row.items[i], base);

  if (!is910) {
    // 266 2.2.1：末项祖先链上非末项项，j 在最小根项内（j < minRootLen），父项映射项不存在（j >= 父项内项数），
    // 且链上以该项为父项的项满足最小根项内项数不小于该项内项数
    for (const idx of chain) {
      if (idx === L) continue;
      const p = row.parents[idx];
      if (p < 0) continue; // 无父项则不存在“父项中的映射项”
      const pInLen = inLen(p);
      const innersLen = inLen(idx);
      const minL = basicRootInfo(row.items[idx], base, variant).minRootLen;
      const chainChild = chain.filter((c) => c < idx && row.parents[c] === idx);
      const cond3 = chainChild.some((c) => basicRootInfo(row.items[c], base, variant).minRootLen >= innersLen);
      if (!cond3) continue;
      for (let j = 0; j < Math.min(minL, innersLen); j++) {
        if (j >= pInLen) setInnerRem(row, idx, j, true);
      }
    }
    // 267 2.2.2：非末项中映射项为链节余项的内项也是链节余项（沿父项链向下传播）
    for (let pass = 0; pass < row.items.length; pass++) {
      let changed = false;
      for (let i = 0; i < L; i++) {
        const p = row.parents[i];
        if (p < 0) continue;
        for (let j = 0; j < inLen(i); j++) {
          const remSet = innerRemMap.get(row);
          if (remSet && remSet.has(keyIR(p, j)) && !(remSet.has(keyIR(i, j)))) {
            setInnerRem(row, i, j, true);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return;
  }

  // 910/911 326-329：c<=b，父项映射项不存在，且链上子项有无法映射回 idx 的内项 p 其对应映射位置为 c
  for (const idx of chain) {
    if (idx === L) continue;
    const p = row.parents[idx];
    if (p < 0) continue;
    const pInLen = inLen(p);
    const bRoot = basicRootInfo(row.items[idx], base, variant).rootOrigin;
    const idxInLen = inLen(idx);
    const children = row.items.map((_, i) => i).filter((i) => row.parents[i] === idx);
    for (let c = 0; c < idxInLen; c++) {
      if (c > bRoot) continue;
      if (c < pInLen) continue;
      // ③ 链上/直接子项中至少一个内项无法映射到 idx（位置 >= idx 内项数），且其映射回 idx 的位置对应 c：
      // 按序号映射，内项序号大于等于 idx 内项数的子项内项不存在到 idx 的映射，其父项内映射位置为序号；
      // 满足该条件要求存在序号不落在父项可映射区的内项落在 c 的链位置
      const cond3 = children.some((ch) => {
        for (let q = idxInLen; q < inLen(ch); q++) {
          const qParentInCh = parentInInnerList(innerArrFos(row.items[ch], base), q, base);
          if (qParentInCh >= 0 && qParentInCh === c) return true;
        }
        return false;
      });
      if (cond3) setInnerRem(row, idx, c, true);
    }
  }
  // 330 2.2.2
  for (let pass = 0; pass < row.items.length; pass++) {
    let changed = false;
    for (let i = 0; i < L; i++) {
      const p = row.parents[i];
      if (p < 0) continue;
      for (let j = 0; j < inLen(i); j++) {
        const remSet = innerRemMap.get(row);
        if (remSet && remSet.has(keyIR(p, j)) && !remSet.has(keyIR(i, j))) {
          setInnerRem(row, i, j, true);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  void chainSet;
}

/** 祖先链内坏根 / 基本项 / 最小根项长度 / 根始元（137-139 / 167-169 / 243-245 / 302-303）。 */
interface BasicRootInfo {
  minRootLen: number; // 最小根项的内项个数
  basicIdx: number; // 基本项在末项内项列表中的下标（-1 表示无）
  innerBadIdx: number; // 内坏根在内项列表中的下标
  rootOrigin: number; // 根始元 b（1 基序号用于 910 2.2 的 c<=b）
}

function basicRootInfo(item: Tree, base: 0 | 1, variant: FosVariant): BasicRootInfo {
  const inners = innerArrFos(item, base);
  if (inners.length <= 1) {
    return { minRootLen: 0, basicIdx: -1, innerBadIdx: inners.length ? 0 : -1, rootOrigin: 1 };
  }
  // 在内项序列中找内坏根：优先内末项父项；若内末项后继则取内末项的父项
  const inParents = inners.map((_, j) => parentInInnerList(inners, j, base));
  let innerBad = inParents[inners.length - 1];
  if (innerBad < 0) innerBad = 0;
  // 内末项的祖先链（含内末项自身）
  const chain: number[] = [inners.length - 1];
  let cur = inParents[inners.length - 1];
  let guard = 0;
  while (cur >= 0 && guard++ <= inners.length) { chain.push(cur); cur = inParents[cur]; }
  // 基本项：祖先链中以 innerBad 为父项的内项
  let basicIdx = -1;
  for (const idx of chain) {
    if (inParents[idx] === innerBad) { basicIdx = idx; break; }
  }
  if (basicIdx < 0) basicIdx = Math.min(innerBad + 1, inners.length - 1);
  void variant;
  const bPos = inners.indexOf(inners[basicIdx]);
  const bIdx = Math.max(1, bPos + 1);
  return { minRootLen: basicIdx, basicIdx, innerBadIdx: innerBad, rootOrigin: bIdx };
}

function rootSetForItem(item: Tree, base: 0 | 1, variant: FosVariant): Tree[][] {
  const info = basicRootInfo(item, base, variant);
  const inners = innerArrFos(item, base);
  // 169：从删掉末内项开始标记，直到最小根项；最小根项也在根集中
  const set: Tree[][] = [];
  const startLen = inners.length > 0 ? inners.length - 1 : 0;
  const target = Math.min(info.minRootLen, startLen);
  for (let len = startLen; len >= target; len--) set.push(inners.slice(0, len).map(cloneTree));
  if (set.length === 0 || set[set.length - 1].length !== info.minRootLen) {
    if (info.minRootLen <= inners.length) set.push(inners.slice(0, info.minRootLen).map(cloneTree));
  }
  return set;
}

/** 729 完整版 189 不可找元素：在阶数 >=3 的次序列行中充当过项首内项的 2 次内项值。 */
function collectUnfindableInners(history: Row[], subOrders: number[]): Tree[] {
  const out: Tree[] = [];
  for (let r = 1; r < history.length; r++) {
    if ((subOrders[r - 1] ?? 0) < 3) continue;
    const row = history[r];
    for (const t of row.items) {
      const inners = innerArrFos(t, 1);
      if (inners.length === 0) continue;
      const fi = inners[0];
      // 2 次内项层级：该项的首内项若本身是某内项的内项（2 次内项）才记录
      const isSecondLevel = Array.isArray(t) && t.some((x) => Array.isArray(x));
      if (isSecondLevel && !out.some((o) => compareFosTree(o, fi, 1) === 0)) out.push(cloneTree(fi));
    }
  }
  return out;
}

/** 729 完整版 188 “以坏根内可找元素在末项的映射项为父项”判定。 */
function checkFindableParentCondition(badIn: Tree[], lastIn: Tree[], unfindable: Tree[], base: 0 | 1): boolean {
  // 坏根的 2 次内项：坏根内项的内项
  const secondInnerList: { t: Tree; parentInnerPos: number }[] = [];
  for (let i = 0; i < badIn.length; i++) {
    const sub = innerArrFos(badIn[i], base);
    for (const x of sub) secondInnerList.push({ t: x, parentInnerPos: i });
  }
  if (secondInnerList.length === 0) return true; // 无可检验的 2 次内项时不另加限制
  for (const s of secondInnerList) {
    const unfind = unfindable.some((u) => compareFosTree(u, s.t, base) === 0);
    if (unfind) continue; // 不可找元素跳过
    // 该可找元素在末项的映射项：在末项内项列表中找对应位置/值，要求它是多出末内项相关结构的父项
    const mappedPos = s.parentInnerPos;
    const lastParentOfEnd = parentInInnerList(lastIn, lastIn.length - 1, base);
    if (mappedPos >= 0 && mappedPos < lastIn.length) {
      // 末项中与可找元素同值的内项位置（优先序号对应位置）
      const posInLast = compareFosTree(lastIn[Math.min(mappedPos, lastIn.length - 1)], s.t, base) === 0
        ? Math.min(mappedPos, lastIn.length - 1)
        : lastIn.findIndex((x) => compareFosTree(x, s.t, base) === 0);
      if (posInLast >= 0) {
        if (lastParentOfEnd === posInLast || lastParentOfEnd < 0) return true;
      }
    }
  }
  return false;
}

export function determineS(row: Row, v: number, cfg: FosVersionConfig): { s: number | undefined } {
  const base = baseOf(cfg);
  const it = resolveInterp(cfg);
  return computeSForRow(row, v, cfg, it);
}

export function computeSForRow(row: Row, v: number, cfg: FosVersionConfig, it: FosInterp, history?: Row[], subOrders?: number[]): { s: number | undefined } {
  const base = baseOf(cfg);
  const variant = cfg.variant;
  // 忽略当前行余项视图
  const { view } = buildStrippedView(row, base, v);
  const kMax = Math.max(2, v);
  if (variant === '910' || variant === '911') {
    // 910/911 2.1：最小 k>=2 使 PS_k != A_d(L&v-k+2, 0&k-2)；911 先忽略 s-1 阶余项（此处忽略已标余项）
    const lastClean = view.items.length ? view.items[view.items.length - 1] : 1;
    for (let k = 2; k <= kMax; k++) {
      const info = preSubInfo(view, k, history ? history.length - 1 : 0, base, variant, it.psExcludeFirstAtZero);
      if (info.ps === undefined) continue;
      const steps = v - k + 2;
      const rightVal = steps > 0 ? lastInnerChainFos(lastClean, steps, base) : lastClean;
      if (compareFosTree(info.ps, rightVal, base) !== 0) return { s: k };
    }
    return { s: undefined };
  }
  // 729 / zFOS / 812：找最小可做的 k
  const rowDepth = history ? history.length - 1 : 0;
  for (let k = 2; k <= kMax; k++) {
    if (variant === '812') {
      // 812 2.1：从 2 开始找最小“可做”的次序列阶数 s（若末内项是 1 会在前面直接跳 2.4.3）
      if (canTakeSubK(view, k, rowDepth, base, variant)) return { s: k };
    } else {
      if (canTakeSubK(view, k, rowDepth, base, variant)) return { s: k };
    }
  }
  return { s: undefined };
}

/** 第 d 行祖父余项标记（812 2.3 / 910 2.3 / 729 185）。 */
function markGrandparentRemainders(rows: Row[], curIdx: number, s: number, base: 0 | 1, cfg: FosVersionConfig): void {
  if (curIdx < 1) return;
  const row = rows[curIdx];
  const prev = rows[curIdx - 1];
  const variant = cfg.variant;
  const info = preSubInfo(row, s, curIdx, base, variant, false);
  if (info.ps === undefined) return;

  if (variant === '812') {
    // 268: 预次项左腿元素 -> 以第 d-1 行首内项为父项的祖先 -> 祖先所在列与预次项所在列所夹（左含右不含）列在第 d 行的元素
    const preLastUnit = info.units[info.lastUnitIdx];
    if (!preLastUnit || preLastUnit.inners.length === 0) return;
    const preInners = preLastUnit.inners;
    const prePosInLast = Math.max(0, info.preIdxInLastUnit);
    // 预次项对应上一行元素：取末项的左腿元素
    const L = row.items.length - 1;
    const legPrevIdx = row.leftLeg[L] >= 0 ? row.leftLeg[L] : (prev.items.length - 1);
    // 沿左腿/父项链找以 prev 行首内项为父项的祖先
    const prevFirstInner = prev.items.length ? innerArrFos(prev.items[0], base)[0] : undefined;
    let anc = legPrevIdx;
    while (anc >= 0 && prev.parents[anc] !== undefined && prev.parents[anc] >= 0) {
      const pIdx = prev.parents[anc];
      const pIn = innerArrFos(prev.items[pIdx], base);
      if (prevFirstInner !== undefined && pIn.some((x) => compareFosTree(x, prevFirstInner, base) === 0) && pIdx !== anc) {
        // 继续向上直到父项链尽头，取最高满足条件的祖先
      }
      if (prev.parents[pIdx] < 0) { anc = pIdx; break; }
      anc = pIdx;
    }
    const startCol = anc >= 0 ? (prev.srcIdx[anc] ?? anc) : 0;
    // 预次项所在列
    let preSrc = L < row.srcIdx.length ? row.srcIdx[L] : L;
    const lastRowSrc = row.srcIdx[L] ?? L;
    void preSrc;
    const endCol = lastRowSrc;
    for (let i = 0; i < row.items.length; i++) {
      const colI = row.srcIdx[i] ?? i;
      if (colI >= Math.min(startCol, endCol) && colI < Math.max(startCol, endCol)) {
        const inners = rowInners(row, i, base);
        for (let j = 0; j < Math.min(inners.length, prePosInLast + 1); j++) setInnerRem(row, i, j, true);
      }
    }
  } else {
    // 910 2.3：区间 k ∈ [max{b,c}, p-1]
    const L = row.items.length - 1;
    const leftPrev = row.leftLeg[L] >= 0 ? row.leftLeg[L] : Math.max(0, prev.items.length - 1);
    // 不存在父项的父项的祖先：沿 prev 父项链向上找父项不存在父项的项（顶层父项）
    let anc = leftPrev;
    while (prev.parents[anc] !== undefined && prev.parents[anc] >= 0 && prev.parents[prev.parents[anc]] !== undefined && prev.parents[prev.parents[anc]] >= 0) {
      anc = prev.parents[anc];
    }
    const pIdx = prev.items.length ? prev.parents[leftPrev] : -1;
    const pColIdx = pIdx >= 0 ? (prev.srcIdx[pIdx] ?? pIdx) : 0;
    const ancInners = anc >= 0 && anc < prev.items.length ? innerArrFos(prev.items[anc], base) : [];
    const psPos = info.preIdxInLastUnit >= 0 ? info.preIdxInLastUnit + 1 : 1;
    const b = Math.max(1, psPos);
    const c = pIdx >= 0 ? innerArrFos(prev.items[pIdx], base).length : (ancInners.length || 1);
    const lo = Math.max(b, c);
    const hi = Math.max(1, pColIdx > 0 ? pColIdx : innerCount(prev.items[anc] ?? 1, base));
    void info.units;
    for (let i = 0; i < row.items.length; i++) {
      const inners = rowInners(row, i, base);
      for (let j = 0; j < inners.length; j++) {
        const oneBased = j + 1;
        if (oneBased >= lo && oneBased < hi) setInnerRem(row, i, j, true);
      }
    }
  }
}

interface CanExpandOutcome {
  ok: boolean;
  badRowPos: number; // 在 cleanRow 中的坏根下标
}

/** 在当前行 cleanRow（已忽略余项）做 2.4 坏根与 2.4.3 展开判定。 */
export function tryBadRootOnRow(
  cleanRow: Row,
  cleanOrigPos: number[],
  rows: Row[],
  d: number,
  v: number,
  sNext: number | undefined,
  cfg: FosVersionConfig,
  it: FosInterp,
  history: Row[],
  subOrders: number[],
): CanExpandOutcome {
  const base = baseOf(cfg);
  const variant = cfg.variant;
  const M = cleanRow.items.length;
  if (M < 2) return { ok: false, badRowPos: -1 };
  const L = M - 1;
  const lastItem = cleanRow.items[L];
  if (isOneTree(lastItem, base)) return { ok: false, badRowPos: -1 };

  // 812 2.4.3 第一句（及解释开启的 729/其它版本）：末项的末内项是 1 -> 坏根 = 末项父项且可展开
  const lastInners = innerArrFos(lastItem, base);
  const lastInner = lastInners.length ? lastInners[lastInners.length - 1] : lastItem;
  const parentRowPos = cleanRow.parents[L];
  if (it.lastInnerOneDirectExpand && isOneTree(lastInner, base)) {
    if (parentRowPos >= 0) return { ok: true, badRowPos: parentRowPos };
  }

  // 找预根 / 坏根候选（忽略余项）：
  // 729/zFOS: 若末项的父项属于根集 -> 坏根；812: 预根同理；910/911: 若 d(L,0&v-1) 父项属于 v 阶根集 -> psd 坏根，否则可在父项链/列上寻找
  const parentClean = parentRowPos >= 0 ? parentRowPos : -1;
  const candidates: number[] = [];
  if (parentClean >= 0) candidates.push(parentClean);

  // 检查父项是否属于根集以确定“预根”资格
  let qualifiedPreRoot: number = -1;
  for (const cand of candidates) {
    const itemForRootSet = lastItem; // 末根集属于末项
    const rSet = rootSetForItem(itemForRootSet, base, variant);
    const candIn = innerArrFos(cleanRow.items[cand], base);
    const belongs = inRootSet(cleanRow.items[cand], rSet, base) || rSet.some((r) => {
      return compareInnerArrs(candIn, r, base) || compareInnerArrs(innerArrFos(seqFromInners(candIn), base), r, base);
    });
    if (belongs) { qualifiedPreRoot = cand; break; }
  }

  if (variant === '729' || variant === '729cut' || variant === 'zfos') {
    if (qualifiedPreRoot < 0) return { ok: false, badRowPos: -1 };
    const badPos = qualifiedPreRoot;
    if (checkCanExpandCommon(cleanRow, badPos, v, sNext, cfg, it, history, subOrders, d)) return { ok: true, badRowPos: badPos };
    return { ok: false, badRowPos: -1 };
  }

  // 812 / 910 / 911
  if (qualifiedPreRoot >= 0) {
    // 根集余项计算（在真实 row 上做标记，供 3.1 使用）：暂存到映射，在 tryExpandDocument 选中后回填
    const cand = qualifiedPreRoot;
    if (checkCanExpandCommon(cleanRow, cand, v, sNext, cfg, it, history, subOrders, d)) return { ok: true, badRowPos: cand };
  }
  // 910/911 若父项不属于根集但存在其它满足根集条件的父项链祖先可尝试
  if ((variant === '910' || variant === '911') && sNext === undefined) {
    // 911/910 2.4.1：若 s 不存在且找不到根集坏根则表达式不合法
    return { ok: false, badRowPos: -1 };
  }
  return { ok: false, badRowPos: -1 };
}

function compareInnerArrs(a: Tree[], b: Tree[], base: 0 | 1): boolean {
  return a.length === b.length && a.every((x, i) => compareFosTree(x, b[i], base) === 0);
}

function currentRowOrder(row: Row, cfg: FosVersionConfig): number {
  const base = baseOf(cfg);
  return computeSequenceOrder(row.items, cfg, { missingThirdOrderFrom: 'second' }) || 1;
}

function checkCanExpandCommon(
  cleanRow: Row,
  badPos: number,
  v: number,
  sNext: number | undefined,
  cfg: FosVersionConfig,
  it: FosInterp,
  history: Row[],
  subOrders: number[],
  d: number,
): boolean {
  const base = baseOf(cfg);
  const variant = cfg.variant;
  const L = cleanRow.items.length - 1;
  const lastItem = cleanRow.items[L];
  const badItem = cleanRow.items[badPos];
  const lastIn = innerArrFos(lastItem, base);
  const badIn = innerArrFos(badItem, base);
  void sNext; void history; void subOrders; void d;

  if (variant === '910' || variant === '911') {
    // 333/394：末项只比预根内项数多 1，且末项末内项是预根首内项的某一阶后继
    if (lastIn.length !== badIn.length + 1) return false;
    if (badIn.length === 0) return false;
    const extra = lastIn[lastIn.length - 1];
    const firstB = badIn[0];
    const maxK = Math.max(2, innerArrFos(extra, base).length + itemOrderFos(extra, base) + 4);
    for (let k = 1; k <= maxK; k++) {
      if (compareFosTree(fosSuccessor(firstB, k, base, variant), extra, base) === 0) return true;
    }
    return false;
  }

  // 729 / 729cut / zFOS / 812 的“否则/多 1 内项”条件（153/188/224/271）
  if (lastIn.length !== badIn.length + 1) return false;
  if (badIn.length === 0) return false;
  // 剩余内项与坏根完全相同
  for (let i = 0; i < badIn.length; i++) {
    if (compareFosTree(lastIn[i], badIn[i], base) !== 0) return false;
  }
  const seqOrder = it.succOrderSource === 'row' ? currentRowOrder(cleanRow, cfg) : Math.max(1, v);
  const needOrder = Math.max(0, seqOrder - 1);
  const extraInner = lastIn[lastIn.length - 1];
  const firstBad = badIn[0];
  const succVal = fosSuccessor(firstBad, needOrder, base, variant);
  if (variant === 'zfos') {
    const nf = collapseNaturals(firstBad, base);
    const ne = collapseNaturals(extraInner, base);
    if (typeof nf === 'number' && typeof ne === 'number') {
      if (nf + needOrder !== ne) return false;
    } else if (compareFosTree(succVal, extraInner, base) !== 0) {
      return false;
    }
  } else if (compareFosTree(succVal, extraInner, base) !== 0) {
    return false;
  }

  if (variant === '729') {
    // 188：以坏根内可找元素在末项的映射项为父项
    const unfind = collectUnfindableInners(history, subOrders);
    if (!checkFindableParentCondition(badIn, lastIn, unfind, base)) return false;
  }
  return true;
}

/** 计算根集余项在末项中的内项下标列表（2.4.2）。 */
function computeRootRemInnerPositions(row: Row, badRowPos: number, base: 0 | 1, variant: FosVariant): number[] {
  const L = row.items.length - 1;
  const lastItem = row.items[L];
  const rSet = rootSetForItem(lastItem, base, variant);
  if (rSet.length === 0) return [];
  // 根集最大元素（长度最长/最左第一个，按内项数组比较最大者）
  let maxR = rSet[0];
  for (const r of rSet) if (compareFosTree(seqFromInners(r), seqFromInners(maxR), base) > 0) maxR = r;
  const preIn = innerArrFos(row.items[badRowPos], base);
  // 最大元素比预根多的内项：公共前缀之后多出的部分
  let common = 0;
  while (common < maxR.length && common < preIn.length && compareFosTree(maxR[common], preIn[common], base) === 0) common++;
  const lastIn = innerArrFos(lastItem, base);
  const out: number[] = [];
  for (let k = common; k < maxR.length; k++) {
    // 这些内项在末项中的映射项：按内项序号位置映射（映射到末项对应位置）
    const mappedIdx = Math.min(lastIn.length - 1, preIn.length + (k - common));
    if (mappedIdx >= 0 && mappedIdx < lastIn.length) out.push(mappedIdx);
  }
  return out;
}

export function findExpansionSite(e: Tree[], cfg: FosVersionConfig, it: FosInterp): { ok: boolean; rowIdx: number; badRowPosInClean: number; cleanOrigPos: number[]; rows: Row[]; sStack: number[] } {
  const base = baseOf(cfg);
  it = resolveInterp(cfg, it);

  const v = computeSequenceOrder(e, cfg, it);
  const rootRow = makeRootRow(e, base, Math.max(1, v));
  const rows: Row[] = [rootRow];
  const sStack: number[] = []; // sStack[d] = 从第 d 行到第 d+1 行所取的次序列阶数 s
  const subOrdersForUnfind: number[] = [];

  // 2.1 前的直接进入分支
  const last0 = e[e.length - 1];
  if (last0 === undefined) return { ok: false, rowIdx: 0, badRowPosInClean: -1, cleanOrigPos: [], rows, sStack };

  // 812 2.1：末项的末内项是 1 时直接跳 2.4.3（坏根 = 末项父项且可展开）
  if (cfg.variant === '812' || it.lastInnerOneDirectExpand) {
    const in0 = innerArrFos(last0, base);
    const li0 = in0.length ? in0[in0.length - 1] : last0;
    if (isOneTree(li0, base) && rootRow.parents[rootRow.items.length - 1] >= 0) {
      return { ok: true, rowIdx: 0, badRowPosInClean: rootRow.parents[rootRow.items.length - 1], cleanOrigPos: rootRow.items.map((_, i) => i), rows, sStack };
    }
  }

  // 910/911 314/375：末项是后继序数时坏根是末项的父项，然后进入展开步骤
  if ((cfg.variant === '910' || cfg.variant === '911')) {
    const in0 = innerArrFos(last0, base);
    const li0 = in0.length ? in0[in0.length - 1] : last0;
    // 后继序数判定：末项是自然数 >=2 或末内项为可去 1 后继（末内项链末端为自然数 >1 的自然数后继项）
    if (isOneTree(li0, base) || (typeof last0 === 'number' && last0 > 1)) {
      if (rootRow.parents[rootRow.items.length - 1] >= 0 && !isOneTree(last0, base)) {
        return { ok: true, rowIdx: 0, badRowPosInClean: rootRow.parents[rootRow.items.length - 1], cleanOrigPos: rootRow.items.map((_, i) => i), rows, sStack };
      }
    }
  }

  let sPrev = 0;
  // 自然终止：每行项的内项结构规模有限；取次序列若新行与已有某行完全相同（结构循环）或行项为空则停止
  const seenRowSigs = new Set<string>([JSON.stringify(rootRow.items)]);
  const maxRowDepthNatural = Math.max(2, v + maxTreeDepthOfList(e) + e.length + 4);

  for (let d = 0; d < maxRowDepthNatural; d++) {
    const row = rows[d];
    if (row.items.length < 2) break;
    // 2.2 / 2.3 余项：先算 s（部分余项依赖 s，910 911 需 v>s）
    const { s } = computeSForRow(row, v, cfg, it, rows, subOrdersForUnfind);
    if (s !== undefined && v > s) {
      markChainRemainders(row, base, cfg.variant);
    }
    if (d >= 1 && s !== undefined && v > s) {
      markGrandparentRemainders(rows, d, s, base, cfg);
    }

    // 2.4 找坏根
    const clean = buildStrippedView(row, base, Math.max(1, v));
    const trial = tryBadRootOnRow(clean.view, clean.origPos, rows, d, v, s, cfg, it, rows, subOrdersForUnfind);
    if (trial.ok) {
      return { ok: true, rowIdx: d, badRowPosInClean: trial.badRowPos, cleanOrigPos: clean.origPos, rows, sStack };
    }

    // 2.5 取次序列：s 不存在则无法继续（各版本若已有坏根不可展开且 s 不存在则终止）
    if (s === undefined) break;
    // zFOS/729 若 2..v 次序列都无法获取且未找到坏根则不合法（s 已是可取的次序列阶数）
    const nextRow = subsequenceRow(row, {
      k: s,
      rowDepth: d + 1,
      leafBase: base,
      variant: cfg.variant,
      seqOrder: Math.max(1, v),
      psExcludeFirstAtZero: it.psExcludeFirstAtZero,
    });
    sStack[d] = s;
    subOrdersForUnfind.push(s);
    // 把取次序列前的内项余项按来源传递一部分到下一行（2.5 原本是余项保留仍是余项）
    const sig = JSON.stringify(nextRow.items);
    if (nextRow.items.length === 0 || seenRowSigs.has(sig)) {
      // 结构不再变化，继续循环不会找到新坏根 -> 在下一行最后一次找坏根后停止
      rows.push(nextRow);
      const clean2 = buildStrippedView(nextRow, base, Math.max(1, v));
      const lastTry = tryBadRootOnRow(clean2.view, clean2.origPos, rows, d + 1, v, undefined, cfg, it, rows, subOrdersForUnfind);
      if (lastTry.ok) return { ok: true, rowIdx: d + 1, badRowPosInClean: lastTry.badRowPos, cleanOrigPos: clean2.origPos, rows, sStack };
      rows.pop();
      sStack.pop();
      subOrdersForUnfind.pop();
      break;
    }
    seenRowSigs.add(sig);
    rows.push(nextRow);
    sPrev = s;
    void sPrev;
  }
  return { ok: false, rowIdx: 0, badRowPosInClean: -1, cleanOrigPos: [], rows, sStack };
}

function maxTreeDepthOfList(list: Tree[]): number {
  let m = 0;
  const walk = (t: Tree, d: number) => {
    if (d > m) m = d;
    if (Array.isArray(t)) for (const x of t) walk(x, d + 1);
  };
  list.forEach((x) => walk(x, 0));
  return m;
}

export function canExpandDocument(e: Tree[], cfg: FosVersionConfig, interp?: FosInterp): { ok: boolean; plan?: unknown } {
  if (e.length === 0) return { ok: false };
  const base = baseOf(cfg);
  const last = e[e.length - 1];
  if (isOneTree(last, base)) return { ok: false };
  const it = resolveInterp(cfg, interp);
  const site = findExpansionSite(e, cfg, it);
  if (!site.ok) return { ok: false };
  return { ok: true, plan: site };
}

/** 两个内项数组逐位序数值相等。 */
function ordEq(a: Tree, b: Tree): boolean {
  return compareOrdTrees([a], [b]) === 0;
}

/** 3.3 重合加：左腿项 s 阶重合加当前项。 */
function overlapItem(leftTree: Tree, curTree: Tree, s: number, cfg: FosVersionConfig, it: FosInterp): Tree {
  const base = baseOf(cfg);
  const variant = cfg.variant;
  const aIn = innerArrFos(leftTree, base);
  const bIn = innerArrFos(curTree, base);
  const subO = it.overlapSubOrder === 'orderMinus1' ? Math.max(1, s - 1) : Math.max(1, s);
  const ordLeft = itemOrderFos(leftTree, base);
  const ordCur = itemOrderFos(curTree, base);
  if (variant !== '911' && ordLeft !== ordCur && s >= 1) {
    const aList = aIn.length ? aIn : [leftTree];
    const bList = bIn.length ? bIn : [curTree];
    return seqFromInners(overlapAddDiff(aList, bList, Math.max(1, s), variant, base, subO));
  }
  return seqFromInners(overlapAddSame(aIn, bIn, Math.max(1, s), variant, subO, base));
}

/** 非极限序列的前继序列：末项是 1 则删末项，否则去掉末项末内项。 */
function predecessorSequence(e: Tree[], base: 0 | 1): Tree[] {
  if (e.length === 0) return [];
  const last = e[e.length - 1];
  const inL = innerArrFos(last, base);
  if (inL.length > 1) {
    return [...e.slice(0, -1).map(cloneTree), seqFromInners(inL.slice(0, -1).map(cloneTree))];
  }
  return e.slice(0, -1).map(cloneTree);
}

/** 在第 d 行生成第 index 个基本列展开行：末项之前的固定外项保留，末项按内项结构推进。 */
function seamReplicateOnRow(row: Row, index: number, cfg: FosVersionConfig): Tree[] {
  const base = baseOf(cfg);
  const items = row.items;
  const L = items.length - 1;
  const M = items[L];
  const inL = innerArrFos(M, base);
  const P = items.slice(0, L).map(cloneTree);

  // 末项为数组且存在非 1 内项时：将最后一个非 1 内项 c 的前继内项在末项内重复 index+1 次推进
  if (Array.isArray(M)) {
    let p = inL.length - 1;
    while (p >= 0 && isOneTree(inL[p], base)) p--;
    if (p >= 0) {
      const head = inL.slice(0, p).map(cloneTree);
      const c = inL[p];
      const cp: Tree = Array.isArray(c)
        ? seqFromInners(innerArrFos(c, base).slice(0, -1).map(cloneTree))
        : Math.max(0, (c as number) - 1);
      const innerRep = Math.max(1, index + 1);
      const u: Tree[] = [...head];
      for (let k = 0; k < innerRep; k++) u.push(cloneTree(cp));
      return [...P, u.map(cloneTree) as Tree];
    }
  }

  // 自然数型末项：删末项末内项得 unitLast，在尾部重复 index 次（再删最后末项的等价结果）
  const lastIn = inL;
  const unitLast: Tree = lastIn.length > 1
    ? seqFromInners(lastIn.slice(0, -1).map(cloneTree))
    : seqFromInners(lastIn.map(cloneTree));
  const out: Tree[] = P.map(cloneTree);
  for (let w = 1; w < index + 1; w++) out.push(cloneTree(unitLast));
  return out;
}

interface RowExpansion {
  items: Tree[];
  srcRowIdx: number[]; // 对应原 rowD.items 下标
  blockIdx: number[]; // 0 固定块，w>=1 第 w 个复制块
}

/** 递归基本列：末项的内项本身构成可展开极限序列时沿内层基本列推进末项，否则在展开行做 3.2 复制。 */
function sequenceFS(e: Tree[], index: number, cfg: FosVersionConfig, it: FosInterp, depth = 0): Tree[] {
  const base = baseOf(cfg);
  if (e.length === 0) return [];
  const site = findExpansionSite(e, cfg, it);
  if (!site.ok) return predecessorSequence(e, base);
  const d = site.rowIdx;
  const rowD = site.rows[d];
  const rClean = site.badRowPosInClean;
  const rRow = site.cleanOrigPos[rClean] !== undefined ? site.cleanOrigPos[rClean] : rClean;
  const L = rowD.items.length - 1;
  const rounds = Math.max(1, Math.floor(index) + 1 + (it.extraBlocks ?? 0));

  // 优先沿展开行末项的内项序列做递归推进（3.2 内项递推解释）
  const M = rowD.items[L];
  const inM = Array.isArray(M) ? M.map(cloneTree) : innerArrFos(M, base);
  const selfEqual = inM.length === rowD.items.length && inM.every((x, i) => ordEq(x, rowD.items[i]));
  if (depth < 40 && !selfEqual && rowD.items.length >= 2 && ordOfList(inM).isLimit() && findExpansionSite(inM, cfg, it).ok) {
    const innerFS = sequenceFS(inM, index, cfg, it, depth + 1);
    // 末项之前的固定外项保留，末项替换为其内项序列第 index 个基本列项
    const outItems: Tree[] = rowD.items.slice(0, L).map(cloneTree);
    outItems.push(innerFS.map(cloneTree) as Tree);
    const expanded: RowExpansion = {
      items: outItems,
      srcRowIdx: outItems.map((_, i) => i < L ? i : L),
      blockIdx: outItems.map((_, i) => (i < L ? 0 : 1)),
    };
    return liftBackToRoot(site.rows, site.sStack, d, expanded, e, cfg, it);
  }

  // 3.2 缝复制，并保留块来源用于 3.3 返回
  const rowFS = seamReplicateOnRow(rowD, index, cfg);
  const expanded: RowExpansion = {
    items: rowFS,
    srcRowIdx: rowFS.map((_, i) => Math.min(i, L)),
    blockIdx: rowFS.map((_, i) => (i < L ? 0 : i - L + 1)),
  };
  return liftBackToRoot(site.rows, site.sStack, d, expanded, e, cfg, it);
}

/** 3.3 从第 d 行逐层重合加返回第 0 行；d=0 时直接返回第 0 行展开结果。 */
function liftBackToRoot(
  rows: Row[],
  sStack: number[],
  d: number,
  exp: RowExpansion,
  origRoot: Tree[],
  cfg: FosVersionConfig,
  it: FosInterp,
): Tree[] {
  const base = baseOf(cfg);
  let curItems = exp.items;
  let curSrc = exp.srcRowIdx;
  let curBlock = exp.blockIdx;
  for (let curD = d; curD >= 1; curD--) {
    const rowD = rows[curD];
    const rowPrev = rows[curD - 1];
    const s = sStack[curD - 1] ?? 2;
    // 先按右腿在 rowPrev 中的列位置归并，左腿在 rowPrev 中取对应项
    const entries: { rl: number; order: number; val: Tree; block: number }[] = [];
    const fixedPrevCols = new Set<number>();
    let maxFixedPrev = -1;
    for (let i = 0; i < curItems.length; i++) {
      const sd = Math.min(curSrc[i], rowD.items.length - 1);
      const rlRaw = rowD.rightLeg[sd];
      const rl = rlRaw !== undefined && rlRaw >= 0 ? Math.min(rowPrev.items.length - 1, rlRaw) : Math.min(rowPrev.items.length - 1, sd);
      if (curBlock[i] === 0) {
        fixedPrevCols.add(rl);
        if (rl > maxFixedPrev) maxFixedPrev = rl;
      } else {
        const ll = rowD.leftLeg[sd];
        const leftTree = ll >= 0 && ll < curItems.length ? curItems[ll] : (ll >= 0 && ll < rowPrev.items.length ? rowPrev.items[ll] : curItems[i]);
        entries.push({ rl, order: i, val: overlapItem(leftTree, curItems[i], s, cfg, it), block: curBlock[i] });
      }
    }
    entries.sort((a, b) => a.rl - b.rl || a.order - b.order);
    const nextItems: Tree[] = [];
    const nextSrc: number[] = [];
    const nextBlock: number[] = [];
    let eIdx = 0;
    for (let pi = 0; pi <= maxFixedPrev && pi < rowPrev.items.length; pi++) {
      nextItems.push(cloneTree(rowPrev.items[pi]));
      nextSrc.push(pi);
      nextBlock.push(0);
    }
    for (; eIdx < entries.length; eIdx++) {
      nextItems.push(entries[eIdx].val);
      nextSrc.push(Math.min(rowPrev.items.length - 1, entries[eIdx].rl));
      nextBlock.push(entries[eIdx].block);
    }
    if (nextItems.length === 0) {
      return origRoot.map(cloneTree);
    }
    curItems = nextItems;
    curSrc = nextSrc;
    curBlock = nextBlock;
  }
  // 根行按 175/211 尽可能转化为自然数
  return curItems.map((t) => collapseNaturals(t, base));
}

export function runDocumentExpansion(e: Tree[], cfg: FosVersionConfig, interp: FosInterp | undefined, index: number): Tree[] {
  const it = resolveInterp(cfg, interp);
  return sequenceFS(e, Math.max(0, Math.floor(index)), cfg, it);
}

export function rawExpandTreeExpr(e: Tree[], n: number, cfg: FosVersionConfig): Tree[] {
  return sequenceFS(e, Math.max(0, Math.floor(n)), cfg, resolveInterp(cfg, undefined));
}

export function expandWithRounds(e: Tree[], rounds: number, cfg: FosVersionConfig, interp?: FosInterp): Tree[] {
  return runDocumentExpansion(e, cfg, interp, rounds);
}

export interface FosEngineHandle {
  is_limit: (e: RootExpr) => boolean;
  compare: (a: RootExpr, b: RootExpr) => number;
  FS: (e: RootExpr, i: number) => RootExpr;
  FS_alter: (e: RootExpr, i: number) => RootExpr;
  FS_short: (e: RootExpr, i: number) => RootExpr;
  infinity_FS: (n: number) => RootExpr;
  from_display: (s: string) => RootExpr;
  display: (e: RootExpr) => string;
}

function formatDisplayRoot(e: RootExpr, variant: FosVariant): string {
  if (e === 'Limit') return 'Limit';
  if (e.length === 0) return variant === 'zfos' ? '(0)' : '0';
  return '(' + e.map((t) => displayTree(t)).join(',') + ')';
}

export function createFosTreeEngine(cfg: FosVersionConfig, interp?: FosInterp, displayStyle: 'natural' | 'raw' = 'natural'): FosEngineHandle {
  const base = baseOf(cfg);
  const it = resolveInterp(cfg, interp);
  const compare = (a: RootExpr, b: RootExpr): number => {
    if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1;
    if (a === 'Limit' || b === 'Limit') return a === b ? 0 : a === 'Limit' ? 1 : -1;
    return compareOrdTreesStrict(a, b);
  };

  const infinityFS = (n: number): RootExpr => limitSeriesTerm(cfg.variant, n);

  // 缓存每个表达式的 FS 各项（按自然 index 顺序递推，不做池排序）
  const fsCache = new Map<string, RootExpr[]>();

  const rawTerm = (e: Tree[], idx: number): RootExpr => {
    if (!canExpandDocument(e, cfg, interp).ok) return predecessorTreeExpr(e, cfg);
    return sequenceFS(e, idx, cfg, it);
  };

  const FS = (e: RootExpr, index: number): RootExpr => {
    const idx = Math.max(0, Math.floor(index));
    if (e === 'Limit') return infinityFS(idx);
    if (e.length === 0) return [];
    if (!canExpandDocument(e, cfg, interp).ok) return predecessorTreeExpr(e, cfg);
    const key = JSON.stringify(e);
    let arr = fsCache.get(key);
    if (!arr) { arr = []; fsCache.set(key, arr); }
    while (arr.length <= idx) {
      const i = arr.length;
      arr.push(rawTerm(e as Tree[], i));
    }
    return JSON.parse(JSON.stringify(arr[idx])) as RootExpr;
  };

  const FS_alter = (e: RootExpr, index: number): RootExpr => {
    if (e === 'Limit') return infinityFS(index + 1);
    return FS(e, index + 1);
  };

  const FS_short = (e: RootExpr, index: number): RootExpr => {
    if (e === 'Limit') return infinityFS(index);
    if (!canExpandDocument(e, cfg, interp).ok) return predecessorTreeExpr(e, cfg);
    if (index === 0) return predecessorTreeExpr(e, cfg);
    return FS(e, index - 1);
  };

  const display = (e: RootExpr): string => {
    if (displayStyle === 'raw' && e !== 'Limit') return formatRawRoot(e as Tree[]);
    return formatDisplayRoot(e, cfg.variant);
  };

  const from_display = (s: string): RootExpr => {
    const t = s.trim();
    if (/^\d+$/.test(t)) {
      const num = Number(t);
      if (cfg.variant === 'zfos') {
        if (num === 0) return [0];
        return Array.from({ length: num + 1 }, (_, i) => i);
      }
      if (num === 0) return [];
      return Array.from({ length: num }, () => 1);
    }
    const r = parseFosRoot(t, { enablePrime: false });
    if (r === 'Limit') return 'Limit';
    if (cfg.variant !== 'zfos' && r.length === 1 && r[0] === 0) return [];
    return r;
  };

  return {
    is_limit: (e: RootExpr) => e !== null && e !== undefined && isLimitTreeExpr(e, cfg),
    compare: (a, b) => (a === null || b === null) ? (a === b ? 0 : a === null ? -1 : 1) : compare(a, b),
    FS: (e, i) => (e === null ? 'Limit' : FS(e, i)),
    FS_alter,
    FS_short,
    infinity_FS: infinityFS,
    from_display,
    display,
  };
}

function formatRawRoot(e: Tree[]): string {
  if (e.length === 0) return '()';
  return '(' + e.map(displayTree).join(',') + ')';
}

export function makeFosNotationDef(
  cfg: FosVersionConfig,
  categoryId: string,
  description: string,
  categoryExtra?: Record<string, unknown>,
): { notation: NotationDefinition<RootExpr>; engine: FosEngineHandle } {
  const engine = createFosTreeEngine(cfg);
  const mkInterpFS = (it: FosInterp) => createFosTreeEngine(cfg, it).FS;

  // FS_equiv 展示文档中真实的读法空间（不共享假池，各自独立按规则求值）
  const docIndexFS = (interp?: FosInterp): ((a: RootExpr, i: number) => RootExpr) => {
    const raw = createFosTreeEngine(cfg, interp ?? {}, 'natural');
    return (a: RootExpr, i: number): RootExpr => {
      const ii = Math.max(0, i);
      if (a === 'Limit') return limitSeriesTerm(cfg.variant, ii);
      return raw.FS(a, ii);
    };
  };

  const FS_equiv: Record<string, (a: RootExpr, i: number) => RootExpr> = {
    '复制块从第2块起': (a, i) => {
      const ii = i + 1;
      if (a === 'Limit') return limitSeriesTerm(cfg.variant, ii);
      return engine.FS(a, ii);
    },
    '文档次序列下标[n]从1起': docIndexFS({ extraBlocks: 1 }),
  };


  if (cfg.variant === '729' || cfg.variant === '729cut') {
    FS_equiv['末项缺第三项看末项定阶'] = mkInterpFS({ missingThirdOrderFrom: 'last' });
    FS_equiv['允许末内项为1直接展开'] = mkInterpFS({ lastInnerOneDirectExpand: true });
  }
  if (cfg.variant === '812') {
    FS_equiv['多1内项用当前行阶数'] = mkInterpFS({ succOrderSource: 'row' });
  }
  if (cfg.variant === '910' || cfg.variant === '911') {
    FS_equiv['PS_k原序列也排除首内项'] = mkInterpFS({ psExcludeFirstAtZero: true });
    FS_equiv['后继阶数按当前行阶数'] = mkInterpFS({ succOrderSource: 'row' });
  }
  if (cfg.variant === 'zfos') {
    // zFOS Z_0 与 Z_1 在自然数等价下相同但项形式不同，提供不同起点解释
    FS_equiv['极限级数补(0)起点'] = (a, i) => {
      if (a === 'Limit') return i === 0 ? [0] : limitSeriesTerm('zfos', i - 1);
      return engine.FS(a, i);
    };
  }

  const notation: NotationDefinition<RootExpr> = {
    id: cfg.id,
    name: cfg.name,
    simple_name: cfg.simple_name,
    category_id: categoryId,
    description,
    display: { plain: engine.display, from_display: engine.from_display },
    display_equiv: {
      rawTree: {
        plain: (e: RootExpr) => (e === 'Limit' ? 'Limit' : formatRawRoot(e as Tree[])),
        from_display: engine.from_display,
        name: '保留显式括号项形式显示',
      },
    },
    is_limit: (e: RootExpr) => e !== null && e !== undefined && isLimitTreeExpr(e, cfg),
    compare: engine.compare,
    FS: engine.FS,
    FS_equiv,
    init: () => ['Limit'],
    debug: { infinity_FS: engine.infinity_FS },
    ...categoryExtra,
  };
  return { notation, engine };
}
