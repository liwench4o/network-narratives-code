import { describe, expect, it } from 'vitest';
import { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { pairFocus } from '../src/tour/comparison-focus';
import { selectionHaloColors } from '../src/tour/focus';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import { routeFocus } from '../src/tour/route-focus';
import { TOUR_PALETTE } from '../src/tour-palette';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ _nid, id, name: id }));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 1 },
];
const directed = standaloneView(nodes, links, true);
const undirected = standaloneView(nodes, links, false);

describe('tour focus calculations', () => {
    it('returns exact shortest path nodes and links', () => {
        const selection: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'd'] };
        const focus = pairFocus('shortest-path-summary', directed, selection.nodeIds);
        expect(focus).toMatchObject({
            nodeIds: ['a', 'b', 'c', 'd'],
            linkIds: ['ab', 'bc', 'cd'],
            linkColors: { ab: '#cf9951', bc: '#cf9951', cd: '#cf9951' },
            linkMode: 'exact',
        });
        const page = resolveDefinition('shortest-path-summary')!.evaluate(directed, { ids: selection.nodeIds });
        expect(page.scene.focus).toEqual({ nodes: ['a', 'b', 'c', 'd'], edges: ['ab', 'bc', 'cd'] });
    });

    it.each(['a', 'unknown'])('keeps a single known endpoint when the second ID is %s', (second) => {
        expect(pairFocus('pair-selection', directed, ['a', second])).toMatchObject({
            nodeIds: ['a'],
            emphasizedNodeIds: ['a'],
            linkIds: [],
            nodeColors: { a: '#316da2' },
        });
    });

    it('keeps comparison endpoint colors above path context color', () => {
        const selection: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'd'] };
        expect(pairFocus('shortest-path-summary', directed, selection.nodeIds).nodeColors).toEqual({
            a: '#316da2',
            b: '#cf9951',
            c: '#cf9951',
            d: '#8f486c',
        });
    });

    it('uses A/B colors and exact cross-group links', () => {
        const selection: TourSelection = {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        };
        const page = resolveDefinition('inter-subgraph-strongest-link')!.evaluate(directed, {
            ids: [],
            groups: selection.groups,
        });
        expect(page.scene.focus).toEqual({ nodes: ['a', 'b', 'c', 'd'], edges: ['bc'] });
        expect(page.scene.paint).toMatchObject({
            linkMode: 'cross-group',
            nodeColors: { a: '#316da2', b: '#316da2', c: '#8f486c', d: '#8f486c' },
            linkColors: { bc: '#cf9951' },
        });
    });

    it('keeps endpoints when an alternative path is unavailable', () => {
        const selection: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'd'] };
        expect(pairFocus('alternative-path-3', directed, selection.nodeIds)).toMatchObject({
            nodeIds: ['a', 'd'],
            linkIds: [],
            linkMode: 'exact',
        });
    });

    it('emphasizes only the strongest link for a path metric slide', () => {
        const selection: TourSelection = { kind: 'path', nodeIds: ['a', 'b', 'c', 'd'] };
        expect(routeFocus('path-strongest-link', directed, selection.nodeIds)).toMatchObject({
            linkIds: ['ab', 'bc', 'cd'],
            emphasizedLinkIds: ['ab'],
            emphasizedNodeIds: ['a', 'b'],
        });
    });

    it('keeps a degree slide at focus width and reserves thick links for what a slide singles out', () => {
        const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['b', 'd'] };
        expect(pairFocus('node-a-degree', undirected, pair.nodeIds).emphasizedLinkIds).toEqual([]);
        expect(pairFocus('node-b-connectivity-ranking', undirected, pair.nodeIds).emphasizedLinkIds).toEqual([]);
        expect(pairFocus('shortest-path-summary', undirected, pair.nodeIds).emphasizedLinkIds).toEqual(['bc', 'cd']);
        const query = { ids: [], groups: { a: ['a', 'b'], b: ['c', 'd'] } };
        const emphasis = (id: string) => resolveDefinition(id)!.evaluate(undirected, query).scene.emphasis.edges;
        expect(emphasis('number-of-links-a')).toEqual([]);
        expect(emphasis('inter-subgraph-link-number')).toEqual([]);
        expect(emphasis('inter-subgraph-strongest-link')).toEqual(['bc']);
    });
});

describe('selection halos', () => {
    it('gives each comparison group its role halo', () => {
        const halos = selectionHaloColors({ kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c'] } });
        expect(halos).toEqual({
            a: TOUR_PALETTE.primaryHalo,
            b: TOUR_PALETTE.primaryHalo,
            c: TOUR_PALETTE.secondaryHalo,
        });
    });

    it('marks the two endpoints of a pair by role and ignores a repeated endpoint', () => {
        expect(selectionHaloColors({ kind: 'two-nodes', nodeIds: ['a', 'd'] })).toEqual({
            a: TOUR_PALETTE.primaryHalo,
            d: TOUR_PALETTE.secondaryHalo,
        });
        expect(selectionHaloColors({ kind: 'two-nodes', nodeIds: ['a', 'a'] })).toEqual({
            a: TOUR_PALETTE.primaryHalo,
        });
        expect(selectionHaloColors(undefined)).toEqual({});
        expect(selectionHaloColors({ kind: 'none', nodeIds: [] })).toEqual({});
    });
});
