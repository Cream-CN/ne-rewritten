// Shared utilities for nested-array FOS trees.
// A Tree is either a natural number atom or an array (parenthesised) of child items.

export type Tree = number | Tree[];
export type RootExpr = Tree[] | 'Limit';
export const LIMIT_SENTINEL: 'Limit' = 'Limit';

export function cloneTree<T extends Tree>(t: T): T {
  return (Array.isArray(t) ? t.map(cloneTree) : t) as T;
}

export function isLimitSentinel(e: RootExpr): e is 'Limit' {
  return e === 'Limit';
}

/** Convert natural number equivalence n <-> (1,...,1) for value checks. */
export function pureOnesCount(t: Tree): number | undefined {
  if (typeof t === 'number') return t >= 0 ? t : undefined;
  if (t.length === 0) return 0;
  let sum = 0;
  for (const x of t) {
    if (typeof x === 'number' && x === 1) sum += 1;
    else return undefined;
  }
  return sum;
}

/** Last-inner chain to 1, treating integer n>1 as (1,...,1). */
export function lastInnerChainCount(t: Tree, cap = 100): number {
  let cur: Tree = t;
  let count = 0;
  while (count < cap) {
    if (typeof cur === 'number') {
      if (cur <= 1) return count;
      // n -> (1,...,1) -> last inner item 1 takes one step
      return count + 1;
    }
    if (cur.length === 0) return count;
    count++;
    cur = cur[cur.length - 1];
  }
  return count;
}

export function childrenOf(t: Tree, leafBase: 0 | 1 = 1): Tree[] {
  if (Array.isArray(t)) return t;
  if (leafBase === 0) {
    if (t < 0) return [];
    return Array.from({ length: t + 1 }, (_, i) => i);
  }
  if (t <= 0) return [];
  return Array.from({ length: t }, () => 1);
}

export function lastInner(t: Tree): Tree {
  const ch = childrenOf(t);
  return ch.length ? ch[ch.length - 1] : t;
}

/**
 * Total structural comparison compatible with the natural-number equivalence
 * n == (1,...,1) (for FOS729-family base 1). Leaves are compared numerically;
 * arrays compare lexicographically from left to right.
 */
function compareNatArrayToArr(m: number, b: Tree[], leafBase: 0 | 1): number {
  const virt: Tree[] = leafBase === 0
    ? Array.from({ length: Math.max(0, m) + 1 }, (_, i) => i)
    : Array.from({ length: Math.max(0, m) }, () => 1);
  return compareArray(virt, b, leafBase);
}

export function compareTree(a: Tree, b: Tree, leafBase: 0 | 1 = 1): number {
  if (typeof a === 'number' && typeof b === 'number') return a === b ? 0 : a < b ? -1 : 1;
  if (typeof a === 'number') return compareNatArrayToArr(a, b as Tree[], leafBase);
  if (typeof b === 'number') return -compareTree(b, a, leafBase);
  return compareArray(a, b, leafBase);
}

export function compareArray(a: Tree[], b: Tree[], leafBase: 0 | 1 = 1): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const c = compareTree(a[i], b[i], leafBase);
    if (c !== 0) return c;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

/** Compare two inner item arrays from right to left (reverse dictionary order). */
export function compareArrayReverse(a: Tree[], b: Tree[]): number {
  const n = Math.min(a.length, b.length);
  for (let k = 0; k < n; k++) {
    const c = compareTree(a[a.length - 1 - k], b[b.length - 1 - k]);
    if (c !== 0) return c;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

export function compareRoot(a: RootExpr, b: RootExpr, leafBase: 0 | 1 = 1): number {
  if (a === 'Limit' && b === 'Limit') return 0;
  if (a === 'Limit') return 1;
  if (b === 'Limit') return -1;
  return compareArray(a, b, leafBase);
}

export function displayTree(t: Tree): string {
  if (typeof t === 'number') return String(t);
  return '(' + t.map(displayTree).join(',') + ')';
}

export function displayRoot(e: RootExpr, emptyText = '0'): string {
  if (e === 'Limit') return 'Limit';
  if (e.length === 0) return emptyText;
  return '(' + e.map(displayTree).join(',') + ')';
}

export interface ParseOptions {
  /** Base used for k' prime shorthand expansion (FOSnn uses 0). */
  primeBase?: number;
  enablePrime?: boolean;
  enableOmegaO?: boolean;
  /** Value used when empty root is normalized. */
  emptyAsBracketZero?: boolean;
}

function matchingParen(s: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function parseRootItems(text: string, opts: ParseOptions = {}): Tree[] {
  let s = text.trim();
  if (s === '0' || s === '()') return opts.emptyAsBracketZero ? [0] : [];
  if (opts.enableOmegaO !== false) {
    const m = /^[ѺoOΩ]\(\s*(\d+)\s*\)$/.exec(s);
    if (m) {
      const k = Number(m[1]);
      if (k === 0) return [];
      return Array.from({ length: k }, (_, i) => i);
    }
  }
  if (s.startsWith('(')) {
    const close = matchingParen(s, 0);
    if (close === s.length - 1) {
      s = s.slice(1, -1);
      return parseInnerList(s, opts, false);
    }
  }
  return parseInnerList(s, opts, true);
}

export function parseFosRoot(text: string, opts: ParseOptions = {}): RootExpr {
  const t = text.trim();
  if (t === 'Limit' || t === 'limit' || t === 'ω') return LIMIT_SENTINEL;
  const items = parseRootItems(t, opts);
  if (opts.emptyAsBracketZero && items.length === 1 && items[0] === 0) return [];
  return items;
}

function parseInnerList(src: string, opts: ParseOptions, topLevel: boolean): Tree[] {
  const out: Tree[] = [];
  let i = 0;
  let expectItem = true;
  while (i < src.length) {
    const wsStart = i;
    while (i < src.length && /\s/.test(src[i])) i++;
    if (i >= src.length) break;
    if (src[i] === ',') {
      i++;
      expectItem = true;
      continue;
    }
    if (!expectItem && wsStart === i && src[i] === ')') break;
    if (src[i] === ')') break;
    if (src[i] === '(') {
      const close = matchingParen(src, i);
      if (close < 0) throw new Error(`未闭合括号: ${src}`);
      const inner = src.slice(i + 1, close);
      out.push(parseInnerList(inner, opts, false));
      i = close + 1;
      expectItem = false;
      continue;
    }
    if (opts.enableOmegaO !== false && (src[i] === 'Ѻ' || src[i] === 'Ω') && src[i + 1] === '(') {
      const close = src.indexOf(')', i + 2);
      if (close < 0) throw new Error(`非法Ѻ表达式: ${src}`);
      const k = Number(src.slice(i + 2, close).trim());
      if (!Number.isInteger(k) || k < 0) throw new Error(`非法Ѻ阶数: ${src.slice(i, close + 1)}`);
      out.push(k === 0 ? 0 : Array.from({ length: k }, (_, j) => j));
      i = close + 1;
      expectItem = false;
      continue;
    }
    const m = /^\d+/.exec(src.slice(i));
    if (!m) throw new Error(`无法解析位置 ${i}: ${src.slice(i, i + 20)}`);
    const num = Number(m[0]);
    i += m[0].length;
    let j = i;
    while (j < src.length && /\s/.test(src[j])) j++;
    if (opts.enablePrime && src[j] === "'") {
      i = j + 1;
      const base = opts.primeBase ?? 0;
      for (let v = base; v < num; v++) out.push(v);
    } else {
      out.push(num);
      i = i;
    }
    expectItem = false;
  }
  if (topLevel && out.length === 0) return [];
  return out;
}

/** Structural successor helpers used by FOS families. */
export function succ1(t: Tree, unitLeaf = 1): Tree {
  if (typeof t === 'number') return t + 1;
  return [...t.map(cloneTree), unitLeaf];
}

/** k+1 阶后继 from the document: pop last inner, increment its first inner's value by 1, append back. */
export function higherSuccessor(item: Tree, steps = 1): Tree {
  let cur: Tree = cloneTree(item);
  for (let s = 0; s < Math.max(1, steps); s++) {
    const arr = Array.isArray(cur) ? cur.map(cloneTree) : Array(Math.max(1, cur)).fill(1);
    if (arr.length === 0) {
      cur = [1];
      continue;
    }
    const last = arr.pop()!;
    const inner = Array.isArray(last) ? last.map(cloneTree) : [last];
    if (inner.length === 0) inner.push(1);
    else inner[0] = succ1(inner[0], 1);
    arr.push(inner);
    cur = arr;
  }
  return cur;
}

/** Wrap natural number m so its leaf ones sit at depth levels below root items. */
export function wrapNatural(m: number, depth: number): Tree {
  if (depth <= 0) return m;
  const inner = wrapNatural(1, depth - 1);
  return Array.from({ length: Math.max(0, m) }, () => cloneTree(inner));
}

export function normalizeToDepth(seq: Tree[], depth: number, _leafCap?: number): Tree[] {
  const toDepth = (t: Tree, d: number): Tree => {
    if (d <= 1) return typeof t === 'number' ? wrapNatural(t, 1) : t.map((x) => toDepth(x, 1));
    const arr = Array.isArray(t) ? t : (typeof t === 'number' ? Array.from({ length: Math.max(0, t) }, () => 1) : []);
    if (arr.length === 0) return [toDepth(1, d - 1)];
    return arr.map((x) => toDepth(x, d - 1));
  };
  return seq.map((t) => toDepth(t, depth));
}
