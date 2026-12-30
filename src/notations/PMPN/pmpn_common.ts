// Shared model, parser, display, ordinal arithmetic and parent/leg relations for PMPN family.
export interface PItem {
  a: number; // coordinate a (hPMPN allows fractional epsilon approximations in refs only)
  b: number; // coordinate b
  c: number; // order symbol c / k (number of commas in prefix; 1 = single comma, 2 = double comma)
  v: number; // value of item (column label of its parent)
}

export type PColumn = PItem[];
export type PExpr = PColumn[] | 'Limit';

/** Reference to an item or coordinate position (may be virtual row-0 or unresolved coordinate). */
export interface PRef {
  colX: number; // 1-based column label 列标
  a: number;
  b: number;
  c: number;
  v: number; // item value if known, else approximate coordinate column label
  found: boolean;
  virtual?: boolean; // from hidden row 0 or synthesized coordinate
  itemIndex?: number; // index inside column at colX-1 when found
}

export type VariantKind = 'p' | 'h';

export function cloneItem(it: PItem): PItem {
  return { a: it.a, b: it.b, c: it.c, v: it.v };
}
export function cloneCol(col: PColumn): PColumn {
  return col.map(cloneItem);
}
export function cloneRoot(e: PExpr): PExpr {
  return e === 'Limit' ? 'Limit' : e.map(cloneCol);
}

export function cmpNum(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/** Cantor normal form triple [w2, w1, finite] comparisons and addition/subtraction. */
export function ordCmp(x: number[], y: number[]): number {
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return 0;
}
export function ordAdd(p: number[], q: number[]): number[] {
  if (q[0] > 0) return [p[0] + q[0], q[1], q[2]];
  if (q[1] > 0) return [p[0], p[1] + q[1], q[2]];
  return [p[0], p[1], p[2] + q[2]];
}
/** Find alpha with p + alpha = target; null if impossible. */
export function ordSub(target: number[], p: number[]): number[] | null {
  if (ordCmp(target, p) < 0) return null;
  if (ordCmp(target, p) === 0) return [0, 0, 0];
  if (target[0] > p[0]) return [target[0] - p[0], target[1], target[2]];
  if (target[1] > p[1]) return [0, target[1] - p[1], target[2]];
  return [0, 0, target[2] - p[2]];
}

/** 项的序型 C: pPMPN -> ω²b + ωa + c => [b, a, c]; hPMPN -> ω²a + ωb + c => [a, b, c]. */
export function itemOrdC(it: { a: number; b: number; c: number }, kind: VariantKind): number[] {
  return kind === 'h' ? [it.a, it.b, it.c] : [it.b, it.a, it.c];
}
/** 位的序型: ω²b + ωa (pPMPN) or ω²a + ωb (hPMPN). */
export function posOrd(it: { a: number; b: number }, kind: VariantKind): number[] {
  return kind === 'h' ? [it.a, it.b, 0] : [it.b, it.a, 0];
}
export function posFromOrd(t: number[], kind: VariantKind): { a: number; b: number } {
  return kind === 'h' ? { a: t[0], b: t[1] } : { b: t[0], a: t[1] };
}

export function refC(r: { a: number; b: number; c: number }, kind: VariantKind): number[] {
  return itemOrdC(r, kind);
}

export function itemToRef(colX: number, idx: number, col: PColumn): PRef {
  const it = col[idx];
  return { colX, a: it.a, b: it.b, c: it.c, v: it.v, found: true, itemIndex: idx };
}

/** Get item reference at a column label and position/order; handles hidden row 0. */
export function getItemAt(root: PColumn[], colX: number, a: number, b: number, c: number): PRef | null {
  if (a === 0 && b === 0) {
    return { colX, a: 0, b: 0, c, v: Math.max(0, colX - 1), found: true, virtual: true };
  }
  if (colX < 1 || colX > root.length) return null;
  const col = root[colX - 1];
  let foundIdx = -1;
  for (let i = col.length - 1; i >= 0; i--) {
    if (col[i].a === a && col[i].b === b && col[i].c === c) { foundIdx = i; break; }
  }
  if (foundIdx >= 0) return itemToRef(colX, foundIdx, col);
  return null;
}

export function getItemsAtPosition(root: PColumn[], colX: number, a: number, b: number): PRef[] {
  if (a === 0 && b === 0) {
    return [{ colX, a: 0, b: 0, c: 1, v: Math.max(0, colX - 1), found: true, virtual: true }];
  }
  if (colX < 1 || colX > root.length) return [];
  const col = root[colX - 1];
  const out: PRef[] = [];
  for (let i = 0; i < col.length; i++) if (col[i].a === a && col[i].b === b) out.push(itemToRef(colX, i, col));
  return out;
}

export function itemAtRef(root: PColumn[], r: PRef | null): PItem | null {
  if (!r || !r.found || r.itemIndex === undefined) return null;
  const col = root[r.colX - 1];
  if (!col || r.itemIndex < 0 || r.itemIndex >= col.length) return null;
  const it = col[r.itemIndex];
  if (it.a !== r.a || it.b !== r.b || it.c !== r.c) return null;
  return it;
}

/** 父项坐标 n(#): column label = item's value v, same (a,b) and order c. */
export function parentOfItem(root: PColumn[], it: { a: number; b: number; c: number; v: number }, kind: VariantKind, colXHint?: number): PRef | null {
  if (it.a === 0 && kind === 'p') {
    return getItemAt(root, it.v + 1, 0, 0, it.c);
  }
  const targetColX = it.v;
  if (kind === 'p') {
    const p = getItemAt(root, targetColX, it.a, it.b, it.c);
    if (p) return p;
    return null;
  }
  // hPMPN 父项 (computed separately in hpmpn engine)
  void colXHint;
  return null;
}

export function ancestorsOfRef(root: PColumn[], r: PRef, parentFn: (rr: PRef) => PRef | null, maxSteps = 100000): PRef[] {
  const out: PRef[] = [];
  let cur = parentFn(r);
  let g = 0;
  while (cur && g++ < maxSteps) {
    out.push(cur);
    cur = parentFn(cur);
  }
  return out;
}

/** pPMPN 右腿项 in given column colX: max 序型 Y with C(Y)<C(it) and ancestor at column label = it.v. */
export function rightLegInColumn(
  root: PColumn[],
  colX: number,
  it: { a: number; b: number; c: number; v: number },
  kind: VariantKind,
  parentFn: (colX: number, idx: number) => PRef | null,
  orderFilter?: number,
): PRef | null {
  if (colX < 1 || colX > root.length) return null;
  const col = root[colX - 1];
  const cIt = itemOrdC(it, kind);
  let best: PRef | null = null;
  let bestC: number[] | null = null;
  for (let i = 0; i < col.length; i++) {
    const y = col[i];
    if (orderFilter !== undefined && y.c !== orderFilter) continue;
    const cy = itemOrdC(y, kind);
    if (ordCmp(cy, cIt) >= 0) continue;
    // Check ancestor (or self if y.colX === it.v) in column labeled it.v
    let hasAncCol = colX === it.v;
    let curP = parentFn(colX, i);
    let g = 0;
    while (!hasAncCol && curP && g++ < root.reduce((s, c) => s + c.length, 0) + root.length * 10 + 20) {
      if (curP.colX === it.v) hasAncCol = true;
      curP = curP.found && curP.itemIndex !== undefined ? parentFn(curP.colX, curP.itemIndex) : null;
    }
    if (!hasAncCol) continue;
    if (!bestC || ordCmp(cy, bestC) > 0) { best = itemToRef(colX, i, col); bestC = cy; }
  }
  return best;
}

export function rightLegChain(
  root: PColumn[],
  start: PRef,
  rightLegFn: (r: PRef) => PRef | null,
  maxSteps = 100000,
): PRef[] {
  const out: PRef[] = [];
  let cur = rightLegFn(start);
  let g = 0;
  while (cur && g++ < maxSteps) {
    out.push(cur);
    cur = rightLegFn(cur);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Parser and display for pPMPN family and hPMPN
// ---------------------------------------------------------------------------

function extractParenBlocks(s: string): string[] | null {
  const t = s.trim();
  if (t === 'Limit') return null;
  const blocks: string[] = [];
  let depth = 0, start = -1;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '(') { if (depth === 0) start = i + 1; depth++; }
    else if (ch === ')') {
      depth--;
      if (depth === 0) blocks.push(t.slice(start, i));
      else if (depth < 0) throw new Error('Unbalanced parentheses in PMPN expression');
    }
  }
  if (depth !== 0) throw new Error('Unbalanced parentheses');
  if (blocks.length === 0 && t !== '0') {
    // Allow bare text without outer parens as a single column
    return [t];
  }
  return blocks;
}

/** Parse pPMPN column: b = number of ' or * group separators before item; a = 1 + '/' count in current b group. */
export function parsePPMColumn(cs: string): PColumn {
  const s = cs.trim();
  if (s === '' || s === '0') return [];
  const col: PColumn = [];
  let b = 0, a = 1;
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "'" || ch === '*') { b++; a = 1; i++; continue; }
    if (ch === '/') { a++; i++; continue; }
    if (ch === ',') {
      let j = i;
      while (j < s.length && s[j] === ',') j++;
      const c = j - i;
      let k = j;
      while (k < s.length && /[0-9]/.test(s[k])) k++;
      const vStr = s.slice(j, k);
      if (vStr.length === 0) { i = j; continue; }
      col.push({ a, b, c, v: parseInt(vStr, 10) });
      i = k;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let k = i;
      while (k < s.length && /[0-9]/.test(s[k])) k++;
      col.push({ a, b, c: 0, v: parseInt(s.slice(i, k), 10) });
      i = k;
      continue;
    }
    i++;
  }
  return col;
}

export function parsePMP(exprStr: string, kind: VariantKind): PExpr {
  if (kind === 'h') return parseHPM(exprStr);
  const blocks = extractParenBlocks(exprStr);
  if (!blocks) return 'Limit';
  return blocks.map(parsePPMColumn);
}

/** Display pPMPN column: group by (b, a) sorted by b then a, separators ' for b steps and / for a steps inside a b-group. */
export function displayPPMColumn(col: PColumn): string {
  if (col.length === 0) return '0';
  const sorted = [...col].sort((x, y) => (x.b !== y.b ? x.b - y.b : x.a !== y.a ? x.a - y.a : x.c - y.c));
  // Group positions preserving order
  const groups: { a: number; b: number; items: PItem[] }[] = [];
  for (const it of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.a === it.a && last.b === it.b) last.items.push(it);
    else groups.push({ a: it.a, b: it.b, items: [it] });
  }
  let out = '';
  let prevB = 0, prevA = 1, first = true;
  for (const g of groups) {
    if (g.b > prevB) {
      out += "'".repeat(g.b - prevB);
      prevA = 1;
      // If a > 1 in new group, emit '/' for extra a steps
      if (g.a > 1) { out += '/'.repeat(g.a - 1); prevA = g.a; }
      prevB = g.b;
    } else if (g.a > prevA || !first) {
      const da = g.a - prevA;
      if (da > 0) out += '/'.repeat(da);
    }
    prevA = g.a;
    prevB = g.b;
    first = false;
    for (const it of g.items) {
      out += ','.repeat(it.c) + String(it.v);
    }
  }
  return out;
}

export function displayPMP(e: PExpr, kind: VariantKind): string {
  if (kind === 'h') return displayHPM(e);
  if (e === 'Limit') return 'Limit';
  if (e.length === 0) return '(0)';
  return e.map((col) => '(' + displayPPMColumn(col) + ')').join('');
}

/** Parse hPMPN column: a = count('/') left + 1; b = count("'") after last '/' left + 1; c = comma prefix count. */
export function parseHPMColumn(cs: string): PColumn {
  const s = cs.trim();
  if (s === '' || s === '0') return [];
  const col: PColumn = [];
  let a = 1, lastSlash = -1;
  let i = 0;
  while (i < s.length) {
    if (s[i] === '/') { lastSlash = i; a = 1; // recount slashes from left below for robustness
      a = s.slice(0, i + 1).split('').filter((c) => c === '/').length + 1;
      i++; continue; }
    if (s[i] === ',') {
      let j = i;
      while (j < s.length && s[j] === ',') j++;
      const c = j - i;
      let k = j;
      while (k < s.length && /[0-9]/.test(s[k])) k++;
      if (k === j) { i = j; continue; }
      const segment = s.slice(lastSlash + 1, i);
      const b = segment.split('').filter((ch) => ch === "'").length + 1;
      col.push({ a, b, c, v: parseInt(s.slice(j, k), 10) });
      i = k;
      continue;
    }
    if (/[0-9]/.test(s[i])) {
      let k = i;
      while (k < s.length && /[0-9]/.test(s[k])) k++;
      const segment = s.slice(lastSlash + 1, i);
      const b = segment.split('').filter((ch) => ch === "'").length + 1;
      col.push({ a, b, c: 0, v: parseInt(s.slice(i, k), 10) });
      i = k;
      continue;
    }
    i++;
  }
  return col;
}

export function parseHPM(s: string): PExpr {
  const blocks = extractParenBlocks(s);
  if (!blocks) return 'Limit';
  return blocks.map(parseHPMColumn);
}

export function displayHPMColumn(col: PColumn): string {
  if (col.length === 0) return '0';
  const sorted = [...col].sort((x, y) => (x.a !== y.a ? x.a - y.a : x.b !== y.b ? x.b - y.b : x.c - y.c));
  let out = '';
  let curA = 1, curB = 1, first = true;
  for (const it of sorted) {
    if (first) {
      if (it.a > 1) out += '/'.repeat(it.a - 1);
      if (it.b > 1) out += "'".repeat(it.b - 1);
      first = false;
    } else if (it.a > curA) {
      out += '/'.repeat(it.a - curA);
      if (it.b > 1) out += "'".repeat(it.b - 1);
    } else if (it.b > curB) {
      out += "'".repeat(it.b - curB);
    }
    curA = it.a;
    curB = it.b;
    out += ','.repeat(it.c) + String(it.v);
  }
  return out;
}

export function displayHPM(e: PExpr): string {
  if (e === 'Limit') return 'Limit';
  if (e.length === 0) return '(0)';
  return e.map((col) => '(' + displayHPMColumn(col) + ')').join('');
}

/** Replace or insert an item into a column (append into position's order list). */
export function addItemToCol(col: PColumn, it: PItem): void {
  col.push(cloneItem(it));
}

export function sortColumnInPlace(col: PColumn, kind: VariantKind): void {
  col.sort((x, y) => {
    const cx = posOrd(x, kind), cy = posOrd(y, kind);
    const c = ordCmp(cx, cy);
    if (c !== 0) return c;
    if (x.c !== y.c) return x.c - y.c;
    return x.v - y.v;
  });
}

// ---------------------------------------------------------------------------
// Unified ordinal valuation, comparison and canonical native builder (PMPN family)
// ---------------------------------------------------------------------------

import { ON, cmpON } from '../FOS/fos_ord';
import { stepAddON, cnfFromExponentCounts, succON } from '../FOS/ord_canon';

/**
 * 统一列值 V_col：列内各项按 (阶 c, 值 v) 贡献 ω^c·v，汇总为标准 CNF（对列内项顺序不敏感）。
 * 与文档“位值 = Σ ω^阶·值”一致，空列值为 0。
 */
export function pmpnColValON(col: PColumn): ON {
  const pairs: { d: ON; count: number }[] = [];
  for (const it of col) {
    const c = Math.floor(it.c), v = Math.floor(it.v);
    if (Number.isFinite(c) && Number.isFinite(v) && c >= 0 && v > 0) {
      pairs.push({ d: ON.nat(c), count: v });
    }
  }
  return cnfFromExponentCounts(pairs);
}

/**
 * 根序列估值 V：列间按非交换序数加法 stepAddON 折叠。
 * - 'last'（末列优先，对应 comparePMP / compareHPM 从末列往首列比较）：先折末列、后折首列；
 * - 'first'（首列优先，对应首列主导比较解释）：先折首列、后折末列。
 */
export function pmpnRootValON(e: PColumn[], order: 'last' | 'first'): ON {
  let acc = ON.zero();
  if (order === 'first') {
    for (const col of e) acc = stepAddON(acc, pmpnColValON(col));
  } else {
    for (let j = e.length - 1; j >= 0; j--) acc = stepAddON(acc, pmpnColValON(e[j]));
  }
  return acc;
}

function pmpnColWithVal(v: ON, kind: VariantKind): PColumn {
  const col: PColumn = [];
  v.terms.forEach((t, idx) => {
    const c = t.e.isZero() ? 0 : (t.e.isFinite() ? t.e.terms[0].c : 0);
    const a = idx + 1;
    const b = kind === 'h' ? 1 : 0;
    col.push({ a, b, c, v: t.c });
  });
  return col;
}

/**
 * 规范原生构造器 canon：在估值像域上满足 pmpnRootValON(pmpnCanonON(w), order) = w，
 * 且各项坐标互不粘连，display -> from_display 往返后序数值保持不变。
 */
export function pmpnCanonON(w: ON, kind: VariantKind, order: 'last' | 'first'): PColumn[] {
  if (w.isZero()) return [[]];
  let cols: PColumn[];
  if (w.isFinite()) {
    const one = pmpnColWithVal(ON.nat(1), kind);
    cols = Array.from({ length: w.terms[0].c }, () => one.map(cloneItem));
  } else {
    cols = [];
    for (const t of w.terms) {
      const col = pmpnColWithVal(succON(t.e), kind);
      for (let k = 0; k < t.c; k++) cols.push(col.map(cloneItem));
    }
  }
  if (order === 'last') cols.reverse();
  return cols;
}

export function pmpnCompareVal(a: PExpr, b: PExpr, order: 'last' | 'first'): number {
  if (a === 'Limit' || b === 'Limit') return a === b ? 0 : a === 'Limit' ? 1 : -1;
  return cmpON(pmpnRootValON(a, order), pmpnRootValON(b, order));
}
