// FOS 表达式的序数值（Cantor 范式精确比较）
// 数字 m 的序数值为 m；数组项 (x1,...,xk) 从 x1 起依次加 ω^(b-1)，
// 其中 b 为该内项的序数值（b=0 时加 0，b 为极限序数时指数取 b 本身）。
// 该映射满足文档等价式 1=(1)、n=(1,...,1)（base 1）与 0=(0)、1=(0,1)（base 0），
// 且末项为 1 时结果为 acc+1（后继序数）。

export interface Term {
  e: ON;
  c: number;
}

export class ON {
  readonly terms: Term[]; // 按指数严格递减排列，系数为正整数

  constructor(terms: Term[] = []) {
    this.terms = terms;
  }

  static zero(): ON {
    return new ON([]);
  }

  static nat(n: number): ON {
    if (n <= 0) return ON.zero();
    return new ON([{ e: ON.zero(), c: Math.floor(n) }]);
  }

  isZero(): boolean {
    return this.terms.length === 0;
  }

  isFinite(): boolean {
    return this.isZero() || (this.terms.length === 1 && this.terms[0].e.isZero());
  }

  isLimit(): boolean {
    if (this.isZero()) return false;
    const last = this.terms[this.terms.length - 1];
    return !last.e.isZero();
  }

  toString(): string {
    if (this.isZero()) return '0';
    return this.terms
      .map((t) => {
        const c = t.c === 1 ? '' : String(t.c);
        if (t.e.isZero()) return String(t.c);
        const es = t.e.isFinite() ? String(t.e.terms[0].c) : `(${t.e.toString()})`;
        return `${c}w^${es}`;
      })
      .join('+');
  }
}

export function cmpON(a: ON, b: ON): number {
  const n = Math.min(a.terms.length, b.terms.length);
  for (let i = 0; i < n; i++) {
    const te = cmpON(a.terms[i].e, b.terms[i].e);
    if (te !== 0) return te;
    const tc = a.terms[i].c - b.terms[i].c;
    if (tc !== 0) return tc < 0 ? -1 : 1;
  }
  return a.terms.length === b.terms.length ? 0 : a.terms.length < b.terms.length ? -1 : 1;
}

export function addON(a: ON, b: ON): ON {
  if (a.isZero()) return b;
  if (b.isZero()) return a;
  const bMaxE = b.terms[0].e;
  const out: Term[] = [];
  let i = 0;
  // 保留 a 中指数严格大于 b 最高指数的项；小于的部分被 b 吸收
  while (i < a.terms.length && cmpON(a.terms[i].e, bMaxE) > 0) {
    out.push(a.terms[i++]);
  }
  let j = 0;
  // 处理与 b 首项同指数的项（若 a 存在）
  if (i < a.terms.length && cmpON(a.terms[i].e, bMaxE) === 0) {
    out.push({ e: bMaxE, c: a.terms[i].c + b.terms[0].c });
    i++;
    j = 1;
  } else {
    out.push(b.terms[0]);
    j = 1;
  }
  for (; j < b.terms.length; j++) out.push(b.terms[j]);
  return new ON(out);
}

export function omegaPow(b: ON): ON {
  if (b.isZero()) return ON.nat(1);
  return new ON([{ e: b, c: 1 }]);
}

/** b-1：b 为后继时取其前继；为极限序数时取 b 本身；0 返回 null 表示该步不加项。 */
function predExp(b: ON): ON | null {
  if (b.isZero()) return null;
  if (b.isLimit()) return b;
  const terms = b.terms.map((t) => ({ e: t.e, c: t.c }));
  terms[terms.length - 1].c -= 1;
  return new ON(terms.filter((t) => t.c > 0));
}

export function nextStep(acc: ON, b: ON): ON {
  const p = predExp(b);
  if (p === null) return acc;
  return addON(acc, omegaPow(p));
}

/** 计算一个序列（项数组）的序数值。 */
export function ordOfList(xs: readonly TreeLike[], depth = 0): ON {
  if (xs.length === 0) return ON.zero();
  let acc = ordOfTree(xs[0] as TreeLike, depth + 1);
  for (let i = 1; i < xs.length; i++) {
    const b = ordOfTree(xs[i] as TreeLike, depth + 1);
    acc = nextStep(acc, b);
  }
  return acc;
}

export type TreeLike = number | TreeLike[];

export function ordOfTree(t: TreeLike, depth = 0): ON {
  if (typeof t === 'number') return ON.nat(Math.max(0, Math.floor(t)));
  return ordOfList(t, depth + 1);
}

export function compareOrdTrees(a: readonly TreeLike[], b: readonly TreeLike[]): number {
  return cmpON(ordOfList(a), ordOfList(b));
}

export function compareOrdItems(a: TreeLike, b: TreeLike): number {
  return cmpON(ordOfTree(a), ordOfTree(b));
}

function treeNodeCount(t: TreeLike): number {
  if (typeof t === 'number') return 1;
  let c = 1;
  for (const x of t) c += treeNodeCount(x);
  return c;
}

function treeKey(t: TreeLike): string {
  if (typeof t === 'number') return String(t);
  return '(' + t.map(treeKey).join(',') + ')';
}

/** 严格全序：先比序数值；同值时节点多者排前（同值下降链节点数严格递减必终止）；再按规范串破平局。 */
export function compareOrdItemsStrict(a: TreeLike, b: TreeLike): number {
  const c = cmpON(ordOfTree(a), ordOfTree(b));
  if (c !== 0) return c;
  const na = treeNodeCount(a);
  const nb = treeNodeCount(b);
  if (na !== nb) return na > nb ? 1 : -1;
  const ka = treeKey(a);
  const kb = treeKey(b);
  return ka < kb ? 1 : ka > kb ? -1 : 0;
}

export function compareOrdTreesStrict(a: readonly TreeLike[], b: readonly TreeLike[]): number {
  return compareOrdItemsStrict(a as TreeLike, b as TreeLike);
}

export function predExpON(b: ON): ON {
  if (b.isLimit()) return b;
  if (b.isZero()) return ON.zero();
  const ts = b.terms.map((x) => ({ e: x.e, c: x.c }));
  ts[ts.length - 1].c -= 1;
  return new ON(ts.filter((x) => x.c > 0));
}

/** 极限序数 V 的标准基本列：第 i 项（i 从 0 起），值严格递增且 sup = V。 */
export function fsOrdinal(V: ON, i: number): ON {
  if (!V.isLimit()) return predExpON(V);
  const last = V.terms[V.terms.length - 1];
  const restNoLastC = new ON([
    ...V.terms.slice(0, -1).map((x) => ({ e: x.e, c: x.c })),
    { e: last.e, c: last.c - 1 },
  ].filter((x) => x.c > 0));
  if (!last.e.isLimit()) {
    const d = predExpON(last.e);
    return addON(restNoLastC, new ON([{ e: d, c: i + 1 }]));
  }
  return addON(restNoLastC, new ON([{ e: fsOrdinal(last.e, i), c: 1 }]));
}

function innerForExpOrd(e: ON): number | TreeLike[] {
  return treeOfOrdLike(addON(e, ON.nat(1)));
}

/** 构造树值 t（TreeLike）使得 ordOfTree(t) = w；当 w 无限时返回值本身是数组，也满足 ordOfList(t) = w。 */
export function treeOfOrdLike(w: ON): number | TreeLike[] {
  if (w.isZero()) return 0;
  if (w.isFinite()) return w.terms[0].c;
  const u: TreeLike[] = [0];
  for (const term of w.terms) {
    if (term.e.isZero()) {
      for (let k = 0; k < term.c; k++) u.push(1);
    } else {
      const item = innerForExpOrd(term.e);
      for (let k = 0; k < term.c; k++) u.push(cloneOrdLike(item));
    }
  }
  return u;
}

function cloneOrdLike(t: TreeLike): TreeLike {
  return Array.isArray(t) ? t.map(cloneOrdLike) : t;
}
