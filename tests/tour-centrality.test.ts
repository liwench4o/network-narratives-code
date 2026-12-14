import { afterEach, describe, expect, it, vi } from 'vitest';
import { marieNetwork } from './helpers/marie-data';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { closenessDefinition, closenessRows } from '../src/tour/families/centrality';
import type { GraphView } from '../src/tour/graph-view';
import { createTourSession } from '../src/tour/session';

const centrality = require('ngraph.centrality');
const all = { kind: 'visible', types: [] } as const;
const nodes = ['2', '10', '30'].map((id, _nid) => ({ id, _nid, name: id }));
const cycle = nodes.map(({ id }, i) => ({ origin: id, dest: nodes[(i + 1) % nodes.length].id, weight: 1 }));

function resolvedPage(view: GraphView, position: number) {
    const page = closenessDefinition(position);
    const result = page.resolve(view);
    if (result.kind !== 'ready') throw new Error(result.reason);
    const { fact } = result;
    return { row: fact.row, caption: page.caption(fact), scene: page.scene(fact) };
}

afterEach(() => vi.restoreAllMocks());

describe('ranked closeness pages', () => {
    it('checks eligibility without scoring and shares one string-ID-sorted ranking across positions', () => {
        const trace = vi.spyOn(centrality, 'closeness');
        const view = createTourSession(nodes, cycle, true).view(all);
        const positions = [1, 2, 3];
        expect(positions.every((position) => closenessDefinition(position).eligible(view))).toBe(true);
        expect(trace).not.toHaveBeenCalled();

        const sort = vi.spyOn(Array.prototype, 'sort');
        const pages = positions.map((position) => resolvedPage(view, position));
        const rows = closenessRows(view);
        const sortCount = sort.mock.calls.length;
        sort.mockRestore();
        expect(sortCount).toBe(1);
        expect(trace).toHaveBeenCalledTimes(1);
        expect(rows.map((row) => row.id)).toEqual(['10', '2', '30']);
        for (const [i, { row, caption }] of pages.entries()) {
            expect(row).toBe(rows[i]);
            expect(row).toMatchObject({ score: 2 / 3, position: i + 1, rank: 1, tieCount: 3 });
            expect(caption).toContain(`${row.id} has the highest closeness centrality (0.67)`);
            expect(caption).toMatch(/3 nodes.*tie/i);
            expect(caption).not.toMatch(/2nd|3rd/);
        }
        expect(closenessRows(view)).toBe(rows);
    });

    it('mentions filters only when they actually narrow the graph', () => {
        const session = createTourSession(
            nodes,
            cycle.map((edge, i) => ({ ...edge, time: new Date(i) })),
            true,
        );
        const whole = session.view({ ...all, range: [0, 2] });
        const part = session.view({ ...all, range: [0, 1] });
        expect(resolvedPage(whole, 1).caption).not.toContain('current filters');
        expect(resolvedPage(part, 1).caption).toContain('current filters');
    });

    it('ranks by raw scores and supports later positions in legacy captions', () => {
        const chain = Array.from({ length: 23 }, (_, _nid) => ({ id: String(_nid), _nid, name: String(_nid) }));
        const links = chain.slice(1).map(({ id }, i) => ({ origin: chain[i].id, dest: id, weight: 1 }));
        const path = createTourSession(chain, links, true).view(all);
        const rows = closenessRows(path);
        // Both appear as 0.09 in a caption, despite different mean distances.
        expect(rows[20]).toMatchObject({ id: '1', score: 2 / 22, rank: 21, tieCount: 1 });
        expect(rows[21]).toMatchObject({ id: '0', score: 2 / 23, rank: 22, tieCount: 1 });
        expect(resolvedPage(path, 21).caption).toContain('1 has the 21st highest closeness centrality (0.09)');
    });

    it('skips places after ties and keeps a zero score', () => {
        const incoming = ['2', '30'].map((origin) => ({ origin, dest: '10', weight: 1 }));
        const view = createTourSession(nodes, incoming, true).view(all);
        const { row, caption } = resolvedPage(view, 3);
        expect(row).toMatchObject({ rank: 3, tieCount: 1, score: 0 });
        expect(caption).toContain('10 has the 3rd highest closeness centrality (0.00)');
    });

    it('keeps each incident event once and puts the winner first in both focus and framing', () => {
        const view = createTourSession(
            nodes,
            [
                { id: 'a', origin: '2', dest: '10', weight: 100 },
                { origin: '2', dest: '10', weight: 1 },
                { id: 'loop', origin: '10', dest: '10', weight: 2 },
                { id: 'b', origin: '10', dest: '30', weight: 4 },
                { id: 'other', origin: '30', dest: '30', weight: 5 },
            ],
            false,
        ).view(all);
        const { scene, caption } = resolvedPage(view, 1);
        const evidence = { nodes: ['10', '2', '30'], edges: ['a', '2->10#1', 'loop', 'b'] };
        expect(scene).toEqual({
            background: 'unit',
            focus: evidence,
            subject: evidence,
            emphasis: { nodes: ['10'], edges: [] },
            marks: [{ ...evidence, key: expect.any(String), role: 'metric' }],
            picking: 'marks',
        });
        expect(caption).not.toMatch(/directed links|weight|tie/i);
        expect(resolvedPage(view, 3).caption).toContain('30 has the 2nd highest closeness centrality (0.67)');
    });

    it('selects Charles Pocquelin among the 26 tied leaders in the Marie Boucher CSV', () => {
        const dataset = toVistorianDataSet(marieNetwork());
        const view = createTourSession(convertVistorianNodeData(dataset), convertVistorianLinkData(dataset), true).view(
            all,
        );
        const { row, caption, scene } = resolvedPage(view, 1);
        expect(row).toEqual({ id: '103', score: 1, rank: 1, position: 1, tieCount: 26 });
        expect(caption).toContain('Charles Pocquelin has the highest closeness centrality (1.00)');
        expect(caption).toMatch(/26 nodes.*tie/i);
        expect(caption).toContain('directed links');
        expect(caption).not.toContain('weight');
        expect(scene.emphasis.nodes).toEqual(['103']);
    });

    it('excludes isolated nodes and returns an unavailable reason before running the algorithm', () => {
        const trace = vi.spyOn(centrality, 'closeness');
        const session = createTourSession(nodes, [cycle[0]], true);
        const pair = session.view(all);
        const empty = session.view({ ...all, types: ['missing'] });
        expect(closenessDefinition(2).eligible(pair)).toBe(true);
        for (const [view, position] of [
            [pair, 3],
            [empty, 1],
            [pair, 0],
        ] as const) {
            const page = closenessDefinition(position);
            expect(page.eligible(view)).toBe(false);
            expect(page.resolve(view)).toEqual({
                kind: 'unavailable',
                reason: 'No node is available at this closeness centrality rank.',
            });
        }
        expect(trace).not.toHaveBeenCalled();
        expect(closenessRows(empty)).toEqual([]);
        expect(closenessRows(pair).map((row) => row.id)).toEqual(['2', '10']);
    });
});
