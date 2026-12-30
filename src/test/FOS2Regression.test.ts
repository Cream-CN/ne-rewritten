import { describe, expect, it } from 'vitest';
import { expand_item } from '@/core/expander';
import { init_dataset, find_next } from '@/core/tree';
import { FOSnn_20240224, FOSnn_20240228 } from '@/notations/FOS/fosnn';
import { bFOS } from '@/notations/FOS/bfos';
import { FOS729, fosVariantNotations } from '@/notations/FOS/fos_variants';
import { PAS3 } from '@/notations/PAS/pas3';
import { ppNotations, ppmpnForwardNotation } from '@/notations/PMPN/ppmpn';
import { HPM } from '@/notations/PMPN/hpmpn';
import { NotationDefinition, resolve_display } from '@/notation-definition';

const all: NotationDefinition<any>[] = [
    FOSnn_20240224, FOSnn_20240228, bFOS, ...fosVariantNotations, PAS3,
    ...ppNotations, ppmpnForwardNotation, HPM,
];

describe('FOS2.0 全部记号的基本列回归', () => {
    for (const n of all) {
        it(`${n.id}: 可达状态上极限基本列严格递增且恒小于原式`, () => {
            const seen = new Set<string>();
            const queue: any[] = [];
            const add = (e: any) => {
                if (e === 'Limit') return;
                const k = JSON.stringify(e);
                if (!seen.has(k) && seen.size < 45) { seen.add(k); queue.push(e); }
            };
            n.init().forEach(add);
            for (let i = 0; i < 8; i++) add(n.FS('Limit', i));
            for (let qi = 0; qi < queue.length && qi < 45; qi++) {
                const e = queue[qi];
                const lim = n.is_limit(e);
                const vals = Array.from({ length: 5 }, (_, i) => n.FS(e, i));
                if (lim) {
                    for (let i = 0; i < vals.length; i++) {
                        expect(n.compare(vals[i], e), `${n.id} ${JSON.stringify(e)} i=${i}`).toBeLessThan(0);
                        if (i > 0) expect(n.compare(vals[i], vals[i - 1]), `${n.id} ${JSON.stringify(e)} i=${i}`).toBeGreaterThan(0);
                    }
                } else if (n.compare(vals[0], e) < 0) {
                    expect(n.compare(vals[0], e), `${n.id} 后继 ${JSON.stringify(e)}`).toBeLessThan(0);
                    add(vals[0]);
                }
                if (vals[0] !== 'Limit') add(vals[0]);
            }
        });
    }

    it('pPMPN 首列序: (0)(1)(,2,,2\',2,,2) 不再常值化', () => {
        const e = resolve_display(ppmpnForwardNotation.display).from_display!("(0)(1)(,2,,2',2,,2)");
        expect(ppmpnForwardNotation.is_limit(e)).toBe(true);
        const seq = Array.from({ length: 5 }, (_, i) => ppmpnForwardNotation.FS(e, i));
        for (let i = 0; i < seq.length; i++) {
            expect(ppmpnForwardNotation.compare(seq[i], e)).toBeLessThan(0);
            if (i > 0) expect(ppmpnForwardNotation.compare(seq[i], seq[i - 1])).toBeGreaterThan(0);
        }
        const plain = resolve_display(ppmpnForwardNotation.display).plain;
        expect(new Set(seq.map((x) => plain(x))).size).toBeGreaterThan(1);
    });

    it('hPMPN: (0)(,1,,1)(,2,,2\'1) 从低位极限位展开', () => {
        const e = resolve_display(HPM.display).from_display!("(0)(,1,,1)(,2,,2'1)");
        expect(HPM.is_limit(e)).toBe(true);
        const seq = Array.from({ length: 5 }, (_, i) => HPM.FS(e, i));
        for (let i = 0; i < seq.length; i++) {
            expect(HPM.compare(seq[i], e)).toBeLessThan(0);
            if (i > 0) expect(HPM.compare(seq[i], seq[i - 1])).toBeGreaterThan(0);
        }
        expect(new Set(seq.map((x) => resolve_display(HPM.display).plain(x))).size).toBeGreaterThan(1);
    });
});

describe('点击展开时收编已在下一项的前驱', () => {
    const succNotation: NotationDefinition<number> = {
        id: 'succ-adopt-test', name: 't', display: (n) => '' + n,
        is_limit: () => false, compare: (a, b) => a - b,
        FS: (n) => (n > 0 ? n - 1 : 0), init: () => [3, 2, 1],
    };

    it('后继已在下一项时挪作首子，先根序列不变', () => {
        const root = init_dataset(succNotation);
        const n2 = root.children[1];
        const created = expand_item(n2, succNotation, 'FS');
        expect(created).toBe(n2.children[0]);
        expect(n2.children.map((c) => c.expr)).toEqual([1]);
        expect(root.children.map((c) => c.expr)).toEqual([3, 2]);
        expect(find_next(n2)?.expr).toBe(1);
        expect(find_next(n2.children[0])).toBeUndefined();
    });

    it('FOSnn 20240224 点击极限与非极限项均能继续展开', () => {
        const root = init_dataset(FOSnn_20240224);
        const lim = root.children[0];
        expand_item(lim, FOSnn_20240224, 'FS', 0);
        expect(lim.children.length).toBeGreaterThan(0);
        expect(resolve_display(FOSnn_20240224.display).plain(lim.children[0].expr)).toBe('(1)');
        const before = preorder_nodes(root).length;
        const target = lim.children[0];
        const created = expand_item(target, FOSnn_20240224, 'FS', 0);
        expect(created).toBeTruthy();
        expect(preorder_nodes(root).length).toBeGreaterThan(before);
        const seq = preorder_nodes(root).map((n) => n.expr);
        for (let i = 0; i + 1 < seq.length; i++) {
            expect(FOSnn_20240224.compare(seq[i], seq[i + 1])).toBeGreaterThan(0);
        }
    });
});

function preorder_nodes(root: any): any[] {
    const out: any[] = [];
    const walk = (node: any) => {
        if (node.expr !== null) out.push(node);
        for (const child of node.children) walk(child);
    };
    walk(root);
    return out;
}

describe('点击已有子节点的非叶子节点时保持先根严格递减', () => {
    it('FOS729 的末子非叶子节点再展开时作为首子插入，不追加到子树之后', () => {
        const root = init_dataset(FOS729);
        const lim = root.children[0];

        expand_item(lim, FOS729, 'FS', 0);
        const top = lim.children[0];
        expand_item(top, FOS729, 'FS', 1);
        const one = lim.children[1];
        expand_item(one, FOS729, 'FS', 0);
        expand_item(top, FOS729, 'FS', 1);

        expect(top.parent).toBe(lim);
        expect(lim.children[lim.children.length - 1]).toBe(top);
        expect(top.children.length).toBeGreaterThan(0);

        const created = expand_item(top, FOS729, 'FS', 0);
        expect(created?.parent).toBe(top);
        expect(lim.children).toEqual([top]);

        const seq = preorder_nodes(root).map((n) => n.expr);
        for (let i = 0; i + 1 < seq.length; i++) {
            expect(FOS729.compare(seq[i], seq[i + 1])).toBeGreaterThan(0);
        }
    });

    it('全部 21 个记号交替 tier 展开 15 轮后先根序列仍严格递减', () => {
        for (const n of all) {
            const root = init_dataset(n);
            for (let round = 0; round < 15; round++) {
                const nodes = preorder_nodes(root);
                const seq = nodes.map((x) => x.expr);
                for (let i = 0; i + 1 < seq.length; i++) {
                    expect(n.compare(seq[i], seq[i + 1]), `${n.id} round ${round} index ${i}`).toBeGreaterThan(0);
                }
                let progressed = false;
                for (let idx = nodes.length - 1; idx >= 0; idx--) {
                    const node = nodes[idx];
                    if (!node.parent) continue;
                    if (expand_item(node, n, 'FS', round % 2 ? 1 : 0)) {
                        progressed = true;
                        break;
                    }
                }
                if (!progressed) break;
            }
        }
    });
});
