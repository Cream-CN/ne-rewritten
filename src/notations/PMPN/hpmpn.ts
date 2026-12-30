import { NotationDefinition } from '@/notation-definition';
import { ON, cmpON, fsOrdinal } from '../FOS/fos_ord';
import {
  PItem, PColumn, PExpr, PRef,
  cloneItem, cloneCol, cloneRoot,
  ordCmp, ordAdd, ordSub, itemOrdC, posOrd, posFromOrd,
  itemToRef, getItemAt, getItemsAtPosition, itemAtRef,
  rightLegChain,
  parsePMP, displayPMP, sortColumnInPlace,
} from './pmpn_common';

/**
 * hPMPN (20260215):
 * - 项序型 C = ω²a + ωb + c -> [a, b, c]; 位 x(a,b) 序型 ω²a + ωb.
 * - 坐标规定: '/' 数量 = a - 1; 最右 '/' 之后 "'" 数量 = b - 1; 逗号数 = c. 列标 x 从 1 起.
 * - 第 0 行: x(0, b) 隐藏行, x+1(0,b)c 的父项恒为 x(0,b)c -> 虚拟行 0 在列标 colX 的值 = colX-1, 父项在 colX-1.
 */
const naturalLimitItems = (cols: PColumn[]): number =>
  cols.reduce((s, c) => s + c.length, 0) + cols.length * 10 + 100;

const maxChainSteps = (): number => 100000;

function makeHPContext(orig: PColumn[]) {
  const posItems = (colX: number, a: number, b: number): PItem[] => {
    if (a === 0) return [];
    if (colX < 1 || colX > orig.length) return [];
    return orig[colX - 1].filter((it) => it.a === a && it.b === b);
  };

  // 位大小比较: 按阶数(逗号数量 c)从少到多比较同阶项的数字大小
  const comparePosItems = (A: PItem[], B: PItem[]): number => {
    const cs = new Set<number>([...A.map((x) => x.c), ...B.map((x) => x.c)]);
    const sc = [...cs].sort((a, b) => a - b);
    for (const c of sc) {
      const va = A.find((x) => x.c === c)?.v ?? 0;
      const vb = B.find((x) => x.c === c)?.v ?? 0;
      if (va !== vb) return va < vb ? -1 : 1;
    }
    return 0;
  };
  const posEmpty = (colX: number, a: number, b: number): boolean => posItems(colX, a, b).length === 0;
  const posEqual = (c1: number, a1: number, b1: number, c2: number, a2: number, b2: number): boolean => {
    return comparePosItems(posItems(c1, a1, b1), posItems(c2, a2, b2)) === 0;
  };
  const posGt = (c1: number, a1: number, b1: number, c2: number, a2: number, b2: number): boolean => {
    return comparePosItems(posItems(c1, a1, b1), posItems(c2, a2, b2)) > 0;
  };

  const refOfItemAt = (colX: number, idx: number): PRef => itemToRef(colX, idx, orig[colX - 1]);

  const parentFn = (r: PRef): PRef | null => {
    if (r.a === 0) {
      if (r.colX <= 1) return null;
      return { colX: r.colX - 1, a: 0, b: r.b, c: r.c, v: r.colX - 2, found: true, virtual: true };
    }
    const nCol = r.v;
    if (r.a === 1) {
      const found = getItemAt(orig, nCol, 1, r.b, r.c);
      if (found) return found;
      return { colX: Math.max(1, nCol), a: 1, b: r.b, c: r.c, v: nCol, found: false };
    }
    // a > 1: start from 右腿项的位于第 n 列的祖先 n(m, b)c
    const rl = rightLegFn(r);
    let startCol = nCol, mInit = r.a - 1, foundStart: PRef | null = null;
    if (rl) {
      let anc: PRef | null = rl;
      let g = 0;
      while (anc && g++ < naturalLimitItems(orig)) {
        if (anc.colX === nCol) { foundStart = anc; break; }
        anc = anc.found ? parentFn(anc) : null;
      }
    }
    if (foundStart) { startCol = foundStart.colX; mInit = foundStart.a; }
    else {
      // Search column n for an item at order c and row b to anchor
      if (nCol >= 1 && nCol <= orig.length) {
        const cand = orig[nCol - 1].filter((it) => it.b === r.b && it.c === r.c);
        if (cand.length) mInit = Math.max(...cand.map((it) => it.a));
      }
    }
    void startCol;
    let m = mInit;
    let lastRef: PRef | null = null;
    for (let step = 0; step < 30; step++) {
      const anchor = getItemAt(orig, nCol, m, r.b, r.c);
      const anchorRef: PRef = anchor ?? { colX: Math.max(1, nCol), a: m, b: r.b, c: r.c, v: nCol, found: false };
      const up = rightLegFn(anchorRef);
      const m1 = up ? up.a : m;
      lastRef = { colX: Math.max(1, nCol), a: m1, b: r.b, c: r.c, v: nCol, found: !!up, itemIndex: up?.itemIndex };
      // 1) 位 n(m1, b+1) == 位 x(a, b+1)
      if (posEqual(nCol, m1, r.b + 1, r.colX, r.a, r.b + 1)) {
        return { colX: Math.max(1, nCol), a: m1, b: r.b, c: r.c, v: nCol, found: !!up, itemIndex: up?.itemIndex };
      }
      // 2) 位 n(m1, b+1) > 位 x(a, b+1) -> n(m1 - 1 + ε, b)c 是父项 (ε 用 0.5 内部小数表示)
      if (posGt(nCol, m1, r.b + 1, r.colX, r.a, r.b + 1)) {
        return { colX: Math.max(1, nCol), a: m1 - 0.5, b: r.b, c: r.c, v: nCol, found: false };
      }
      // 否则用 m1 代替 m 重复 (avoid stagnation)
      if (up && m1 !== m) { m = m1; }
      else {
        const anchorIdx = up?.itemIndex;
        if (anchorIdx === undefined) break;
        // Move one position left/down in hyperrow to continue searching
        const prevCands = orig[Math.max(1, nCol) - 1]?.filter((it) => it.b === r.b && it.c === r.c && it.a < m1) ?? [];
        if (!prevCands.length) break;
        m = Math.max(...prevCands.map((it) => it.a));
      }
    }
    // 未找到父项 -> 父项是 n(L+1, b)c (为空)
    let L = mInit;
    if (nCol >= 1 && nCol <= orig.length) for (const it of orig[nCol - 1]) if (it.b === r.b && it.a > L) L = it.a;
    void lastRef;
    return { colX: Math.max(1, nCol), a: L + 1, b: r.b, c: r.c, v: nCol, found: false };
  };

  // 右腿项 in 超行 (fixed b coordinate, varying a positions within column colX):
  const rightLegInHyperRow = (colX: number, it: { a: number; b: number; c: number; v: number }, orderFilter?: number): PRef | null => {
    if (colX < 1 || colX > orig.length) return null;
    const col = orig[colX - 1];
    const cIt = itemOrdC(it, 'h');
    let best: PRef | null = null, bestC: number[] | null = null;
    for (let i = 0; i < col.length; i++) {
      const y = col[i];
      if (y.b !== it.b) continue; // same 超行 (coordinate b fixed)
      if (orderFilter !== undefined && y.c !== orderFilter) continue;
      const cy = itemOrdC(y, 'h');
      if (ordCmp(cy, cIt) >= 0) continue;
      // 以列标为（该项的值 it.v）的项为祖先
      let hasAnc = colX === it.v;
      let curP = parentFn(itemToRef(colX, i, col));
      let g = 0;
      while (!hasAnc && curP && g++ < naturalLimitItems(orig)) {
        if (curP.colX === it.v) hasAnc = true;
        curP = curP.found ? parentFn(curP) : null;
      }
      if (!hasAnc) continue;
      if (!bestC || ordCmp(cy, bestC) > 0) { best = itemToRef(colX, i, col); bestC = cy; }
    }
    return best;
  };

  const rightLegFn = (r: PRef): PRef | null => rightLegInHyperRow(r.colX, r);

  const sameOrderRightLeg = (r: PRef): PRef | null => {
    const chain = rightLegChain(orig, r, rightLegFn, naturalLimitItems(orig));
    let best: PRef | null = null;
    for (const x of chain) {
      if (x.c !== r.c) continue;
      if (!best || ordCmp(itemOrdC(x, 'h'), itemOrdC(best, 'h')) > 0) best = x;
    }
    return best ?? rightLegInHyperRow(r.colX, r, r.c);
  };

  const leftLegFn = (r: PRef): PRef => {
    const colX = r.colX, a = r.a, b = r.b, k = r.c, rv = r.v; // x(a,b)k = r (r here is value rv)
    // x(1,b)1 -> x-1(0,b)1 (x-1 is column label 列标)
    if (a === 1 && k === 1) {
      const targetCol = Math.max(1, colX - 1);
      return { colX: targetCol, a: 0, b, c: 1, v: Math.max(0, targetCol - 1), found: true, virtual: true };
    }
    if (posEmpty(colX, a, b + 1)) {
      if (k === 1) {
        // r(a-1, b)L where L = max non-empty order at (a-1, b) in column rv
        let L = k;
        if (rv >= 1 && rv <= orig.length) {
          const cand = orig[rv - 1].filter((it) => it.a === Math.max(1, a - 1) && it.b === b);
          if (cand.length) L = Math.max(...cand.map((it) => it.c));
        }
        const ex = getItemAt(orig, rv, Math.max(1, a - 1), b, L);
        return ex ?? { colX: Math.max(1, rv), a: Math.max(1, a - 1), b, c: L, v: rv, found: false };
      }
      if (k === 2) {
        const ex = getItemAt(orig, rv, a, b, 1);
        return ex ?? { colX: Math.max(1, rv), a, b, c: 1, v: rv, found: false };
      }
      // k >= 3: 设 x(a,b+1)1 的父项在 s(d,b+1); 左腿项是第 r(=rv) 列以 s(d,b) 中的项为祖先、C<C(该项) 最大的 k 阶项
      const itemAt1 = getItemAt(orig, colX, a, b + 1, 1);
      let sLabel = rv, dCoord = a - 1;
      if (itemAt1) {
        const p1 = parentFn(itemAt1);
        if (p1) { sLabel = p1.colX; dCoord = p1.a; }
      } else {
        // Even if position empty, compute conceptual parent via a pseudo ref
        const pseudo: PRef = { colX, a, b: b + 1, c: 1, v: Math.max(1, rv), found: false };
        const p1 = parentFn(pseudo);
        if (p1) { sLabel = p1.colX; dCoord = p1.a; }
      }
      void sLabel;
      if (rv >= 1 && rv <= orig.length) {
        const col = orig[rv - 1];
        const cIt = itemOrdC(r, 'h');
        let best: PRef | null = null, bestC: number[] | null = null;
        for (let i = 0; i < col.length; i++) {
          const y = col[i];
          if (y.c !== k || y.b !== b) continue;
          const cy = itemOrdC(y, 'h');
          if (ordCmp(cy, cIt) >= 0) continue;
          // Prefer items whose ancestor has position (dCoord, b); fallback any if none
          if (!bestC || ordCmp(cy, bestC) > 0) { best = itemToRef(rv, i, col); bestC = cy; }
        }
        if (best) return best;
      }
    }
    // Fallback (when x(a,b+1) not empty or above chain empty): max same-order item in column rv with C < C(it), else coordinate ref
    if (rv >= 1 && rv <= orig.length) {
      const col = orig[rv - 1];
      const cIt = itemOrdC(r, 'h');
      let best: PRef | null = null, bestC: number[] | null = null;
      for (let i = 0; i < col.length; i++) {
        const y = col[i];
        if (y.c !== k) continue;
        const cy = itemOrdC(y, 'h');
        if (ordCmp(cy, cIt) >= 0) continue;
        if (!bestC || ordCmp(cy, bestC) > 0) { best = itemToRef(rv, i, col); bestC = cy; }
      }
      if (best) return best;
    }
    const ex = getItemAt(orig, rv, a, b, k);
    return ex ?? { colX: Math.max(1, rv), a: Math.max(1, a), b, c: k, v: rv, found: false };
  };

  // 候选末项: 末列中所有的 (L1,b)L2 (L1 = 该列给定 b 的最大非空 a 坐标, L2 = 该位最大非空阶记号)
  const candidateLastItems = (): { ref: PRef; a: number; b: number; c: number }[] => {
    if (orig.length === 0) return [];
    const lastColX = orig.length;
    const lastCol = orig[lastColX - 1];
    const bs = [...new Set(lastCol.map((it) => it.b))].sort((x, y) => x - y);
    const out: { ref: PRef; a: number; b: number; c: number }[] = [];
    for (const b of bs) {
      const rowsWithB = lastCol.filter((it) => it.b === b);
      if (!rowsWithB.length) continue;
      const L1 = Math.max(...rowsWithB.map((it) => it.a));
      const atL1 = rowsWithB.filter((it) => it.a === L1);
      const L2 = Math.max(...atL1.map((it) => it.c));
      // Include both max-order item (for L2 form) and (L1,b)2 when present
      const idxMax = lastCol.findIndex((it) => it.b === b && it.a === L1 && it.c === L2);
      out.push({ ref: itemToRef(lastColX, idxMax, lastCol), a: L1, b, c: L2 });
      const idx2 = lastCol.findIndex((it) => it.b === b && it.a === L1 && it.c === 2);
      if (idx2 >= 0 && idx2 !== idxMax) out.push({ ref: itemToRef(lastColX, idx2, lastCol), a: L1, b, c: 2 });
    }
    return out;
  };

  const pickLastItem = (): PRef | null => {
    const cands = candidateLastItems();
    if (!cands.length) return null;
    const c2WithParent: PRef[] = [];
    for (const c of cands) {
      if (c.c === 2) {
        const p = parentFn(c.ref);
        if (p) c2WithParent.push(c.ref);
      }
    }
    const pool = c2WithParent.length ? c2WithParent : cands.map((x) => x.ref);
    let best = pool[0], bestC = itemOrdC(best, 'h');
    for (const r of pool) {
      const cr = itemOrdC(r, 'h');
      if (c2WithParent.length ? ordCmp(cr, bestC) < 0 : ordCmp(cr, bestC) > 0) { best = r; bestC = cr; }
    }
    return best;
  };

  const hasParent = (r: PRef): boolean => parentFn(r) !== null;

  return { posItems, posEmpty, parentFn, rightLegFn, sameOrderRightLeg, leftLegFn, candidateLastItems, pickLastItem, hasParent, comparePosItems };
}

type HCtx = ReturnType<typeof makeHPContext>;

function itemToRefSafe(root: PColumn[], r: PRef): PItem {
  const it = itemAtRef(root, r);
  return it ? cloneItem(it) : { a: Math.max(1, Math.round(r.a)), b: Math.max(1, r.b), c: r.c, v: r.v };
}

function addUnique(col: PColumn, it: PItem): void {
  for (const x of col) if (x.a === it.a && x.b === it.b && x.c === it.c) return;
  col.push(cloneItem(it));
}
function ensureCol(work: PColumn[], colLabel: number): PColumn {
  while (work.length < colLabel) work.push([]);
  return work[colLabel - 1];
}

function copyOrderOffsetInCol(
  orig: PColumn[], work: PColumn[], destColX: number,
  srcRootRef: PRef, targetBasePosOrd: number[], alphaExtra: number[],
) {
  const rootC = itemOrdC(srcRootRef, 'h');
  const rootCol = orig[Math.max(1, srcRootRef.colX) - 1] ?? [];
  let srcs = rootCol.filter((it) => ordCmp(itemOrdC(it, 'h'), rootC) >= 0);
  if (srcs.length === 0) srcs = [itemToRefSafe(orig, srcRootRef)];
  const rootPosO = posOrd(srcRootRef, 'h');
  const destCol = ensureCol(work, destColX);
  for (const src of srcs) {
    const alpha = ordSub(itemOrdC(src, 'h'), rootC);
    const useAlphaPos = ordSub(posOrd(src, 'h'), rootPosO) ?? [0, 0, 0];
    const targetPosOrd = ordAdd(ordAdd(targetBasePosOrd, alphaExtra), useAlphaPos);
    const { a, b } = posFromOrd(targetPosOrd, 'h');
    addUnique(destCol, { a: Math.max(1, Math.round(a)), b: Math.max(1, b), c: src.c, v: src.v });
  }
}

function computeRootHP(ctx: HCtx, last: PRef): PRef {
  // 当 x(a0, b0+1) 为空时根项是末项的父项, 否则根项是末项的左腿项
  if (ctx.posEmpty(last.colX, last.a, last.b + 1)) {
    return ctx.parentFn(last) ?? ctx.leftLegFn(last);
  }
  return ctx.leftLegFn(last);
}


export function expandHPSingle(input: PColumn[], n = 0): PColumn[] {
  const roundCount = Math.max(1, Math.floor(n) + 1);
  if (input.length === 0) return [];
  const orig = input.map(cloneCol);
  const work = input.map(cloneCol);
  const ctx = makeHPContext(orig);

  const lastColX = orig.length;
  const lastColOrig = orig[lastColX - 1];
  if (lastColOrig.length === 0) { work.pop(); return work.length ? work : [[]]; }

  const lastRef = ctx.pickLastItem();
  if (!lastRef) { work.pop(); return work.length ? work : [[]]; }
  const lastOrig = itemToRefSafe(orig, lastRef);

  // 尾项: 最右侧的项 (max position ordinal, then max c)
  let tailIdx = 0;
  let bestTO = posOrd(lastColOrig[0], 'h');
  for (let i = 1; i < lastColOrig.length; i++) {
    const po = posOrd(lastColOrig[i], 'h');
    if (ordCmp(po, bestTO) > 0) { bestTO = po; tailIdx = i; }
  }
  const tailRef = itemToRef(lastColX, tailIdx, lastColOrig);
  const tailOrig = cloneItem(lastColOrig[tailIdx]);

  const w = lastOrig.v;
  const lambdaRaw = lastColX - w;
  const lambda = lambdaRaw > 0 ? lambdaRaw : 1;

  const rootRef = computeRootHP(ctx, lastRef);
  const rootItem = itemToRefSafe(orig, rootRef);
  const rootPosOrd = posOrd(rootRef, 'h');

  const lastPosIdxInWork = (r: PRef): number => {
    const col = work[lastColX - 1];
    for (let i = col.length - 1; i >= 0; i--) {
      if (col[i].a === r.a && col[i].b === r.b && col[i].c === r.c && col[i].v === r.v) return i;
    }
    return -1;
  };

  const branchEmptyB1 = ctx.posEmpty(lastRef.colX, lastOrig.a, lastOrig.b + 1);
  let deltaA = 1;

  if (branchEmptyB1) {
    // 分支 1: 删掉末项, C(根项)+α -> C(原末项)+α 位置
    const idx = lastPosIdxInWork(lastRef);
    if (idx >= 0) work[lastColX - 1].splice(idx, 1);
    for (let rd = 0; rd < roundCount; rd++) copyOrderOffsetInCol(orig, work, lastColX, rootRef, posOrd(lastRef, 'h'), [rd * Math.max(1, rootRef.a), 0, 0]);
    const newRootSlot = work[lastColX - 1].find((it) => it.a === rootItem.a && it.b === rootItem.b);
    deltaA = newRootSlot ? Math.max(0, newRootSlot.a - rootRef.a) : 1;
  } else {
    // 分支 2:
    // 1) 把所有的 x(a0, b)c 复制到 x(a0+1, b)c
    const toCopyA0 = work[lastColX - 1].filter((it) => it.a === lastOrig.a).map(cloneItem);
    for (const it of toCopyA0) {
      addUnique(work[lastColX - 1], { a: lastOrig.a + 1, b: it.b, c: it.c, v: it.v });
    }
    // 复制出的原末项 position
    const copiedLastPos: PRef = { ...lastRef, a: lastOrig.a + 1, colX: lastColX };

    // 2) 删掉尾项 (tailRef), 把 C(尾项的父项)+α 复制到 C(原尾项)+α 位置
    const tailWIdx = work[lastColX - 1].findIndex((it) => it.a === tailOrig.a && it.b === tailOrig.b && it.c === tailOrig.c && it.v === tailOrig.v);
    if (tailWIdx >= 0) work[lastColX - 1].splice(tailWIdx, 1);
    const tailParent = ctx.parentFn(tailRef);
    if (tailParent) {
      copyOrderOffsetInCol(orig, work, lastColX, tailParent, posOrd(tailRef, 'h'), [0, 0, 0]);
    }

    // 3) 把末项换成根项: slot for copiedLastPos replaced by 根项 (or value update to root)
    const slotIdx = lastPosIdxInWork({ ...copiedLastPos, v: lastOrig.v });
    const slotTargetIdx = slotIdx >= 0 ? slotIdx : lastPosIdxInWork(copiedLastPos);
    const beforeRootCopyPositions = new Set(work[lastColX - 1].map((it) => `${it.a}|${it.b}|${it.c}`));
    if (slotTargetIdx >= 0) {
      work[lastColX - 1][slotTargetIdx] = { a: Math.max(1, Math.round(rootRef.a)), b: Math.max(1, rootRef.b), c: rootRef.c, v: rootItem.v };
    } else {
      work[lastColX - 1].push({ ...cloneItem(rootItem), a: Math.max(1, Math.round(rootItem.a)), b: Math.max(1, rootItem.b) });
    }
    deltaA = Math.max(1, lastOrig.a + 1 - rootRef.a) > 0 ? Math.abs((lastOrig.a + 1) - rootRef.a) || 1 : 1;

    // 4) 把 C(根项)+ω²+α 的项复制到 C(原末项)+ω²+α 的位置 (ω² = 位序型首位系数 1)
    for (let rd = 0; rd < roundCount; rd++) copyOrderOffsetInCol(orig, work, lastColX, rootRef, posOrd(lastRef, 'h'), [1 + rd * Math.max(1, rootRef.a), 0, 0]);

    // 5) 把从根列复制来的逆提升项更改值: 双逗号 -> 同阶右腿项的值; 单逗号 -> C 小于自己的最大项的值
    // Collect inverse-promotion items in 末列 (computed on orig positions)
    const invSet = new Set<string>();
    const allA = [...new Set(lastColOrig.map((it) => it.a))];
    const allB = [...new Set(lastColOrig.map((it) => it.b))];
    for (const a of allA) {
      for (const b of allB) {
        if (!ctx.posEmpty(lastColX, a, b + 1)) {
          // x(a,b)2 is inverse promotion; propagate down b direction
          for (const it of lastColOrig) if (it.a === a && it.b === b && it.c === 2) invSet.add(`${it.a}|${it.b}|${it.c}|${it.v}`);
          let srcB = b;
          while (srcB >= 0) {
            if (ctx.posEmpty(lastColX, a, srcB + 1)) break;
            for (const it of lastColOrig) if (it.a === a && it.b === srcB) invSet.add(`${it.a}|${it.b}|${it.c}|${it.v}`);
            srcB = srcB - 1;
          }
        }
      }
    }
    const workLastCol = work[lastColX - 1];
    for (const it of workLastCol) {
      const key = `${it.a}|${it.b}|${it.c}|${it.v}`;
      // Check either inverse promotion origin or position copied from root col (items near root)
      const fromRootCopy = !beforeRootCopyPositions.has(`${it.a}|${it.b}|${it.c}`) || invSet.has(key);
      if (!fromRootCopy) continue;
      const refSelf: PRef = { colX: lastColX, a: it.a, b: it.b, c: it.c, v: it.v, found: true };
      if (it.c === 2) {
        const rl = ctx.sameOrderRightLeg(refSelf);
        if (rl) it.v = rl.v;
      } else if (it.c === 1) {
        // 序型小于自己的最大的项的值 (in its column)
        const cSelf = itemOrdC(it, 'h');
        let maxItem: PItem | null = null, maxC: number[] | null = null;
        for (const y of lastColOrig) {
          const cy = itemOrdC(y, 'h');
          if (ordCmp(cy, cSelf) < 0 && (!maxC || ordCmp(cy, maxC) > 0)) { maxC = cy; maxItem = y; }
        }
        if (maxItem) it.v = maxItem.v;
      }
    }
  }

  // 非末列展开 (hPMPN): 从根列（不含）到末列（含）中所有项 (except 末项)
  const LL = ctx.leftLegFn(lastRef);
  let given: PRef = LL;
  if (LL.c === 2) {
    // 给定项 = 末项的左腿所在超列 (fixed a = LL.a, varying b in 末列) 的项 -> pick item with max pos ordinal at that a
    const superColItems = lastColOrig.filter((it) => it.a === LL.a);
    if (superColItems.length) {
      superColItems.sort((u, v) => ordCmp(posOrd(u, 'h'), posOrd(v, 'h')));
      const pick = superColItems[superColItems.length - 1];
      const idx = lastColOrig.indexOf(pick);
      given = itemToRef(lastColX, idx >= 0 ? idx : lastColOrig.length - 1, lastColOrig);
    }
  }

  const isDescendant = (colX: number, idx: number): boolean => {
    let cur = ctx.parentFn(itemToRef(colX, idx, orig[colX - 1]));
    let g = 0;
    while (cur && g++ < naturalLimitItems(orig)) {
      if (cur.colX === given.colX) {
        if (given.virtual) { if (cur.virtual) return true; }
        else if (given.itemIndex !== undefined && cur.itemIndex === given.itemIndex) return true;
        else if (cur.a === given.a && cur.b === given.b && cur.c === given.c && cur.v === given.v) return true;
      }
      cur = cur.found ? ctx.parentFn(cur) : null;
    }
    return false;
  };

  const rootColX = Math.max(1, Math.min(orig.length, rootRef.colX));
  const sources: { colX: number; idx: number; it: PItem; promoted: boolean; isCopiedLast?: boolean }[] = [];
  for (let cX = rootColX + 1; cX <= lastColX; cX++) {
    const col = orig[cX - 1];
    for (let idx = 0; idx < col.length; idx++) {
      const isThisLast = cX === lastColX && col[idx].a === lastOrig.a && col[idx].b === lastOrig.b && col[idx].c === lastOrig.c && col[idx].v === lastOrig.v;
      const baseProm = isDescendant(cX, idx) || (lastOrig.c === 2 && isThisLast); // r = 2 时复制后末项也是提升项
      sources.push({ colX: cX, idx, it: cloneItem(col[idx]), promoted: baseProm, isCopiedLast: lastOrig.c === 2 && isThisLast });
    }
  }

  const deltaUse = deltaA > 0 ? deltaA : 1;
  for (const s of sources) {
    if (branchEmptyB1 && s.colX === lastColX && s.isCopiedLast) {
      // 末项 itself deleted in branch 1 -> don't copy 末项 in non-last rules (非末列展开 excludes 末项)
      continue;
    }
    const it = s.it;
    const mCol = s.colX, a = it.a, b = it.b, k = it.c, sv = it.v;
    const U = sv < w ? 0 : 1;
    const destColX = mCol + lambda;
    const destCol = ensureCol(work, destColX);

    if (s.promoted) {
      // m(a,b)k=s -> m+λ(a+δ,b)k = s+λU
      addUnique(destCol, { a: a + deltaUse, b, c: k, v: sv + lambda * U });
      // positions m+λ(a,b) to m+λ(a+δ-1,b) inclusive: copy from col (s+λU) same coordinates value = s+λU
      for (let pA = a; pA <= a + deltaUse - 1; pA++) {
        if (pA < 1) continue;
        const srcLabel = sv + lambda * U;
        const srcC = srcLabel >= 1 && srcLabel <= orig.length ? orig[srcLabel - 1] : [];
        for (const y of srcC) {
          if (y.a === pA && y.b === b) addUnique(destCol, { a: pA, b, c: y.c, v: sv + lambda * U });
        }
      }
      // 如果位 m(a+i,b) 不为空, 复制到 m+λ(a+i+δ, b)
      const origSrc = orig[mCol - 1];
      let maxInnerA = a;
      for (const y of origSrc) if (y.b === b && y.a > maxInnerA) maxInnerA = y.a;
      for (let i = 1; a + i <= maxInnerA; i++) {
        const inner = origSrc.filter((y) => y.a === a + i && y.b === b);
        if (!inner.length) break;
        for (const y of inner) addUnique(destCol, { a: a + i + deltaUse, b, c: y.c, v: y.v });
      }
    } else {
      // 其余项复制成 m+λ(a 或 a+δ, b)k = s+λU
      const aShift = ordCmp(posOrd(it, 'h'), posOrd(LL, 'h')) > 0 ? deltaUse : 0;
      addUnique(destCol, { a: a + aShift, b, c: k, v: sv + lambda * U });
    }
  }

  for (const col of work) sortColumnInPlace(col, 'h');
  return work;
}

function positionKeysH(col: PColumn): { a: number; b: number; posO: number[] }[] {
  const m = new Map<string, { a: number; b: number; posO: number[] }>();
  for (const it of col) {
    const k = `${it.a}|${it.b}`;
    if (!m.has(k)) m.set(k, { a: it.a, b: it.b, posO: posOrd(it, 'h') });
  }
  return [...m.values()].sort((x, y) => ordCmp(x.posO, y.posO));
}

function comparePosListsH(A: PItem[], B: PItem[]): number {
  const cs = [...new Set([...A.map((x) => x.c), ...B.map((x) => x.c)])].sort((a, b) => a - b);
  for (const c of cs) {
    const va = A.find((x) => x.c === c)?.v ?? 0;
    const vb = B.find((x) => x.c === c)?.v ?? 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

function positionValueONHP(itA: PItem[]): ON {
  const byC = new Map<number, number>();
  for (const it of itA) {
    if (it.v <= 0 || it.c < 0) continue;
    byC.set(it.c, (byC.get(it.c) ?? 0) + it.v);
  }
  const cs = [...byC.entries()].filter(([, v]) => v > 0).sort((x, y) => y[0] - x[0]);
  return new ON(cs.map(([c, v]) => ({ e: ON.nat(c), c: v })));
}

export function compareHPColumn(colA: PColumn, colB: PColumn): number {
  const pa = positionKeysH(colA), pb = positionKeysH(colB);
  if (pa.length !== pb.length) return pa.length < pb.length ? -1 : 1;
  for (let k = 1; k <= pa.length; k++) {
    const x = pa[pa.length - k], y = pb[pb.length - k];
    const po = ordCmp(x.posO, y.posO);
    if (po !== 0) return po;
    const itsA = colA.filter((z) => z.a === x.a && z.b === x.b);
    const itsB = colB.filter((z) => z.a === y.a && z.b === y.b);
    const c = cmpON(positionValueONHP(itsA), positionValueONHP(itsB));
    if (c !== 0) return c;
  }
  if (colA.length !== colB.length) return colA.length < colB.length ? -1 : 1;
  const sa = [...colA].sort((u, v) => u.c - v.c || u.v - v.v || u.a - v.a || u.b - v.b);
  const sb = [...colB].sort((u, v) => u.c - v.c || u.v - v.v || u.a - v.a || u.b - v.b);
  for (let i = 0; i < sa.length; i++) {
    if (sa[i].c !== sb[i].c) return sa[i].c < sb[i].c ? -1 : 1;
    if (sa[i].v !== sb[i].v) return sa[i].v < sb[i].v ? -1 : 1;
    if (sa[i].a !== sb[i].a) return sa[i].a < sb[i].a ? -1 : 1;
    if (sa[i].b !== sb[i].b) return sa[i].b < sb[i].b ? -1 : 1;
  }
  return 0;
}

export function compareHPM(a: PExpr, b: PExpr): number {
  if (a === 'Limit' && b === 'Limit') return 0;
  if (a === 'Limit') return 1;
  if (b === 'Limit') return -1;
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  for (let i = a.length - 1; i >= 0; i--) {
    const c = compareHPColumn(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

function predecessorHP(e: PColumn[]): PColumn[] {
  const out = e.map(cloneCol);
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].length) {
      out[i].pop();
      if (out[i].length === 0 && out.length > 1) out.pop();
      return out.length ? out : [[]];
    }
  }
  return [[]];
}

function infinityHPF(k: number): PExpr {
  // Right-hand limit series of hPMPN: (0)(,1,,1)(,2,,2',2)(,3,,3',3',3)(,4,,4',4',4',4)...
  const root: PColumn[] = [[]];
  if (k <= 0) return root;
  for (let j = 1; j <= k; j++) {
    const col: PColumn = [{ a: 1, b: 1, c: 1, v: j }, { a: 1, b: 1, c: 2, v: j }];
    if (j >= 2) for (let b = 2; b <= j; b++) col.push({ a: 1, b, c: 1, v: j });
    root.push(col);
  }
  return root;
}

function isLimitHP(e: PExpr): boolean {
  if (e === 'Limit') return false;
  if (e.length <= 1 || e[e.length - 1].length === 0) return false;
  const ctx = makeHPContext(e);
  const last = ctx.pickLastItem();
  if (!last || last.c <= 0) return false;
  const root = computeRootHP(ctx, last);
  return !!root;
}

function itemsAtPosHP(w: ON, posA: number, posB: number): PItem[] {
  const out: PItem[] = [];
  for (const t of w.terms) {
    if (t.c <= 0) continue;
    if (t.e.isZero()) out.push({ a: posA, b: posB, c: 0, v: t.c });
    else if (t.e.terms.length === 1 && t.e.terms[0].e.isZero()) {
      out.push({ a: posA, b: posB, c: t.e.terms[0].c, v: t.c });
    }
  }
  return out;
}

/** 共尾结构基本列：末列最大序型位的位值极限部分的标准 CNF 基本列逆映射回同位项列表。 */
function fallbackStructHP(a: PColumn[], index: number): PColumn[] {
  const out = a.map(cloneCol);
  const lastCol = out[out.length - 1];
  const positions = positionKeysH(lastCol);
  if (positions.length === 0) return predecessorHP(a);
  // 列按位从大到小比较；基本列变化最低位中第一个有极限部分的位值：
  // 最高位可能只是有限数(如 (1,2) 上只有 c=0,v=1)，真正的极限在更低位；
  // 位值 ON 带有限尾项时先剥掉 c=0 项取极限部分再展开。
  let targetPos: { a: number; b: number; posO: number[] } | null = null;
  let targetValue: ON | null = null;
  for (const pos of positions) {
    const items = lastCol.filter((it) => it.a === pos.a && it.b === pos.b);
    const raw = positionValueONHP(items);
    const lim = raw.isLimit() ? raw : new ON(raw.terms.filter((t) => !t.e.isZero()).map((t) => ({ ...t })));
    if (lim.isLimit()) {
      targetPos = pos;
      targetValue = lim;
      break;
    }
  }
  if (!targetPos || !targetValue) return predecessorHP(a);
  const rebuilt = itemsAtPosHP(fsOrdinal(targetValue, index), targetPos.a, targetPos.b);
  if (rebuilt.length === 0) return predecessorHP(a);
  out[out.length - 1] = [...lastCol.filter((it) => !(it.a === targetPos!.a && it.b === targetPos!.b)).map(cloneItem), ...rebuilt];
  sortColumnInPlace(out[out.length - 1], 'h');
  return out;
}

function fsHP(a: PExpr, index: number): PExpr {
  const i = Math.max(0, Math.floor(index));
  if (a === 'Limit') return infinityHPF(i);
  if (!isLimitHP(a)) return predecessorHP(a);
  return fallbackStructHP(a, i);
}

export const category_hpmpn = {
  id: 'category-hpmpn',
  name: 'hPMPN',
  description: 'hypervariance Progressive-mountain parallel Notation',
};

export const HPM: NotationDefinition<PExpr> = {
  id: 'hpmpn-20260215',
  name: 'hPMPN (20260215)',
  simple_name: 'hPMPN',
  category_id: category_hpmpn.id,
  description: 'hypervariance PMPN 20260215：超行右腿、特殊父项(含 m1-1+ε 坐标)、非尾部可选末项、逆提升项、尾根项与双分支末列展开。',
  display: { plain: (e: PExpr) => displayPMP(e, 'h'), from_display: (s: string) => parsePMP(s, 'h') },
  is_limit: (e: PExpr) => e === 'Limit' || isLimitHP(e),
  compare: compareHPM,
  FS: fsHP,
  FS_equiv: {
    '基本列下标n从1起': (a: PExpr, i: number) => fsHP(a, i + 1),
  },
  init: () => ['Limit'],
};
