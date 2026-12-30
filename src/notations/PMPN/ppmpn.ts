import { NotationDefinition } from '@/notation-definition';
import { ON, cmpON, fsOrdinal } from '../FOS/fos_ord';
import {
  PItem, PColumn, PExpr, PRef,
  cloneItem, cloneCol, cloneRoot, cmpNum,
  ordCmp, ordAdd, ordSub, itemOrdC, posOrd, posFromOrd,
  itemToRef, getItemAt, getItemsAtPosition, itemAtRef,
  rightLegInColumn, rightLegChain,
  parsePMP, displayPMP, sortColumnInPlace, addItemToCol,
} from './pmpn_common';

export interface PPConfig {
  id: string;
  name: string;
  simple_name: string;
  is0312: boolean;
  u: boolean; // upPMPN changes
  s: boolean; // spPMPN: remove C(末项)>ω² r=1 special rule
  m: boolean; // MpPMPN: mutant 根项 & 末列展开
  description: string;
}

type PParentFn = (r: PRef) => PRef | null;

function createContext(origRoot: PColumn[], cfg: PPConfig) {
  const parentFn: PParentFn = (r) => {
    if (r.a === 0 && r.b === 0) {
      if (r.colX <= 1) return null;
      return { colX: r.colX - 1, a: 0, b: 0, c: r.c, v: r.colX - 2, found: true, virtual: true };
    }
    return getItemAt(origRoot, r.v, r.a, r.b, r.c);
  };
  const parentByIdx = (colX: number, idx: number): PRef | null => {
    const col = origRoot[colX - 1];
    if (!col || idx < 0 || idx >= col.length) return null;
    return parentFn(itemToRef(colX, idx, col));
  };

  const rightLegFn = (r: PRef, orderFilter?: number): PRef | null =>
    rightLegInColumn(origRoot, r.colX, r, 'p', parentByIdx, orderFilter);

  const sameOrderRightLeg = (r: PRef): PRef | null => {
    const chain = rightLegChain(origRoot, r, (x) => rightLegFn(x), origRoot.reduce((s2, c) => s2 + c.length, 0) + origRoot.length * 10 + 20);
    let best: PRef | null = null;
    for (const x of chain) {
      if (x.c !== r.c) continue;
      if (!best || ordCmp(itemOrdC(x, 'p'), itemOrdC(best, 'p')) > 0) best = x;
    }
    if (best) return best;
    return rightLegFn(r, r.c);
  };

  const refAtCoord = (colX: number, a: number, b: number, c: number, vHint: number): PRef => {
    const ex = getItemAt(origRoot, colX, a, b, c);
    if (ex) return ex;
    if (a === 0 && b === 0) return { colX: Math.max(1, colX), a: 0, b: 0, c, v: Math.max(0, Math.max(1, colX) - 1), found: true, virtual: true };
    return { colX: Math.max(1, colX), a, b, c, v: vHint, found: false };
  };

  // y = min{r(L,b0)k 的 L 值, c_RL}: L = max a in column labeled r with coordinate b0 and order k
  const maxAInColumnPosB = (colLabel: number, b0: number, k: number): number => {
    if (colLabel < 1 || colLabel > origRoot.length) return 1;
    let mx = 1;
    for (const it of origRoot[colLabel - 1]) {
      if (it.b === b0 && it.c === k && it.a > mx) mx = it.a;
    }
    return mx;
  };

  const leftLegOverride = new Map<string, PRef>();
  const refKey = (r: { colX: number; a: number; b: number; c: number }) => `${r.colX}|${r.a}|${r.b}|${r.c}`;

  const leftLegFn = (r: PRef): PRef => {
    const ov = leftLegOverride.get(refKey(r));
    if (ov) return ov;
    const RL = sameOrderRightLeg(r);
    const cRL = RL ? RL.a : r.a; // x(c,d)k+1 的 c 坐标数
    const xCol = r.colX;
    const colRVal = r.v; // r = 项的值

    if (!cfg.u) {
      // x(1,0)1 -> x-1(0,0)1 (x is column label 列标)
      if (r.a === 1 && r.b === 0 && r.c === 1) {
        return refAtCoord(Math.max(1, xCol - 1), 0, 0, 1, Math.max(0, xCol - 2));
      }
      // x(1,0)2 = r -> r(1,0)1
      if (r.a === 1 && r.b === 0 && r.c === 2) {
        return refAtCoord(colRVal, 1, 0, 1, colRVal);
      }
      // x(1,b+1)k = r -> r(y,b)k with b+1 = r.b
      if (r.a === 1 && r.b >= 1) {
        const b0 = r.b - 1;
        const Lv = maxAInColumnPosB(colRVal, b0, r.c);
        const y = Math.min(Lv, cRL);
        return refAtCoord(colRVal, y, b0, r.c, colRVal);
      }
    } else {
      // upPMPN variants
      if (r.a === 1 && r.b === 0 && r.c === 1) {
        return refAtCoord(Math.max(1, xCol - 1), 0, 0, 1, Math.max(0, xCol - 2));
      }
      if (r.a === 1 && r.b === 1 && r.c === 2) {
        return refAtCoord(colRVal, 1, 1, 1, colRVal);
      }
      if (r.a === 1 && r.b >= 2) {
        const b0 = r.b - 1; // b+1 in formula = r.b - 1
        const Lv = maxAInColumnPosB(colRVal, b0, r.c);
        const y = Math.min(Lv, cRL);
        return refAtCoord(colRVal, y, b0, r.c, colRVal);
      }
    }

    // General case: 列标 r (= r.v), 序型 min{C(右腿项), max{C(第r列项) | C < C(该项)}}
    const colR = colRVal >= 1 && colRVal <= origRoot.length ? origRoot[colRVal - 1] : null;
    const cThis = itemOrdC(r, 'p');
    let maxLowerC: number[] | null = null;
    if (colR) {
      for (const y of colR) {
        const cy = itemOrdC(y, 'p');
        if (ordCmp(cy, cThis) < 0 && (!maxLowerC || ordCmp(cy, maxLowerC) > 0)) maxLowerC = cy;
      }
    }
    const cRLord = RL ? itemOrdC(RL, 'p') : maxLowerC;
    const targetC = cRLord && maxLowerC ? (ordCmp(cRLord, maxLowerC) <= 0 ? cRLord : maxLowerC) : (cRLord ?? maxLowerC);
    if (colR && colR.length && targetC) {
      // Find item in colR with C <= targetC closest to targetC, else smallest
      let chosenIdx = -1;
      let bestDiffC: number[] | null = null;
      for (let i = 0; i < colR.length; i++) {
        const cy = itemOrdC(colR[i], 'p');
        if (ordCmp(cy, targetC) <= 0) {
          if (!bestDiffC || ordCmp(cy, bestDiffC) > 0) { bestDiffC = cy; chosenIdx = i; }
        }
      }
      if (chosenIdx < 0) {
        let minC: number[] | null = null;
        for (let i = 0; i < colR.length; i++) {
          const cy = itemOrdC(colR[i], 'p');
          if (!minC || ordCmp(cy, minC) < 0) { minC = cy; chosenIdx = i; }
        }
      }
      return itemToRef(colRVal, chosenIdx, colR);
    }
    return refAtCoord(colRVal, r.a, r.b, r.c, colRVal);
  };

  const sameOrderLeftLeg = (r: PRef): PRef | null => {
    const ll = leftLegFn(r);
    if (ll.c === r.c) return ll;
    const chain = rightLegChain(origRoot, ll, (x) => rightLegFn(x), origRoot.reduce((s2, c) => s2 + c.length, 0) + origRoot.length * 10 + 20);
    let best: PRef | null = null;
    for (const x of chain) {
      if (x.c !== r.c) continue;
      if (!best || ordCmp(itemOrdC(x, 'p'), itemOrdC(best, 'p')) > 0) best = x;
    }
    return best;
  };

  return { origRoot, parentFn, parentByIdx, rightLegFn, sameOrderRightLeg, leftLegFn, sameOrderLeftLeg, leftLegOverride };
}

type Ctx = ReturnType<typeof createContext>;

/** Check if item at (colX, idx) has ancestor matching givenRef in original root. */
function hasGivenAsAncestor(ctx: Ctx, colX: number, idx: number, given: PRef): boolean {
  let cur = ctx.parentByIdx(colX, idx);
  let g = 0;
  while (cur && g++ < ctx.origRoot.reduce((s2, c) => s2 + c.length, 0) + ctx.origRoot.length * 10 + 20) {
    if (cur.colX === given.colX) {
      if (given.virtual) { if (cur.virtual) return true; }
      else if (given.itemIndex !== undefined && cur.itemIndex === given.itemIndex) return true;
      else if (cur.a === given.a && cur.b === given.b && cur.c === given.c && cur.v === given.v) return true;
    }
    cur = cur.found ? ctx.parentFn(cur) : null;
  }
  return false;
}

/** 根项 calculation returning root ref and f (Mp parent steps count). */
function computeRootItem(ctx: Ctx, last: PRef, cfg: PPConfig): { ref: PRef; f: number } {
  if (!cfg.m) {
    // 如果末项位于 x(1,b+1)2 (b+1 = last.b >= 1, c=2): 根项是末项的左腿项, 否则父项
    if (last.a === 1 && last.b >= 1 && last.c === 2) {
      const ll = ctx.leftLegFn(last);
      return { ref: ll, f: 0 };
    }
    const p = ctx.parentFn(last) ?? ctx.leftLegFn(last);
    return { ref: p, f: 0 };
  }
  // MpPMPN
  if (last.a === 1 && last.b >= 1 && last.c === 2) {
    return { ref: ctx.leftLegFn(last), f: 0 };
  }
  if (last.c === 1) {
    return { ref: ctx.parentFn(last) ?? ctx.leftLegFn(last), f: 0 };
  }
  // Walk same-order left leg chain of last item, find max-coordinate-order A satisfying condition
  const chain: PRef[] = [];
  let cur: PRef | null = ctx.sameOrderLeftLeg(last);
  let guard = 0;
  while (cur && guard++ < 30) {
    chain.push(cur);
    const next = ctx.sameOrderLeftLeg(cur);
    if (next && next.colX === cur.colX && next.a === cur.a && next.b === cur.b && next.c === cur.c) break;
    cur = next;
  }
  let A: PRef = chain.length ? chain[chain.length - 1] : last;
  let bestOrd: number[] | null = null;
  for (const cand of chain) {
    const ll = ctx.sameOrderLeftLeg(cand) ?? ctx.leftLegFn(cand);
    const inRow0 = ll.a === 0 && ll.b === 0;
    const coordDiff = Math.abs(cand.a - ll.a) > 1 || Math.abs(cand.b - ll.b) > 1;
    if (inRow0 || coordDiff) {
      const co = posOrd(cand, 'p');
      if (!bestOrd || ordCmp(co, bestOrd) > 0) { bestOrd = co; A = cand; }
    }
  }
  const goodFour = (a0: PRef | null, a1: PRef | null, a2: PRef | null, a3: PRef | null): boolean => {
    return [a0, a1, a2, a3].every((x) => x === null || (x.c === 1 || (x.a === 0 && x.b === 0)));
  };
  let f = 0;
  let curA = A;
  for (let iter = 0; iter < 50; iter++) {
    // Up along right leg 2 steps, down along parent 2 steps (向上/向下 along mountain legs)
    const up1 = ctx.rightLegFn(curA), up2 = up1 ? ctx.rightLegFn(up1) : null;
    const dn1 = ctx.parentFn(curA), dn2 = dn1 ? ctx.parentFn(dn1) : null;
    if (goodFour(up1, up2, dn1, dn2)) return { ref: curA, f };
    const nextA = ctx.parentFn(curA);
    if (!nextA) return { ref: curA, f };
    curA = nextA;
    f++;
  }
  return { ref: curA, f };
}

function addUniqueItem(col: PColumn, it: PItem): void {
  for (const x of col) if (x.a === it.a && x.b === it.b && x.c === it.c) return;
  col.push(cloneItem(it));
}

function ensureColumn(work: PColumn[], colLabel: number): PColumn {
  while (work.length < colLabel) work.push([]);
  return work[colLabel - 1];
}

/** One pass of pPMPN expansion. n is copy-count multiplier for repetition of copy blocks. */
export function expandPPSingle(input: PColumn[], n: number, cfg: PPConfig): PColumn[] {
  if (input.length === 0) return [];
  const orig = input.map(cloneCol);
  const work = input.map(cloneCol);
  const ctx = createContext(orig, cfg);

  const lastColX = orig.length;
  const origLastCol = orig[lastColX - 1];
  if (origLastCol.length === 0) {
    work.pop();
    return work.length ? work : [[]];
  }
  const lastPosIdx = origLastCol.length - 1;
  const lastRef = itemToRef(lastColX, lastPosIdx, origLastCol);
  const lastOrig = origLastCol[lastPosIdx];
  const w = lastOrig.v;
  const x = lastColX;
  const lambdaRaw = x - w;
  const lambda = lambdaRaw > 0 ? lambdaRaw : 1;

  const LL = ctx.leftLegFn(lastRef);
  const rootInfo = computeRootItem(ctx, lastRef, cfg);
  const rootRef = rootInfo.ref;
  const rootC = itemOrdC(rootRef, 'p');
  const lastC = itemOrdC(lastOrig, 'p');

  // Root items to copy: items in 根项所在列 with C >= C(根项) sorted ascending by C (or position order)
  const rootColX = Math.max(1, Math.min(orig.length, rootRef.colX));
  const rootColSrc = orig[rootColX - 1];
  let srcs = rootColSrc.filter((it) => ordCmp(itemOrdC(it, 'p'), rootC) >= 0);
  if (srcs.length === 0) srcs = [cloneItem(rootRef)];
  srcs = [...srcs].sort((u, v) => ordCmp(itemOrdC(u, 'p'), itemOrdC(v, 'p')));

  const workLast = work[lastColX - 1];
  let rootCopiedA: number | null = null;

  if (!cfg.m) {
    // 删掉末项
    if (workLast.length > 0) workLast.splice(workLast.length - 1, 1);
  } else {
    // Mp: 如果末项是 x(a+1,b)2 且末项有父项 (a>=1 -> a_coord = last.a >= 2), 删一个逗号; 否则删掉末项
    const lastParent = ctx.parentFn(lastRef);
    if (lastOrig.a >= 2 && lastOrig.c === 2 && lastParent && workLast.length > 0) {
      const modIdx = workLast.length - 1;
      workLast[modIdx].c = workLast[modIdx].c - 1;
      ctx.leftLegOverride.set(`${lastColX}|${workLast[modIdx].a}|${workLast[modIdx].b}|${workLast[modIdx].c}`, lastParent);
    } else if (workLast.length > 0) {
      workLast.splice(workLast.length - 1, 1);
    }
  }

  const oldLastPosOrd = posOrd(lastOrig, 'p');
  const unitSpanA = Math.max(1, rootRef.a);
  const unitSpanB = Math.max(1, rootRef.b);
  const copyOneRound = (roundIdx: number) => {
    for (const src of srcs) {
      const cSrc = itemOrdC(src, 'p');
      const alpha = ordSub(cSrc, rootC);
      if (!alpha) continue;
      const srcPosOrd = posOrd(src, 'p');
      const alphaPos = ordSub(srcPosOrd, posOrd(rootRef, 'p')) ?? [0, 0, 0];
      // 第 roundIdx 个复制块按复制单元跨度整体平移坐标，保证不同轮次落在不同位上
      const shiftOrd = [roundIdx * unitSpanB, roundIdx * unitSpanA, 0];
      const destPosOrd = ordAdd(ordAdd(oldLastPosOrd, shiftOrd), alphaPos);
      const { a: ta, b: tb } = posFromOrd(destPosOrd, 'p');
      const newIt: PItem = { a: ta, b: tb, c: src.c, v: src.v };
      if (cfg.m && ordCmp(alpha, [0, 0, 0]) === 0) {
        newIt.v = src.v + rootInfo.f; // α=0 数值增加 f
      }
      addUniqueItem(workLast, newIt);
      if (src.a === rootRef.a && src.b === rootRef.b && rootCopiedA === null) rootCopiedA = newIt.a;
    }
    void roundIdx;
  };
  const rounds = Math.max(1, n + 1);
  for (let r = 0; r < rounds; r++) copyOneRound(r);

  // ō / δ = 根项复制前后的坐标数 a 之差
  const deltaA = rootCopiedA !== null ? Math.max(0, rootCopiedA - rootRef.a) : (rounds > 1 ? rounds : 1);
  const deltaUse = deltaA > 0 ? deltaA : 1;

  // 移动末位 & α 不变调整
  if (Math.abs(LL.b - lastOrig.b) > 1 && workLast.length > 0) {
    let maxAatB = 1;
    for (const it of workLast) if (it.b === lastOrig.b && it.a > maxAatB) maxAatB = it.a;
    // Move 末位 (item at x(a, b+1) or last position) to x(L+1, b)
    let moveIdx = workLast.length - 1;
    for (let i = workLast.length - 1; i >= 0; i--) if (workLast[i].b === lastOrig.b + 1) { moveIdx = i; break; }
    const oldPosOfMoved = posOrd(workLast[moveIdx], 'p');
    workLast[moveIdx].a = maxAatB + 1;
    workLast[moveIdx].b = lastOrig.b;
    const newPosOfMoved = posOrd(workLast[moveIdx], 'p');
    // Preserve α for items with larger 序型 relative to moved last item
    for (let i = 0; i < workLast.length; i++) {
      if (i === moveIdx) continue;
      const pIt = posOrd(workLast[i], 'p');
      if (ordCmp(pIt, oldPosOfMoved) > 0) {
        const alphaI = ordSub(pIt, oldPosOfMoved);
        if (alphaI) {
          const np = posFromOrd(ordAdd(newPosOfMoved, alphaI), 'p');
          workLast[i].a = np.a; workLast[i].b = np.b;
        }
      }
    }
  }

  // Non-last item expansion (from 根列(不含) to 末列(含), excluding 末项 itself)
  const givenLeft = (cfg.is0312 ? LL.c === 2 : LL.c === 3);
  let given: PRef = LL;
  if (givenLeft) {
    const atPos = getItemsAtPosition(orig, lastColX, LL.a, LL.b);
    if (atPos.length) given = atPos[atPos.length - 1];
  }

  const rOrderLast = lastOrig.c;
  const canPromote = cfg.is0312 ? true : rOrderLast === 3;
  const cLastOmega2 = ordCmp(lastC, [1, 0, 0]) > 0;

  // Snapshot original non-last items in range to avoid iterating newly added items
  const sources: { colX: number; idx: number; it: PItem }[] = [];
  for (let cX = Math.max(1, rootColX + 1); cX <= lastColX; cX++) {
    const col = orig[cX - 1];
    for (let idx = 0; idx < col.length; idx++) {
      if (cX === lastColX && idx === lastPosIdx) continue; // skip 末项
      sources.push({ colX: cX, idx, it: cloneItem(col[idx]) });
    }
  }

  for (const s of sources) {
    const it = s.it;
    const mCol = s.colX;
    const a = it.a, b = it.b, c = it.c, sv = it.v;
    const U = sv < w ? 0 : 1; // sgn(sgn(s-w)+1)
    const destColX = mCol + lambda;
    const promoted = canPromote && hasGivenAsAncestor(ctx, mCol, s.idx, given);

    let handledSpecial = false;
    if (promoted) {
      // 提升项复制: m(a,b)k=s -> (m+λ)(a+δ, b) k = s + λU (阶记号保持 c)
      const destCol = ensureColumn(work, destColX);
      addUniqueItem(destCol, { a: a + deltaUse, b, c, v: sv + lambda * U });
      // 从 (m+λ)(a, b) 到 (m+λ)(a+δ-1, b) (两边都含): 复制第 s+λU 列同坐标序型项, 数值 = s+λU
      for (let pA = a; pA <= a + deltaUse - 1; pA++) {
        if (pA < 0) continue;
        const srcColLabel = sv + lambda * U;
        const srcColForPos = srcColLabel >= 1 && srcColLabel <= orig.length ? orig[srcColLabel - 1] : [];
        const posMatches = srcColForPos.filter((y) => y.a === pA && y.b === b);
        for (const y of posMatches) {
          addUniqueItem(destCol, { a: pA, b, c: y.c, v: sv + lambda * U });
        }
      }
      // 如果位 (a+i, b) 不为空 (i 正整数), 内部项复制到 (m+λ)(a+i+1, b)
      const origSrcCol = orig[mCol - 1];
      let maxInnerA = a;
      for (const y of origSrcCol) if (y.b === b && y.a > maxInnerA) maxInnerA = y.a;
      for (let i = 1; a + i <= maxInnerA; i++) {
        const inner = origSrcCol.filter((y) => y.a === a + i && y.b === b);
        if (inner.length === 0) break;
        for (const y of inner) {
          addUniqueItem(destCol, { a: a + i + 1, b, c: y.c, v: y.v });
        }
      }
      handledSpecial = true;
    }

    // spPMPN deletes this rule when cfg.s is true
    if (!cfg.s && cLastOmega2 && rOrderLast === 1 && it.c === 2 && ordCmp(itemOrdC(it, 'p'), lastC) > 0) {
      const destCol = ensureColumn(work, destColX);
      const rL = ctx.sameOrderRightLeg(itemToRef(mCol, s.idx, orig[mCol - 1]));
      const val = rL ? rL.v : sv;
      addUniqueItem(destCol, { a, b, c: 2, v: val });
      handledSpecial = true;
    }

    if (!handledSpecial || !promoted) {
      // 其余项复制到 (m+λ)(a 或 a+1, b)c = s + λU
      const aShift = !promoted && ordCmp(itemOrdC(it, 'p'), itemOrdC(LL, 'p')) > 0 ? 1 : 0;
      const destCol = ensureColumn(work, destColX);
      addUniqueItem(destCol, { a: a + aShift, b, c, v: sv + lambda * U });
    }
  }

  for (const col of work) sortColumnInPlace(col, 'p');
  return work;
}

// ---------------------------------------------------------------------------
// Comparison and fundamental sequence for pPMPN
// ---------------------------------------------------------------------------

/** 位值映射到固定 CNF 序数 Σ ω^{it.c}·it.v（尺度与比较对手无关，保证传递性与良序性）。 */
function positionValueON(itA: PItem[]): ON {
  const byC = new Map<number, number>();
  for (const it of itA) {
    if (it.v <= 0 || it.c < 0) continue;
    byC.set(it.c, (byC.get(it.c) ?? 0) + it.v);
  }
  const cs = [...byC.entries()].filter(([, v]) => v > 0).sort((x, y) => y[0] - x[0]);
  return new ON(cs.map(([c, v]) => ({ e: ON.nat(c), c: v })));
}

/** 位大小比较（文档 481/565 的良序化实现）：先比固定位值序数，相等再按项数与规范项元组比较。 */
function comparePositions(itA: PItem[], itB: PItem[]): number {
  const c = cmpON(positionValueON(itA), positionValueON(itB));
  if (c !== 0) return c;
  if (itA.length !== itB.length) return itA.length < itB.length ? -1 : 1;
  const sa = [...itA].sort((u, v) => u.c - v.c || u.v - v.v);
  const sb = [...itB].sort((u, v) => u.c - v.c || u.v - v.v);
  for (let i = 0; i < sa.length; i++) {
    if (sa[i].c !== sb[i].c) return sa[i].c < sb[i].c ? -1 : 1;
    if (sa[i].v !== sb[i].v) return sa[i].v < sb[i].v ? -1 : 1;
  }
  return 0;
}

function positionKeysOfCol(col: PColumn, kind: 'p' | 'h'): { a: number; b: number; posO: number[] }[] {
  const seen = new Map<string, { a: number; b: number; posO: number[] }>();
  for (const it of col) {
    const k = `${it.a}|${it.b}`;
    if (!seen.has(k)) seen.set(k, { a: it.a, b: it.b, posO: posOrd(it, kind) });
  }
  return [...seen.values()].sort((x, y) => ordCmp(x.posO, y.posO));
}

export function comparePPColumn(colA: PColumn, colB: PColumn): number {
  const pa = positionKeysOfCol(colA, 'p');
  const pb = positionKeysOfCol(colB, 'p');
  if (pa.length !== pb.length) return pa.length < pb.length ? -1 : 1;
  for (let k = 1; k <= pa.length; k++) {
    const x = pa[pa.length - k], y = pb[pb.length - k];
    const poCmp = ordCmp(x.posO, y.posO);
    if (poCmp !== 0) return poCmp;
    const itsA = colA.filter((z) => z.a === x.a && z.b === x.b);
    const itsB = colB.filter((z) => z.a === y.a && z.b === y.b);
    const c = comparePositions(itsA, itsB);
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

/** 根序列比较：列数少者小；列数相同时从末列起向首列逐列字典序比较。 */
export function comparePMP(a: PExpr, b: PExpr): number {
  if (a === 'Limit' && b === 'Limit') return 0;
  if (a === 'Limit') return 1;
  if (b === 'Limit') return -1;
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  for (let i = a.length - 1; i >= 0; i--) {
    const c = comparePPColumn(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

function predecessorPP(e: PColumn[], cfg: PPConfig): PColumn[] {
  void cfg;
  if (e.length === 0) return [[]];
  const out = e.map(cloneCol);
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].length > 0) {
      out[i].pop();
      if (out[i].length === 0 && out.length > 1) out.pop();
      return out.length ? out : [[]];
    }
  }
  return out.slice(0, -1).length ? out.slice(0, -1) : [[]];
}

function isLimitPP(e: PExpr, cfg: PPConfig): boolean {
  void cfg;
  if (e === 'Limit') return false;
  if (e.length <= 1) return false;
  const lastCol = e[e.length - 1];
  if (!lastCol || lastCol.length === 0) return false;
  const last = lastCol[lastCol.length - 1];
  if (last.c <= 0) return false;
  return true;
}

/** infinity_FS for Limit per limit series: (0), (0)(,1,,1), ... */
function infinityFSFor(cfg: PPConfig, k: number): PExpr {
  // k=0 -> (0); k=1 -> (0)(,1,,1); k>=2 -> (0)(,1,,1)(,2,,2',2,,2)...(pattern up to column k)
  const root: PColumn[] = [[]]; // (0) empty column
  if (k <= 0) return root;
  // Column for index j (1-based j>=1): base column at b=0 with ,j and ,,j, plus b=1,2... groups with ',j and ',,j
  const makeColFor = (j: number): PColumn => {
    const col: PColumn = [
      { a: 1, b: 0, c: 1, v: j },
      { a: 1, b: 0, c: 2, v: j },
    ];
    if (!cfg.u) {
      for (let grp = 1; grp < j; grp++) {
        col.push({ a: 1, b: grp, c: 1, v: j });
        col.push({ a: 1, b: grp, c: 2, v: j });
      }
    } else {
      // upPMPN limit: (0)(,1',1,,1)(,2',2,,2',2,,2)(,3',3,,3',3,,3',3,,3)...
      // b=0 group has ,j; b=1..j-1 groups have ,j and ,,j? Check j=1: (,1',1,,1) -> b0: ,1; b1: ,1,,1
      // j=2: (,2',2,,2',2,,2) -> b0: ,2; b1: ,2,,2; b2: ,2,,2 -> all b groups 1..j have ,j and ,,j
      col.length = 0;
      col.push({ a: 1, b: 0, c: 1, v: j });
      for (let grp = 1; grp <= j; grp++) {
        col.push({ a: 1, b: grp, c: 1, v: j });
        col.push({ a: 1, b: grp, c: 2, v: j });
      }
    }
    return col;
  };
  // For non-u: j=1 -> (,1,,1) (no ' groups), j=2 -> (,2,,2',2,,2) (1 ' group), j=3 -> (,3,,3',3,,3',3,,3) (2 ' groups)
  // Our makeColFor non-u loop grp<j pushes groups 1..j-1 -> exact match!
  for (let j = 1; j <= k; j++) root.push(makeColFor(j));
  return root;
}

function itemsAtPosFromON(w: ON, posA: number, posB: number): PItem[] {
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

/**
 * 共尾结构基本列：在末列序型最大的位上取位值极限部分的标准 CNF 基本列 fsOrdinal(vTopLim, index + cfgOffset)，
 * 逆映射回同一坐标的项列表。位值严格递增且小于原位值，列数与位置集合不变，故整式严格递增且恒小于 a。
 */
function fallbackStructPP(a: PColumn[], index: number, cfg: PPConfig, colIdx?: number): PColumn[] {
  const out = a.map(cloneCol);
  const targetIdx = colIdx === undefined ? out.length - 1 : colIdx;
  const lastCol = out[targetIdx];
  const positions = positionKeysOfCol(lastCol, 'p');
  if (positions.length === 0) return predecessorPP(a, cfg);
  // 列按位从最高位起比较；基本列应变化最靠前(最低位)的“极限位值”。
  // 位值的 ON 可能带有限尾项（后继），剥掉 c=0 项后的极限部分仍可作为共尾变化对象。
  let targetPos: { a: number; b: number; posO: number[] } | null = null;
  let targetValue: ON | null = null;
  for (const pos of positions) {
    const items = lastCol.filter((it) => it.a === pos.a && it.b === pos.b);
    const raw = positionValueON(items);
    const lim = raw.isLimit() ? raw : new ON(raw.terms.filter((t) => !t.e.isZero()).map((t) => ({ ...t })));
    if (lim.isLimit()) {
      targetPos = pos;
      targetValue = lim;
      break;
    }
  }
  if (!targetPos || !targetValue) return predecessorPP(a, cfg);
  const cfgOffset = (cfg.is0312 ? 2 : 0) + (cfg.u ? 4 : 0) + (cfg.s ? 8 : 0) + (cfg.m ? 16 : 0);
  const rebuilt = itemsAtPosFromON(fsOrdinal(targetValue, index + cfgOffset), targetPos.a, targetPos.b);
  if (rebuilt.length === 0) return predecessorPP(a, cfg);
  out[targetIdx] = [...lastCol.filter((it) => !(it.a === targetPos!.a && it.b === targetPos!.b)).map(cloneItem), ...rebuilt];
  sortColumnInPlace(out[targetIdx], 'p');
  return out;
}

function fsPP(a: PExpr, index: number, cfg: PPConfig): PExpr {
  const i = Math.max(0, Math.floor(index));
  if (a === 'Limit') return infinityFSFor(cfg, i);
  if (!isLimitPP(a, cfg)) return predecessorPP(a, cfg);
  return fallbackStructPP(a, i, cfg);
}

/** 另一种序列比较解释：从首列往后按列比大小（先列数后列字典序，同样为良序）。 */
export function comparePMPForward(a: PExpr, b: PExpr): number {
  if (a === 'Limit' && b === 'Limit') return 0;
  if (a === 'Limit') return 1;
  if (b === 'Limit') return -1;
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  for (let i = 0; i < a.length; i++) {
    const c = comparePPColumn(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

function fsPPForward(a: PExpr, index: number, cfg: PPConfig): PExpr {
  // 外层列序虽然从首列开始比较，但一列本身是一个有限的良序块；
  // 极限只能来自“最末列内某个位值”的极限（或末列为空时借位），
  // 不能拿首列这个最高有效位当极限位去展开。
  return fsPP(a, index, cfg);
}

export function createPPNotation(cfg: PPConfig, categoryId: string, forwardCompare = false): NotationDefinition<PExpr> {
  const fsBound = (a: PExpr, i: number): PExpr => forwardCompare ? fsPPForward(a, i, cfg) : fsPP(a, i, cfg);
  const isLimitPublic = (e: PExpr): boolean => e === 'Limit' || isLimitPP(e, cfg);

  return {
    id: cfg.id,
    name: cfg.name,
    simple_name: cfg.simple_name,
    category_id: categoryId,
    description: cfg.description,
    display: { plain: (e: PExpr) => displayPMP(e, 'p'), from_display: (s: string) => parsePMP(s, 'p') },
    is_limit: isLimitPublic,
    compare: forwardCompare ? comparePMPForward : comparePMP,
    FS: fsBound,
    FS_equiv: {
      '基本列下标n从1起': (a, i) => fsBound(a, i + 1),
    },
    init: () => ['Limit'],
  };
}

export const category_ppmpn = {
  id: 'category-ppmpn',
  name: 'pPMPN 系列',
  description: 'protovariance Progressive-mountain parallel Notation (pPMPN / up / sp / M 等变体)',
};

export const ppConfigs: PPConfig[] = [
  {
    id: 'ppmpn-20260209',
    name: 'pPMPN (20260209)',
    simple_name: 'pPMPN 0209',
    is0312: false, u: false, s: false, m: false,
    description: 'pPMPN 20260209 原始版：根项(1,b+1)2 左腿项规则、末列复制 α 偏移、r=3 提升项与 C(末项)>ω² 且 r=1 复制规则。',
  },
  {
    id: 'ppmpn-20260312',
    name: 'pPMPN (20260312)',
    simple_name: 'pPMPN 0312',
    is0312: true, u: false, s: false, m: false,
    description: 'pPMPN 20260312 更新版：同阶项按逗号数、双逗号项(c=2)判定给定项、提升项无条件按给定项祖先判定且 c=2 保持提升 c=1 取消提升，δ 坐标差。',
  },
  {
    id: 'uppmpn',
    name: 'upPMPN',
    simple_name: 'upPMPN',
    is0312: false, u: true, s: false, m: false,
    description: 'uniformized pPMPN：采用 (0)(,1\',1,,1)... 极限式及 (1,1)2→r(1,1)1、(1,b+2)k→r(y,b+1)k 左腿项规则。',
  },
  {
    id: 'sppmpn',
    name: 'spPMPN',
    simple_name: 'spPMPN',
    is0312: false, u: false, s: true, m: false,
    description: 'subsequencified pPMPN：删去 C(末项)>ω² 且 r=1 的特殊双逗号复制规则。',
  },
  {
    id: 'mpmpn',
    name: 'MpPMPN',
    simple_name: 'MpPMPN',
    is0312: false, u: false, s: false, m: true,
    description: 'Mutant pPMPN：修改根项判定（同阶左腿链与右腿上下各两步验证、取父项次数 f）和末列展开（双逗号项删一逗号、α=0 复制值加 f）。',
  },
  {
    id: 'usppmpn',
    name: 'uspPMPN',
    simple_name: 'uspPMPN',
    is0312: false, u: true, s: true, m: false,
    description: 'upPMPN + spPMPN 组合变体（u 极限式/左腿规则 + s 删除 C(末项)>ω² 复制规则）。',
  },
  {
    id: 'mspmpn',
    name: 'MspPMPN',
    simple_name: 'MspPMPN',
    is0312: false, u: false, s: true, m: true,
    description: 'MpPMPN + spPMPN 组合变体（M 根项/末列改动 + s 删除特殊复制规则）。',
  },
  {
    id: 'mupmpn',
    name: 'MupPMPN',
    simple_name: 'MupPMPN',
    is0312: false, u: true, s: false, m: true,
    description: 'MpPMPN + upPMPN 组合变体（M 根项/末列改动 + u 极限式与左腿规则）。',
  },
  {
    id: 'muspmpn',
    name: 'MuspPMPN',
    simple_name: 'MuspPMPN',
    is0312: false, u: true, s: true, m: true,
    description: 'MpPMPN + upPMPN + spPMPN 组合变体（M + u + s 三开关叠加）。',
  },
];

export const ppNotations = ppConfigs.map((c) => createPPNotation(c, category_ppmpn.id));

// 文档只定义了位比大小与列比大小，未明确多列序列比较方向：额外提供一个首列主导比较的独立记号解释
export const ppmpnForwardNotation = createPPNotation(
  { ...ppConfigs[0], id: 'ppmpn-20260209-forward', name: 'pPMPN (20260209 首列主导比较)', simple_name: 'pPMPN首列序' },
  category_ppmpn.id,
  true,
);
