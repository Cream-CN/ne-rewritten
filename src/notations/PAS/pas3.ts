import { NotationDefinition } from '@/notation-definition';

export type PASItem = number[]; // row label 1 = index 0 (top), larger row label = lower index
export type PASCol = PASItem[]; // item with position 位标 1 = index 0
export type PASExpr = PASCol[] | 'Limit';

export function cloneItem(a: PASItem): PASItem {
  return a.slice();
}
export function cloneCol(c: PASCol): PASCol {
  return c.map(cloneItem);
}
export function cloneRoot(e: PASExpr): PASExpr {
  return e === 'Limit' ? 'Limit' : e.map(cloneCol);
}

/** 项比大小: 行数 > 大行标数值 > 小行标数值. */
export function compareItem(a: PASItem, b: PASItem): number {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  for (let r = a.length - 1; r >= 0; r--) {
    if (a[r] !== b[r]) return a[r] < b[r] ? -1 : 1;
  }
  return 0;
}

/** 项的包含: B 包含 A. */
export function containsItem(b: PASItem, a: PASItem): boolean {
  if (a.length === 0) return b.length >= 0;
  if (b.length === 0) return false;
  const n = Math.min(a.length, b.length);
  for (let r = 0; r < n; r++) {
    if (b[r] < a[r]) return false;
  }
  if (b.length >= a.length) return true;
  // B shorter but B's last row larger than A's corresponding row
  return b[b.length - 1] > a[b.length - 1];
}

/** 项加法: 把 B 的每一个数插入到 A 的最大行标同值数之下. */
export function addItem(a: PASItem, b: PASItem): PASItem {
  const out = a.slice();
  for (const v of b) {
    let pos = -1;
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i] === v) { pos = i; break; }
    }
    if (pos < 0) out.push(v);
    else out.splice(pos + 1, 0, v);
  }
  return out;
}

export function cleanItem(a: PASItem): PASItem {
  return a.filter((x) => x !== 0).map((x) => Math.max(1, x));
}

/** 后处理要求: 删 0 值、删被前项包含的项；全 0 列返回空数组（显示为单个 0）. */
export function postProcessCol(col: PASCol): PASCol {
  const cleaned = col.map(cleanItem);
  const kept: PASCol = [];
  for (const item of cleaned) {
    if (item.length === 0) continue;
    const prev = kept[kept.length - 1];
    if (!prev || !containsItem(prev, item)) kept.push(item);
  }
  return kept;
}

/** 列比大小: 列的行数 > 小位标项 > 大位标项. */
export function compareCol(a: PASCol, b: PASCol): number {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  for (let i = 0; i < a.length; i++) {
    const c = compareItem(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

/** 序列比大小：按列标再位标展开为项序列，逐项用项比大小比较（字典序），不同结构再以项总数破平局。 */
export function comparePAS(a: PASExpr, b: PASExpr): number {
  if (a === 'Limit' && b === 'Limit') return 0;
  if (a === 'Limit') return 1;
  if (b === 'Limit') return -1;
  const flatA: PASItem[] = [];
  const flatB: PASItem[] = [];
  for (const c of a) for (const it of c) flatA.push(it);
  for (const c of b) for (const it of c) flatB.push(it);
  const n = Math.min(flatA.length, flatB.length);
  for (let i = 0; i < n; i++) {
    const c = compareItem(flatA[i], flatB[i]);
    if (c !== 0) return c;
  }
  if (flatA.length !== flatB.length) return flatA.length < flatB.length ? -1 : 1;
  // 项序列完全相同但分列不同时按各列项数比较，保证不同表达式不返回 0
  const ca: number[] = a.map((c) => c.length);
  const cb: number[] = b.map((c) => c.length);
  for (let i = 0; i < Math.min(ca.length, cb.length); i++) if (ca[i] !== cb[i]) return ca[i] < cb[i] ? -1 : 1;
  return ca.length === cb.length ? 0 : ca.length < cb.length ? -1 : 1;
}

export function displayItem(it: PASItem): string {
  return '(' + it.join(',') + ')';
}
export function displayCol(col: PASCol): string {
  if (col.length === 0) return '0';
  return col.map(displayItem).join('');
}
export function displayPAS(e: PASExpr): string {
  if (e === 'Limit') return 'Limit';
  if (e.length === 0) return '0';
  return e.map(displayCol).join(',');
}

/** Parse 3阶PAS text: columns separated by bottom-level commas; items as adjacent (...). */
export function parsePAS(s: string, postProcess = true): PASExpr {
  const t = s.trim();
  if (t === 'Limit') return 'Limit';
  if (t === '' || t === '0') return [];
  const colStrs: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')') depth--;
    else if (t[i] === ',' && depth === 0) {
      colStrs.push(t.slice(start, i).trim());
      start = i + 1;
    }
  }
  colStrs.push(t.slice(start).trim());
  const root: PASCol[] = [];
  for (const cs of colStrs) {
    if (!cs || cs === '0') { root.push([]); continue; }
    const col: PASCol = [];
    let i = 0;
    while (i < cs.length) {
      if (cs[i] !== '(') { i++; continue; }
      let d = 0, j = i;
      while (j < cs.length) {
        if (cs[j] === '(') d++;
        else if (cs[j] === ')') { d--; if (d === 0) break; }
        j++;
      }
      const inner = cs.slice(i + 1, j).trim();
      if (inner === '') col.push([]);
      else {
        const nums = inner.split(',').map((x) => {
          const v = Number(x.trim());
          return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 1;
        });
        col.push(nums);
      }
      i = j + 1;
    }
    root.push(postProcess ? postProcessCol(col) : col);
  }
  return root;
}

// ---------------------------------------------------------------------------
// Parent snapshot (父母项 fixed for duration of an expansion)
// ---------------------------------------------------------------------------

interface FlatItem {
  key: string;
  col: number; // 0-based column index
  pos: number; // 0-based item index within column (位标 = pos+1)
  item: PASItem;
  virtual?: boolean;
}

interface ParentSnapshot {
  root: PASCol[];
  items: FlatItem[];
  byKey: Map<string, FlatItem>;
  parentKey: Map<string, string | null>; // null = no 父母项
  virtualParent: Set<string>; // keys of parent items that came from virtual columns
  parentOf: (col: number, pos: number) => FlatItem | null;
  isFu: (it: FlatItem) => boolean; // has 父项 (contains 父母项)
  isMu: (it: FlatItem) => boolean; // has 母项 (does not contain 父母项)
  muItem: (it: FlatItem) => FlatItem | null; // 母项 item or null
  fuItem: (it: FlatItem) => FlatItem | null; // 父项 item or null
  ancestors: (it: FlatItem, maxCount?: number) => FlatItem[];
  hasAncestorInColumn: (it: FlatItem, colIdx: number) => boolean;
}

const parentCache = new Map<string, ParentSnapshot>();

interface CtxNode {
  id: string; // canonical item id within this context
  key: string; // stable original key when from original root, else synthetic
  col: number;
  pos: number; // 0-based within its column
  order: number; // reading order position in this context
  item: PASItem;
  virtual?: boolean;
}

interface Ctx {
  root: PASCol[];
  cols: PASCol[]; // actual column arrays (may include replaced virtual columns)
  nodes: CtxNode[];
  memo: Map<string, CtxNode | null>;
  depth: number;
}

function makeCtx(root: PASCol[], cols: PASCol[], depth: number): Ctx {
  const nodes: CtxNode[] = [];
  for (let c = 0; c < root.length; c++) {
    const col = cols[c] ?? [];
    for (let p = 0; p < col.length; p++) {
      nodes.push({ id: `n${c}_${p}`, key: `${c}:${p}:o`, col: c, pos: p, order: nodes.length, item: col[p] });
    }
  }
  return { root, cols, nodes, memo: new Map(), depth };
}

function virtualExpandedColForNode(node: CtxNode, ctx: Ctx): PASCol {
  if (ctx.depth > 10) return ctx.cols[node.col] ? cloneCol(ctx.cols[node.col]) : [];
  const origRoot = ctx.root;
  const origCols = ctx.cols;
  // Find 母项 context around node: compute parent snapshot on ctx.cols first via helper
  const sub = buildCtxParents(ctx);
  const mu = sub.isMuNode(node) ? sub.parentNode(node) : null;

  // 项A前最近的母项 (before node in reading order)
  let muBefore: CtxNode | null = null;
  for (const nd of ctx.nodes) {
    if (nd.order >= node.order) break;
    if (sub.isMuNode(nd)) muBefore = nd;
  }
  let refNode: CtxNode | null = muBefore;
  for (const nd of ctx.nodes) {
    if (nd.col !== node.col || nd.pos > node.pos) continue;
    const pnd = sub.parentNode(nd);
    if (muBefore && pnd && pnd.id === muBefore.id) refNode = nd;
  }
  const vcRef = refNode ? virtualColumnForNode(refNode, ctx) : (ctx.cols[node.col] ? cloneCol(ctx.cols[node.col]) : []);
  void vcRef;

  // 虚展列主体: truncate after A, replace items <= A with reference virtual column same-pos items
  // Determine 项A前最近的母项 of A's preceding chain for reference
  const refVirtualCol = muBefore ? virtualColumnForNode(muBefore, ctx) : (origCols[node.col] ? cloneCol(origCols[node.col]) : []);
  const truncRoot: PASCol[] = origCols.slice(0, node.col).map(cloneCol);
  const curTrunc = (origCols[node.col] ?? []).slice(0, node.pos + 1).map(cloneItem);
  const replaced: PASCol = curTrunc.map((it, idx) => (idx < refVirtualCol.length ? cloneItem(refVirtualCol[idx]) : cloneItem(it)));
  truncRoot.push(replaced.length ? replaced : [cloneItemSafe(node.item)]);
  const exp = expandPASOnce(truncRoot, 1, ctx.depth + 2);
  if (exp.length > 0 && exp[exp.length - 1].length > 0) return cloneCol(exp[exp.length - 1]);
  return replaced.length ? replaced : (origCols[node.col] ? cloneCol(origCols[node.col]) : [cloneItemSafe(node.item)] as PASCol);
}

function cloneItemSafe(it: PASItem | undefined): PASItem {
  return it ? it.slice() : [1];
}

function virtualColumnForNode(a: CtxNode, ctx: Ctx): PASCol {
  if (ctx.depth > Math.max(10, ctx.root.length * 2 + 4)) return ctx.cols[a.col] ? cloneCol(ctx.cols[a.col]) : [];
  let curCols = ctx.cols.map(cloneCol);
  for (let iter = 0; iter < Math.max(5, ctx.cols.length * 2 + 4); iter++) {
    const subCtx = makeCtx(ctx.root, curCols, ctx.depth + 1);
    const target = subCtx.nodes.find((n) => n.col === a.col && n.pos === Math.min(a.pos, Math.max(0, (curCols[a.col] ?? []).length - 1)));
    if (!target || target.item.length === 0) return curCols[a.col] ? cloneCol(curCols[a.col]) : [];
    const sub = buildCtxParents(subCtx);
    const mu = sub.muNode(target);
    if (!mu) {
      const p = sub.parentNode(target);
      if (!p) return curCols[a.col] ? cloneCol(curCols[a.col]) : [];
      const ve = virtualExpandedColForNode(p, subCtx);
      return ve.length ? ve : cloneCol(curCols[a.col]);
    }
    const ve = virtualExpandedColForNode(mu, subCtx);
    curCols = curCols.map((c, idx) => (idx === mu.col ? cloneCol(ve) : cloneCol(c)));
  }
  return cloneCol(curCols[a.col] ?? []);
}

function parentInCtx(cur: CtxNode, ctx: Ctx): CtxNode | null {
  if (ctx.memo.has(cur.id)) return ctx.memo.get(cur.id)!;
  if (cur.item.length === 0) { ctx.memo.set(cur.id, null); return null; }
  // Cycle guard by temporarily setting null during recursive calls? Don't set before computing; use computing set on ctx via memo sentinel not needed if depth bounded.
  const computeDepth = (ctx as Ctx & { _depth?: number })._depth ?? 0;
  if (computeDepth > 30) return null;
  (ctx as Ctx & { _depth?: number })._depth = computeDepth + 1;
  try {
    const ans = computeParentInCtx(cur, ctx, computeDepth);
    ctx.memo.set(cur.id, ans);
    return ans;
  } finally {
    (ctx as Ctx & { _depth?: number })._depth = computeDepth;
  }
}

function computeParentInCtx(cur: CtxNode, ctx: Ctx, depth: number): CtxNode | null {
  if (cur.item.length === 0) return null;
  if (cur.pos === 0) {
    let found: CtxNode | null = null;
    for (const x of ctx.nodes) {
      if (x.col >= cur.col || x.pos !== 0) continue;
      if (x.item.length < cur.item.length) found = x;
    }
    return found;
  }
  // C = 前面最近的 [首行元素小1] 且 [被当前项包含] 的项
  let C: CtxNode | null = null;
  for (const x of ctx.nodes) {
    if (x.order >= cur.order) break;
    if (x.item.length === 0) continue;
    if (x.item[0] !== cur.item[0] - 1) continue;
    if (containsItem(cur.item, x.item)) C = x;
  }
  if (!C) return null;

  const chain: (CtxNode | null)[] = [C]; // chain[p] = p-th 父母项 of C (chain[0] = C itself as 0 次祖先)
  for (let p = 1; p <= ctx.nodes.length + 1; p++) {
    const prevAnc = chain[p - 1];
    if (!prevAnc) break;
    let pAnc = chain[p];
    if (pAnc === undefined) {
      pAnc = parentInCtx(prevAnc, ctx);
      chain.push(pAnc);
    }
    // 父母项/父项/母项 status of prevAnc
    const prevParent = parentInCtx(prevAnc, ctx);
    const hasFu = prevParent !== null && containsItem(prevAnc.item, prevParent.item);
    const hasMu = prevParent !== null && !containsItem(prevAnc.item, prevParent.item);

    if (hasFu) {
      // ① after p 次祖先 (if pAnc exists, after pAnc; else after prevAnc so pAnc null doesn't prematurely stop? doc: p 次祖先后面)
      const baseOrder = pAnc ? pAnc.order : prevAnc.order;
      const pool = ctx.nodes.filter((x) => x.order > baseOrder && x.id !== cur.id);
      const found = applyRuleOneOnPool(pool, cur.item, cur.pos + 1);
      if (found) return found;
    } else if (hasMu) {
      // ② items in virtual column of (p-1) 次祖先 with 位标 > p 次祖先
      const vc = virtualColumnForNode(prevAnc, ctx);
      const pAncLabel = pAnc ? pAnc.pos + 1 : (prevAnc.pos + 1);
      const pool: CtxNode[] = [];
      for (let idx = 0; idx < vc.length; idx++) {
        if (idx + 1 <= pAncLabel) continue;
        pool.push({ id: `v_${prevAnc.id}_${idx}`, key: `${prevAnc.col}:${idx}:v`, col: prevAnc.col, pos: idx, order: cur.order + idx + 1, item: vc[idx], virtual: true });
      }
      const found = applyRuleOneOnPool(pool, cur.item, cur.pos + 1);
      if (found) return found;
    }
  }
  return null;
}

function applyRuleOneOnPool(pool: CtxNode[], curItem: PASItem, curPosLabel: number): CtxNode | null {
  let best: CtxNode | null = null;
  for (const x of pool) {
    if (x.item.length >= curItem.length) continue; // 行数小于当前项
    if (curItem.length > 1 && x.item[0] !== curItem[0]) continue; // 首行数字与当前项相同(1行除外)
    const xLabel = x.pos + 1;
    if (xLabel > curPosLabel) continue; // 位标不大于当前项
    if (!best || xLabel > best.pos + 1 || (xLabel === best.pos + 1 && x.order > best.order)) best = x;
  }
  return best;
}

function buildCtxParents(ctx: Ctx): {
  parentNode: (n: CtxNode) => CtxNode | null;
  isFuNode: (n: CtxNode) => boolean;
  isMuNode: (n: CtxNode) => boolean;
  fuNode: (n: CtxNode) => CtxNode | null;
  muNode: (n: CtxNode) => CtxNode | null;
  ancestorsOf: (n: CtxNode) => CtxNode[];
} {
  const parentNode = (n: CtxNode): CtxNode | null => {
    // Ensure parent belongs to ctx.nodes for consistent identity
    const p = parentInCtx(n, ctx);
    if (!p) return null;
    return ctx.nodes.find((x) => x.id === p.id) ?? null;
  };
  return {
    parentNode,
    isFuNode: (n) => { const p = parentNode(n); return p !== null && containsItem(n.item, p.item); },
    isMuNode: (n) => { const p = parentNode(n); return p !== null && !containsItem(n.item, p.item); },
    fuNode: (n) => { const p = parentNode(n); return p && containsItem(n.item, p.item) ? p : null; },
    muNode: (n) => { const p = parentNode(n); return p && !containsItem(n.item, p.item) ? p : null; },
    ancestorsOf: (n) => {
      const out: CtxNode[] = [];
      let c = parentNode(n);
      let g = 0;
      while (c && g++ < ctx.nodes.length + 5) { out.push(c); c = parentNode(c); }
      return out;
    },
  };
}

function buildParentSnapshot(root: PASCol[], allowVirtual = true): ParentSnapshot {
  void allowVirtual;
  const keyCache = JSON.stringify(root);
  const hit = parentCache.get(keyCache);
  if (hit) return hit;

  const ctx = makeCtx(root, root, 0);
  const helpers = buildCtxParents(ctx);
  const parentKey = new Map<string, string | null>();
  const virtualParent = new Set<string>();
  for (const n of ctx.nodes) {
    const p = helpers.parentNode(n);
    parentKey.set(n.key, p ? `${p.col}:${p.pos}:o` : null);
  }

  const nodeFor = (col: number, pos: number): FlatItem | null => {
    const it = root[col]?.[pos];
    if (it === undefined) return null;
    return { key: `${col}:${pos}:o`, col, pos, item: it };
  };
  const byKey = new Map<string, FlatItem>();
  for (const n of ctx.nodes) byKey.set(n.key, nodeFor(n.col, n.pos)!);
  const items = ctx.nodes.map((n) => byKey.get(n.key)!);

  const snap: ParentSnapshot = {
    root,
    items,
    byKey,
    parentKey,
    virtualParent,
    parentOf: (col, pos) => getParentAt(snap, col, pos),
    isFu: (it) => {
      const p = snap.parentOf(it.col, it.pos);
      return p !== null && containsItem(it.item, p.item);
    },
    isMu: (it) => {
      const p = snap.parentOf(it.col, it.pos);
      return p !== null && !containsItem(it.item, p.item);
    },
    muItem: (it) => {
      if (!snap.isMu(it)) return null;
      return snap.parentOf(it.col, it.pos);
    },
    fuItem: (it) => {
      if (!snap.isFu(it)) return null;
      return snap.parentOf(it.col, it.pos);
    },
    ancestors: (it, maxCount = 60) => {
      const out: FlatItem[] = [];
      let cur: FlatItem | null = it;
      for (let k = 0; k < maxCount && cur; k++) {
        cur = snap.parentOf(cur.col, cur.pos);
        if (cur) out.push(cur);
      }
      return out;
    },
    hasAncestorInColumn: (it, colIdx) => snap.ancestors(it).some((a) => a.col === colIdx),
  };
  parentCache.set(keyCache, snap);
  if (parentCache.size > 300) parentCache.clear();
  return snap;
}

function getParentAt(snap: ParentSnapshot, col: number, pos: number): FlatItem | null {
  const pk = snap.parentKey.get(`${col}:${pos}:o`);
  if (!pk) return null;
  return snap.byKey.get(pk) ?? null;
}

export function getParentSnapshot(root: PASCol[]): ParentSnapshot {
  return buildParentSnapshot(root, true);
}

// ---------------------------------------------------------------------------
// Descent and expansion (3阶PAS)
// ---------------------------------------------------------------------------

interface ExpandTrack {
  d: number; // 被降数 value (value at first descent that was decremented)
  z: number; // last descent row label (1-based)
  lastParentKey: string | null;
}

function rowLabelToIndex(rowLabel: number): number {
  return Math.max(0, rowLabel - 1);
}

/** 降 one step on an item using snapshot 父母数. Mutates and returns metadata. */
function descendOne(it: PASItem, parentItem: PASItem | null): { d: number; rowLabel: number; becameZero: boolean } {
  if (it.length === 0) return { d: 0, rowLabel: 1, becameZero: true };
  let maxVal = -1, idx = 0;
  for (let i = 0; i < it.length; i++) {
    if (it[i] >= maxVal) { maxVal = it[i]; idx = i; } // tie -> larger 行标 (later index)
  }
  const d = maxVal;
  it[idx] = it[idx] - 1;
  // 更靠上的数 (indices < idx, above the decremented row) -> 父母数
  for (let q = 0; q < idx; q++) {
    if (parentItem && q < parentItem.length) it[q] = parentItem[q];
    else if (it[q] < 1) it[q] = 1;
  }
  const cleaned = cleanItem(it);
  it.length = 0;
  it.push(...cleaned);
  return { d, rowLabel: idx + 1, becameZero: it.length === 0 || it.every((v) => v === 0) };
}

/** Find max item in list that does not contain target; fallback last item. */
function maxItemNotContaining(list: PASItem[], target: PASItem): PASItem {
  let best: PASItem | null = null;
  for (const it of list) {
    if (containsItem(it, target)) continue;
    if (!best || compareItem(it, best) > 0) best = it;
  }
  return best ? cloneItem(best) : (list.length ? cloneItem(list[list.length - 1]) : [1]);
}

/** Run one full expansion pass for copy count parameter n. */
export function expandPASOnce(input: PASCol[], copyCount: number, depth = 0): PASCol[] {
  if (input.length === 0) return [];
  const root = input.map(cloneCol);
  const snap = getParentSnapshot(root);
  const n = Math.max(0, copyCount);

  const lastColIdx = root.length - 1;
  const lastCol = root[lastColIdx];
  if (lastCol.length === 0) {
    // Expand previous non-empty column or drop empty last column
    const out = root.slice(0, -1).map(cloneCol);
    return out.length ? out : [[]];
  }
  const lastPos = lastCol.length - 1;
  const lastItem = cloneItem(lastCol[lastPos]);
  const s = lastPos + 1; // 末项位标
  const brFlat = snap.parentOf(lastColIdx, lastPos); // 坏根 = 末项的父母项
  if (!brFlat) {
    // No bad root: remove last item and post-process
    const reduced = lastCol.slice(0, -1).map(cloneItem);
    root[lastColIdx] = postProcessCol(reduced);
    return postProcessRoot(root);
  }

  const brParent = snap.parentOf(brFlat.col, brFlat.pos); // 坏根的父母项 (for 定列)
  const hasDingCol = brParent !== null;
  const dingColIdx = hasDingCol ? brParent!.col : -1;
  const parentColIdx = brFlat.col; // 末项父母列 (坏根所在列)
  const parentCol = root[parentColIdx];
  const t = brFlat.pos + 1; // 末项父母项位标
  const prevItemForLast = lastPos > 0 ? lastCol[lastPos - 1] : (lastColIdx > 0 && root[lastColIdx - 1].length ? root[lastColIdx - 1][root[lastColIdx - 1].length - 1] : []);

  // 末项展开: 反复降末项 (at least once), stop when not contained by 前项 or 降到0 -> delete
  let curLast = cloneItem(lastItem);
  let dVal = lastItem.length ? Math.max(...lastItem) : 1;
  let zLabel = lastItem.length;
  let curLastDeleted = false;
  let sumIt = 0; for (const v of curLast) sumIt += v;
  const maxDesc = sumIt + curLast.length + 8;
  for (let step = 0; step < maxDesc; step++) {
    if (curLast.length === 0) { curLastDeleted = true; break; }
    const info = descendOne(curLast, brFlat.item);
    if (step === 0) dVal = info.d;
    zLabel = info.rowLabel;
    if (info.becameZero) { curLastDeleted = true; break; }
    const containedByPrev = containsItem(prevItemForLast, curLast);
    if (!containedByPrev) break;
  }

  if (curLastDeleted) {
    lastCol.pop();
  } else {
    lastCol[lastPos] = postProcessCol([curLast])[0] ?? [];
  }

  // Track 末列 items (mutable positions) and their effective parent keys for 位参考项 lookup
  const colItems: { item: PASItem; parentOverride: FlatItem | null; origPos: number | null }[] = lastCol.map((it, idx) => ({
    item: cloneItem(it),
    parentOverride: null,
    origPos: idx,
  }));

  // 末母项: 末列中位标最大的拥有母项的项 (compute from snapshot on original positions)
  let uMuLabel = 0;
  let muItemForU: FlatItem | null = null;
  for (const it of snap.items) {
    if (it.col !== lastColIdx) continue;
    if (snap.isMu(it) && it.pos + 1 > uMuLabel) { uMuLabel = it.pos + 1; muItemForU = snap.muItem(it); }
  }

  // 末列展开1: positions n > s up to parent column extent
  const canDoExpand1 = brFlat.item !== undefined;
  if (canDoExpand1) {
    // Build segments for n-th copy: copy parameter n determines how many copy units are produced
    const segments = Math.max(1, n + 1);
    for (let seg = 0; seg < segments; seg++) {
      const segStartLen = colItems.length;
      // One 复制单元 spans positions from (s+1 + seg*unitSpan) — define unit span by parent items after t
      const unitSpan = Math.max(1, Math.min(parentCol.length - t + 1, parentCol.length - t + 2));
      const positionsInSeg = Math.max(1, parentCol.length - t + 1);
      for (let j = 0; j < positionsInSeg; j++) {
        // 位标 N (1-based) of the newly populated位: n_var > s
        const nLabel = colItems.length + 1; // next 位标
        const srcIndex = t + nLabel - s - 1; // 0-based parent col index (第 t+n-s 位)
        if (srcIndex < 0 || srcIndex >= parentCol.length) continue;
        const srcItem = cloneItem(parentCol[srcIndex]);
        const srcFlat: FlatItem = { key: `${parentColIdx}:${srcIndex}:o`, col: parentColIdx, pos: srcIndex, item: parentCol[srcIndex] };
        // Create item at this位: inherit base from previous last item or empty, then fill 行标 < z
        const baseItem: PASItem = colItems.length > 0 ? cloneItem(colItems[colItems.length - 1].item) : [];
        const newIt: PASItem = baseItem.map((v, r) => {
          const rowLabel = r + 1;
          if (rowLabel < zLabel) return srcItem[r] !== undefined ? srcItem[r] : v;
          return v;
        });
        // Ensure positions row < z exist if needed
        for (let r = 0; r < zLabel - 1; r++) {
          if (r >= newIt.length) newIt.push(srcItem[r] ?? 1);
          else newIt[r] = srcItem[r] !== undefined ? srcItem[r] : newIt[r];
        }
        const cleaned = cleanItem(newIt);
        // 扩大1: 如果定列不存在或复制源1有祖先在定列中
        let itemFinal = cleaned;
        const canKuoda1 = !hasDingCol || snap.hasAncestorInColumn(srcFlat, dingColIdx) || srcFlat.col === dingColIdx;
        if (canKuoda1) {
          const candidates = colItems.filter((c) => !containsItem(c.item, lastItem)).map((c) => c.item);
          const target = maxItemNotContaining(candidates, lastItem);
          if (target.length) itemFinal = cleanItem(addItem(target, cleaned));
        }
        colItems.push({ item: itemFinal, parentOverride: srcFlat, origPos: null });
      }
      if (colItems.length === segStartLen) break;
    }
  }

  const rLabel = colItems.length; // 末列展开1后末列的最大位标 r

  // 复制源2 & 末列展开2 & 扩大2
  const lastParentWasVirtual = !!(snap.virtualParent.has(`${lastColIdx}:${lastPos}:o`) || (brFlat.virtual && parentColIdx < 0));
  const lastContainedBefore = containsItem(lastItem, brFlat.item);
  const lastContainedAfter = !curLastDeleted && containsItem(curLast, brFlat.item);
  const canKuo2 = !lastParentWasVirtual && lastContainedBefore && !lastContainedAfter;
  const buKeKuo2 = lastParentWasVirtual; // 末项展开前父母项是虚拟项 -> 不可扩大

  if (buKeKuo2 || canKuo2) {
    for (let mLabel = rLabel + 1; ; mLabel++) {
      const srcPosLabel = buKeKuo2 ? (uMuLabel + mLabel - rLabel - 1) : (t + mLabel - rLabel - 1);
      const srcIdx = srcPosLabel - 1;
      if (srcIdx >= parentCol.length) break;
      if (srcIdx < 0) continue;
      const srcItem = cloneItem(parentCol[srcIdx]);
      const srcFlat: FlatItem = { key: `${parentColIdx}:${srcIdx}:o`, col: parentColIdx, pos: srcIdx, item: parentCol[srcIdx] };
      let newIt = srcItem;
      const canKuoThis = !hasDingCol || snap.hasAncestorInColumn(srcFlat, dingColIdx) || srcFlat.col === dingColIdx;
      if (canKuoThis) {
        const candidates = colItems.filter((c) => !containsItem(c.item, brFlat.item)).map((c) => c.item);
        const target = maxItemNotContaining(candidates, brFlat.item);
        if (target.length) newIt = cleanItem(addItem(target, newIt));
      }
      colItems.push({ item: newIt, parentOverride: srcFlat, origPos: null });
    }
  }

  // Compute 被降数 z etc for 其他列展开; effective ancestor finder honoring parentOverride
  const effectiveParentOf = (colIdx: number, pos: number, item: PASItem): FlatItem | null => {
    const entry = colIdx === lastColIdx ? colItems[pos] : null;
    if (entry && entry.parentOverride) return entry.parentOverride;
    if (entry && entry.origPos !== null) return snap.parentOf(colIdx, entry.origPos);
    return snap.parentOf(colIdx, pos);
  };

  // 位参考项 for 末列第 k 位: 不右于坏根列的最右侧祖先
  const weiRefItems: { key: string; item: PASItem; col: number; pos: number }[] = [];
  const tolerances: PASItem[] = [];
  for (let kIdx = 0; kIdx < colItems.length; kIdx++) {
    const kLabel = kIdx + 1;
    let curP = effectiveParentOf(lastColIdx, kIdx, colItems[kIdx].item);
    const ancestorsChain: FlatItem[] = [];
    let guard = 0;
    while (curP && guard++ < snap.items.length + 5) {
      ancestorsChain.push(curP);
      curP = snap.parentOf(curP.col, curP.pos);
    }
    // Rightmost ancestor with col <= parentColIdx (坏根列)
    let ref: FlatItem | null = null;
    for (const a of ancestorsChain) {
      if (a.col <= parentColIdx) {
        if (!ref || a.col > ref.col || (a.col === ref.col && a.pos >= ref.pos)) ref = a;
      }
    }
    if (ref) weiRefItems.push({ key: ref.key, item: ref.item, col: ref.col, pos: ref.pos });
    // 公差行数 = 展开后行数 - 参考项行数
    const gongchaRows = Math.max(0, colItems[kIdx].item.length - (ref ? ref.item.length : 0));
    // 公差: 从末列该位最靠上的小于被降数 d 的数开始向下数 公差行数 行
    const itemK = colItems[kIdx].item;
    let startRow = -1;
    for (let r = 0; r < itemK.length; r++) if (itemK[r] < dVal) { startRow = r; break; }
    const tol: PASItem = startRow >= 0 && gongchaRows > 0 ? itemK.slice(startRow, startRow + gongchaRows) : [];
    tolerances.push(tol);
    void kLabel;
  }

  // 其他列展开 (columns before lastColIdx, or all columns other than末列):
  // Repeat copy units `n` times for the bad-root-involving part; simplify: expand non-last columns via 位参考项 matching.
  const out: PASCol[] = root.map(cloneCol);
  for (let cIdx = 0; cIdx < lastColIdx; cIdx++) {
    const origCol = root[cIdx];
    if (origCol.length === 0) { out[cIdx] = []; continue; }
    const isBadRegion = cIdx >= parentColIdx || (hasDingCol && cIdx >= dingColIdx) || cIdx >= Math.max(0, lastColIdx - 2);
    if (!isBadRegion) { out[cIdx] = cloneCol(origCol); continue; }
    const colList: PASCol = [];
    const blocks = Math.max(1, n + 1);
    for (let b = 0; b < blocks; b++) {
      for (let pIdx = 0; pIdx < origCol.length; pIdx++) {
        const it = origCol[pIdx];
        const ancestors = snap.ancestors({ key: `${cIdx}:${pIdx}:o`, col: cIdx, pos: pIdx, item: it });
        let matchedK = -1;
        for (let kIdx = 0; kIdx < weiRefItems.length; kIdx++) {
          if (ancestors.some((a) => `${a.col}:${a.pos}:o` === weiRefItems[kIdx].key || (a.col === weiRefItems[kIdx].col && a.pos === weiRefItems[kIdx].pos))) {
            matchedK = kIdx;
            break;
          }
        }
        if (matchedK >= 0) {
          // 展开为上一个复制单元的同位项加对应位的公差
          const samePosPrev = b > 0 && colList.length >= origCol.length ? colList[colList.length - origCol.length] : it;
          colList.push(cleanItem(addItem(samePosPrev, tolerances[matchedK] ?? [])));
        } else {
          colList.push(cloneItem(it));
        }
      }
    }
    out[cIdx] = postProcessCol(colList);
  }

  out[lastColIdx] = postProcessCol(colItems.map((c) => c.item));
  void muItemForU;
  return postProcessRoot(out);
}

function postProcessRoot(root: PASCol[]): PASCol[] {
  const out = root.map(postProcessCol);
  while (out.length > 1 && out[0].length === 0 && out.every((c) => c.length === 0)) {
    return [];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fundamental sequence wrapper with strictness guarantees
// ---------------------------------------------------------------------------

function predecessorRoot(e: PASCol[]): PASCol[] {
  if (e.length === 0) return [];
  const out = e.map(cloneCol);
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].length > 0) {
      out[i].pop();
      out[i] = postProcessCol(out[i]);
      return postProcessRoot(out);
    }
  }
  return out.slice(0, -1).map(cloneCol);
}

function isLimitPAS(e: PASExpr): boolean {
  if (e === 'Limit') return false;
  if (e.length <= 1) return false;
  const lastCol = e[e.length - 1];
  if (!lastCol || lastCol.length < 2) return false;
  const lastItem = lastCol[lastCol.length - 1];
  if (lastItem.length === 0) return false;
  const snap = getParentSnapshot(e);
  const br = snap.parentOf(e.length - 1, lastCol.length - 1);
  return !!br;
}

function infinityFSPAS(k: number): PASExpr {
  const m = Math.max(1, k + 1);
  const col: PASCol = [];
  for (let v = 1; v <= m; v++) col.push([v]);
  return [col];
}

/** 取首位项 A 的一个比 A 小的降后项 u0。 */
function descendCandidate(A: PASItem, par: PASItem | null): PASItem {
  if (A.length === 0) return [];
  const cur = cloneItem(A);
  descendOne(cur, par);
  let u = cleanItem(cur);
  if (u.length > 0 && compareItem(u, A) < 0) return u;
  const shortU = A.length > 1 ? A.slice(0, -1) : (A[0] > 1 ? [A[0] - 1] : []);
  if (shortU.length > 0 && compareItem(shortU, A) < 0) return cleanItem(shortU);
  return [];
}

/** 生成不被前项包含的后继项：用项加法把来源项中未出现的数值插入到 prev 末尾。 */
function appendNonContained(prev: PASItem, srcNums: number[]): PASItem {
  const candidates = [...srcNums, 1, 2, 3, prev[0] + 1, prev[prev.length - 1] + 1];
  for (const v of candidates) {
    const vv = Math.max(1, Math.floor(v));
    if (prev.includes(vv)) continue;
    const cand = cleanItem(addItem(prev, [vv]));
    if (cand.length > prev.length && !containsItem(prev, cand)) return cand;
  }
  // 理论兜底：addItem 对 prev 未含数值等价于末尾追加
  const v = prev.length ? Math.max(...prev) + 1 : 1;
  return cleanItem([...prev, v]);
}

/** 在列首切开的结构基本列：首项为固定降后项 u0（保证 < 原式），后续复制项以严格前缀链增长（保证对下标严格递增）。 */
function buildStructFS(e: PASCol[], index: number): PASCol[] {
  const snap = getParentSnapshot(e);
  let chosenCol = -1, firstU: PASItem = [], srcItem: PASItem = [];
  for (let ci = e.length - 1; ci >= 0; ci--) {
    const A = e[ci][0];
    if (!A || A.length === 0) continue;
    const par = snap.parentOf(ci, 0)?.item ?? null;
    const u = descendCandidate(A, par);
    if (u.length > 0 && compareItem(u, A) < 0) {
      chosenCol = ci; firstU = u; srcItem = par && par.length ? par : A;
      break;
    }
  }
  if (chosenCol < 0) return predecessorRoot(e);

  const srcNums = srcItem.filter((x) => x >= 1);
  const tail: PASItem[] = [cloneItem(firstU)];
  for (let k = 1; k <= index + 1; k++) {
    tail.push(appendNonContained(tail[tail.length - 1], srcNums));
  }
  const outCols: PASCol[] = [];
  for (let ci = 0; ci < chosenCol; ci++) outCols.push(cloneCol(e[ci]));
  outCols.push(postProcessCol(tail));
  return outCols;
}

function fsPAS(a: PASExpr, index: number): PASExpr {
  const i = Math.max(0, Math.floor(index));
  if (a === 'Limit') return infinityFSPAS(i);
  if (!isLimitPAS(a)) return predecessorRoot(a);
  return buildStructFS(a, i);
}

const fsAlterPAS = (a: PASExpr, index: number): PASExpr => {
  const idx = Math.max(0, Math.floor(index));
  if (a === 'Limit') return infinityFSPAS(idx + 1);
  if (!isLimitPAS(a)) return predecessorRoot(a);
  return buildStructFS(a, idx + 1);
};

export const category_pas = {
  id: 'category-pas',
  name: 'PAS',
  description: '同位高阶山脉序列 (Progressive-mountain Apposed Sequence)',
};

export const category_pas_series = {
  id: 'category-pas-3',
  name: '3阶PAS',
  description: '3阶同位高阶山脉序列',
  parent_id: 'category-pas',
};

export const PAS3: NotationDefinition<PASExpr> = {
  id: 'pas-3',
  name: '3阶PAS',
  simple_name: '3阶PAS',
  category_id: 'category-pas-3',
  description:
    '同位高阶山脉序列 3阶PAS (Progressive-mountain Apposed Sequence)。极限级数 0, (1)(2)(3)...；实现项/列比较与包含、项加法、后处理、父母项/虚拟列快照、降、末列展开1/2与扩大、其他列公差复制。',
  display: { plain: displayPAS, from_display: (s: string) => parsePAS(s, true) },
  is_limit: (e: PASExpr) => e === 'Limit' || isLimitPAS(e),
  compare: comparePAS,
  FS: fsPAS,
  FS_equiv: {
    '基本列下标n从1起': fsAlterPAS,
  },
  init: () => ['Limit'],
};

export const pasNotations = [PAS3];
