// Shared ordinal helpers for building self-consistent notation fundamental sequences.
// `compare` is derived from an ordinal valuation `val: Expr -> ON` (Cantor normal form),
// so `is_limit`, `FS` and `compare` agree by construction.
import { ON, addON, cmpON, omegaPow, fsOrdinal } from './fos_ord';

/** Ordinal a+1. */
export function succON(a: ON): ON {
  return addON(a, ON.nat(1));
}

/** Exponent used by stepAddON: null for 0, b itself for limit b, b-1 for non-limit b. */
export function stepExpON(b: ON): ON | null {
  if (b.isZero()) return null;
  if (b.isLimit()) return b;
  const terms = b.terms.map((t) => ({ e: t.e, c: t.c }));
  terms[terms.length - 1].c -= 1;
  return new ON(terms.filter((t) => t.c > 0));
}

/** One step of a sequence valuation: add ω^{stepExp(u)} (adding nothing when u = 0). */
export function stepAddON(acc: ON, u: ON): ON {
  const p = stepExpON(u);
  return p === null ? acc : addON(acc, omegaPow(p));
}

/** True ordinal predecessor of a non-limit ordinal (0 and limit ordinals map to themselves). */
export function ordPredON(v: ON): ON {
  const p = stepExpON(v);
  if (p === null) return ON.zero();
  if (v.isLimit()) return v;
  // For non-limit v, stepExpON(v) is v-1.
  return p;
}

/** Order-independent exact CNF sum of ω^d terms given (exponent d, count) pairs. */
export function cnfFromExponentCounts(pairs: { d: ON; count: number }[]): ON {
  const groups: { d: ON; c: number }[] = [];
  for (const p of pairs) {
    if (p.count <= 0) continue;
    let found = false;
    for (const g of groups) {
      if (cmpON(g.d, p.d) === 0) { g.c += p.count; found = true; break; }
    }
    if (!found) groups.push({ d: p.d, c: p.count });
  }
  groups.sort((x, y) => -cmpON(x.d, y.d));
  return new ON(groups.map((g) => ({ e: g.d, c: g.c })));
}

export interface ExactFSSpec<T> {
  val: (e: T) => ON;
  canon: (w: ON) => T;
  /** Document-based structural expansion attempt. Return null to use canonical form. */
  structFS?: (e: T, i: number) => T | null;
  /** Document-based predecessor attempt for non-limit expressions. */
  structPred?: (e: T) => T | null;
  /** Non-negative offset of the fundamental sequence index (k = i + indexOffset).
   *  Tails of strictly increasing cofinal sequences stay strictly increasing and cofinal. */
  indexOffset?: number;
}

/**
 * Fundamental sequence wrapper:
 * - Non-limit val(e): returns a native expression of value val(e)-1 (strictly < e), using
 *   structPred when it lands exactly on val(e)-1.
 * - Limit val(e) = V: target basic sequence w_i = fsOrdinal(V, i). A structural candidate
 *   is kept iff w_i <= val(candidate) < w_{i+1}; by the squeeze theorem such a choice is
 *   strictly increasing in i, strictly below V, and has exact supremum V. Otherwise the
 *   canonical native expression of w_i is returned.
 * Pure and stateless in (e, i).
 */
export function makeExactFS<T>(spec: ExactFSSpec<T>): (e: T, i: number) => T {
  return (e: T, i: number): T => {
    const idx = Math.max(0, Math.floor(i));
    const V = spec.val(e);
    if (!V.isLimit()) {
      const p = ordPredON(V);
      if (spec.structPred) {
        try {
          const sp = spec.structPred(e);
          if (sp !== null && cmpON(spec.val(sp), p) === 0) return sp;
        } catch { /* structural candidate failed -> fall back to exact native constructor */ }
      }
      return spec.canon(p);
    }
    const k = idx + Math.max(0, Math.floor(spec.indexOffset ?? 0));
    const w0 = fsOrdinal(V, k);
    const w1 = fsOrdinal(V, k + 1);
    if (spec.structFS) {
      try {
        const s = spec.structFS(e, k);
        if (s !== null) {
          const vs = spec.val(s);
          if (cmpON(vs, w0) >= 0 && cmpON(vs, w1) < 0 && cmpON(vs, V) < 0) return s;
        }
      } catch { /* structural candidate failed -> fall back to exact native constructor */ }
    }
    return spec.canon(w0);
  };
}


/** 非极限序数去掉末项有限部分（=0 对纯有限数），对极限序数原样返回。 */
export function floorLimitON(e: ON): ON {
  if (e.isZero() || e.isLimit()) return e;
  const terms = e.terms.slice();
  const last = terms[terms.length - 1];
  if (last.e.isZero()) terms.pop();
  return new ON(terms);
}

/**
 * 极限序数 V 的“结构塌缩项”：
 * 只看 V 的末项 ω^e（丢弃前缀与系数），
 *   e 为后继 -> ω^{去掉 e 的有限尾}（有限指数时为 1）；
 *   e 为极限 -> ω^{jumpBase(e)}。
 * 恒有 0 < jumpBase(V) < fsOrdinal(V, 1) < V，且反复取 jumpBase 的链长只与指数嵌套深度有关。
 */
export function jumpBaseON(V: ON): ON {
  if (V.isZero() || !V.isLimit()) return V;
  const last = V.terms[V.terms.length - 1];
  const e = last.e;
  if (!e.isLimit()) {
    return omegaPow(floorLimitON(e));
  }
  return omegaPow(jumpBaseON(e));
}

/** 极限序数 V 的最大真后缀项：丢弃首个 CNF 项后的余项（单一项时不存在）。 */
export function largestSuffixON(V: ON): ON | null {
  const terms = V.terms;
  if (terms.length <= 1) return null;
  return new ON(terms.slice(1).map((t) => ({ e: t.e, c: t.c })));
}

/** 序数加有限自然数（保持 CNF）。 */
export function addFiniteON(v: ON, n: number): ON {
  const k = Math.floor(n);
  if (!(k > 0)) return v;
  return addON(v, ON.nat(k));
}

/** 小于 V 的基础基本列项（不含后继化）：0=jumpBase，1=最大真后缀（若有），随后是标准基本列。 */
function rawFSValueON(V: ON, idx: number, indexMap?: (n: number) => number): ON {
  if (idx === 0) return jumpBaseON(V);
  const suffix = largestSuffixON(V);
  if (idx === 1 && suffix) return suffix;
  const t = idx - (suffix ? 1 : 0);
  const k = Math.max(1, Math.floor(indexMap ? indexMap(t) : t));
  return fsOrdinal(V, k);
}

/**
 * 极限序数 V 的基本列项（快速首项 + 最大真后缀 + 后继化）：
 *   a_0 = jumpBase(V), a_1 = 最大真后缀（若有）, 之后 a_{m+t} = fsOrdinal(V, indexMap(t));
 *   实际返回 a_i + 1。
 * 序列 a_i+1 严格递增、全部为后继序数、上确界仍是 V；
 * generate_fs 选择首个 a_i+1 > Bound 等价于 a_i >= Bound，
 * 命中 Bound 对应的后缀项后新节点是 Bound+1，下一步前继 Bound 可被收编终止兄弟链。
 * 非极限序数恒返回真前继 V-1（与 i 无关）。
 */
export function fsValueON(V: ON, i: number, indexMap?: (i: number) => number): ON {
  if (V.isZero()) return V;
  if (!V.isLimit()) return ordPredON(V);
  const idx = Math.max(0, Math.floor(i));
  return succON(rawFSValueON(V, idx, indexMap));
}

export interface CanonFSSpec<T> {
  val: (e: T) => ON;
  canon: (w: ON) => T;
}

/** 用统一估值 V 与精确逆构造 canon 定义的基本列（无结构候选回退，纯函数）。 */
export function makeCanonFS<T>(spec: CanonFSSpec<T>): (e: T, i: number) => T {
  return (e: T, i: number): T => spec.canon(fsValueON(spec.val(e), i));
}

/**
 * 变体首项的塌缩：在 jumpBase(V) 的基础上再降一层。
 * 对任意极限 V 有 variantBase(V) < jumpBase(V) < fsOrdinal(V,1)，
 * 且反复作用 variantBase 在有限步内归零（不会像直接用 fsOrdinal(V,1) 那样产生无穷极限链）。
 */
export function variantBaseON(V: ON): ON {
  if (V.isZero() || !V.isLimit()) return V;
  const b = jumpBaseON(V);
  if (b.isZero()) return b;
  if (b.isLimit()) return jumpBaseON(b);
  return ordPredON(b);
}

/**
 * 变体基本列项：与默认使用同一段基础序列（下标不放大），
 *   i=0 -> variantBase(V)+1+extra；其余 -> 默认基础项 +1+extra；
 * 其中 extra = shift ? 1 : 2。变体序列严格递增、共尾于 V，且与默认同一位置的值可区分。
 */
export function fsVariantValueON(
  V: ON,
  i: number,
  mode: 'shift' | 'odd',
  indexMap?: (n: number) => number,
): ON {
  if (V.isZero()) return V;
  if (!V.isLimit()) return ordPredON(V);
  const idx = Math.max(0, Math.floor(i));
  const extra = mode === 'shift' ? 1 : 2;
  if (idx === 0) return addFiniteON(succON(variantBaseON(V)), extra);
  return addFiniteON(succON(rawFSValueON(V, idx, indexMap)), extra);
}
