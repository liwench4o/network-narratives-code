import { describe, expect, it } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { pairEligibility } from '../src/more-about';
import { getPairAnalysis, getPathLinks } from '../src/path-metrics';
import { pairCaption, pairEligible, pairFacts } from '../src/tour/families/pair';
import { createTourSession } from '../src/tour/session';
import { flows, locations } from './helpers/commuters';
import { trackEdgeReads } from './helpers/edge-reads';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id, _nid }));
const edges: LinkItem[] = [
    { origin: 'a', dest: 'd', type: 'omit', weight: 3 },
    { origin: 'a', dest: 'b', type: 'keep', weight: 7 },
    { origin: 'a', dest: 'b', type: 'keep', weight: 4 },
    { origin: 'b', dest: 'd', type: 'keep', weight: 1 },
    { origin: 'b', dest: 'c', type: 'keep', weight: 2 },
    { origin: 'c', dest: 'd', type: 'keep', weight: -10 },
];

describe('one analysis per ordered pair', () => {
    it('shares the view index and weight reader across pair facts, captions and swapped endpoints', () => {
        const weights = new Map<LinkItem, number>();
        const source = [
            ...edges,
            { origin: 'a', dest: 'a', weight: 2 },
            { origin: 'd', dest: 'a', weight: 9 },
            { origin: 'd', dest: 'b', weight: 5 },
        ].map((row) => ({
            ...row,
            get weight() {
                weights.set(row, (weights.get(row) ?? 0) + 1);
                return row.weight;
            },
        }));
        const { graph, reads } = trackEdgeReads(source, 4);
        const view = createTourSession(nodes, graph, true).view({ kind: 'visible', types: [] });
        const initialReads = reads();
        const pair = pairFacts(view, 'a', 'd');
        expect(pair.source).toMatchObject({ degree: 6, incoming: 2, outgoing: 4, hasLoop: true, tied: false, rank: 1 });
        expect(pair.target).toMatchObject({ degree: 5, incoming: 3, outgoing: 2, hasLoop: false, tied: true, rank: 2 });
        expect(pair.common).toEqual(['b']);
        expect(pair.commonLinks.map(view.idOf)).toEqual(['a->b#1', 'a->b#2', 'b->d#3', 'd->b#8']);
        expect(pair.direct[0]).toBe(source[0]);
        expect(weights.size).toBe(0);
        expect(pairCaption('direct-connection', view, { ids: ['a', 'd'] })).toContain('weight is 3');
        expect(pair.route()?.links[0]).toBe(source[0]);
        expect(pair.route(1)?.links[0]).toBe(source[2]);
        const reverse = pairFacts(view, 'd', 'a');
        expect(reverse.source).toEqual(pair.target);
        expect(reverse.direct[0]).toBe(source[7]);
        expect(reverse.commonLinks).toEqual(pair.commonLinks);
        expect(reverse.union.edgeIds).toEqual(['d->a#7']);
        expect(reads()).toBe(initialReads);
        expect(new Set(weights.values())).toEqual(new Set([1]));
    });

    it('builds one lazy index for raw pair callers including degree, neighborhoods and search', () => {
        const { graph, reads } = trackEdgeReads(edges, 4);
        const pair = getPairAnalysis(nodes, graph, 'a', 'd', false);
        expect(reads()).toBe(0);
        expect(pair.common).toEqual(['b']);
        expect(pair.commonLinks).toEqual(edges.slice(1, 4));
        expect(pair.target.degree).toBe(3);
        expect(pair.direct).toEqual([edges[0]]);
        expect(pair.count).toBe(1);
        expect(getPairAnalysis(nodes, graph, 'd', 'a', false).source).toEqual(pair.target);
        expect(reads()).toBe(1);
    });

    it('preserves distinct rows even if a raw caller repeats an explicit event ID', () => {
        // A validated session rejects duplicate IDs, while the standalone helpers accept raw rows.
        const rows = [edges[2], edges[3]].map((edge) => ({ ...edge, id: 'same' }));
        const pair = getPairAnalysis(nodes, rows, 'a', 'd', true);
        expect(pair.route()?.path).toMatchObject({ edgeIds: ['same', 'same'], totalWeight: 5 });
        expect(pair.route()?.links[0]).toBe(rows[0]);
        expect(pair.route()?.links[1]).toBe(rows[1]);
        expect(pair.commonLinks).toEqual(rows);
    });

    it('reuses the search index when swapping A and B, with separate distances and spur bans', () => {
        const { graph, reads } = trackEdgeReads([...edges.slice(1), { origin: 'd', dest: 'a', weight: 9 }], 0);
        const forward = getPairAnalysis(nodes, graph, 'a', 'd', true);
        expect(forward.paths.map((path) => path.hopCount)).toEqual([2, 3]);
        expect(forward.union.hopCount).toBe(2);
        const reverse = getPairAnalysis(nodes, graph, 'd', 'a', true);
        expect(reverse.union.hopCount).toBe(1);
        expect(reverse.paths.map((path) => path.totalWeight)).toEqual([9]);
        expect(reads()).toBe(1);
        expect(getPairAnalysis(nodes, graph, 'a', 'd', false).paths[0].hopCount).toBe(1);
        expect(getPairAnalysis(nodes, graph, 'a', 'd', true).paths[0].hopCount).toBe(2);
        expect(reads()).toBe(2);
        const subset = nodes.filter((node) => node.id !== 'b');
        expect(getPairAnalysis(subset, graph, 'a', 'd', true).count).toBe(0);
        expect(reads()).toBe(3);
    });

    it.each(['union', 'paths'] as const)('builds the index only once when %s comes first', (first) => {
        const { graph, reads } = trackEdgeReads(edges.slice(1), 0);
        const facts = getPairAnalysis(nodes, graph, 'a', 'd', true);
        expect(reads()).toBe(0);
        expect(facts[first]).toBeDefined();
        expect(facts.paths.map((path) => path.nodeIds)).toEqual([
            ['a', 'b', 'd'],
            ['a', 'b', 'c', 'd'],
        ]);
        expect(facts.union).toMatchObject({ count: 1, hopCount: 2 });
        expect(reads()).toBe(1);
        expect(pairEligibility(nodes, graph, ['a', 'd'], true)('shortest-path-minimum-weight')).toBe(true);
        expect(facts.route()?.weights.minimum).toBe(edges[3]);
        expect(facts.route(1)?.weights.minimum).toBe(edges[5]);
        expect(facts.route(2)).toBeUndefined();
        expect(reads()).toBe(1);
    });
});

it('uses original fallback IDs for filtered routes, the union and every direct event', () => {
    const view = createTourSession(nodes, edges, true).view({ kind: 'visible', types: ['keep'] });
    const facts = getPairAnalysis(view.nodes, view.edges, 'a', 'd', true);
    expect(facts.paths[0].edgeIds).toEqual(['a->b#2', 'b->d#3']);
    expect(facts.paths[1].edgeIds).toEqual(['a->b#2', 'b->c#4', 'c->d#5']);
    expect(facts.union.edgeIds).toEqual(['a->b#2', 'b->d#3']);
    expect(facts.route()?.links[0]).toBe(edges[2]);
    expect(getPathLinks(view.edges, facts.paths[0], true)).toEqual([edges[2], edges[3]]);
    expect(getPairAnalysis(view.nodes, view.edges, 'a', 'b', true).direct.map(view.idOf)).toEqual(['a->b#1', 'a->b#2']);
});

it('shares all five equal-hop branches across tours while limiting displayed paths to four', () => {
    const view = createTourSession(locations, flows, true).view({ kind: 'visible', types: [] });
    const compare = { ids: ['0005', '0363'], tourName: 'two-nodes-comparison', hasGeography: true };
    const routes = { ...compare, tourName: 'possible-paths-between-two-nodes' };
    const facts = pairFacts(view, '0005', '0363');
    expect(facts).toBe(getPairAnalysis(locations, flows, '0005', '0363', true));
    expect(facts.union).toMatchObject({ count: 5, hopCount: 2 });
    expect(facts.union.edgeIds).toHaveLength(10);
    expect(facts.paths).toHaveLength(4);
    expect(facts.route()?.path.edgeIds).toHaveLength(2);
    expect(pairCaption('direct-connection', view, compare)).toContain('km apart');
    expect(pairCaption('direct-connection', view, routes)).toBe('There is no direct link from Bedum to Amsterdam.');
    expect(pairEligible('shortest-path-count', view, routes)).toBe(true);
    expect(pairFacts(view, '0005', '0363')).toBe(facts);
    const reverse = pairFacts(view, '0363', '0005');
    expect(reverse.paths[0].totalWeight).toBe(900);
    expect(reverse.route()?.weights.minimum).toBe(flows[1340]);
    expect(reverse.route()).toBe(reverse.route());
});

it('keeps empty shared neighbors on the comparison page and allows partial previews', () => {
    const view = createTourSession(nodes, edges.slice(0, 1), true).view({ kind: 'visible', types: [] });
    const query = { ids: ['a', 'd'], tourName: 'two-nodes-comparison' };
    expect(pairEligible('pair-selection', view, { ids: ['a'] })).toBe(true);
    expect(pairEligible('direct-connection', view, { ids: ['a'] })).toBe(false);
    expect(pairEligible('common-neighbors', view, query)).toBe(true);
    expect(pairEligible('common-neighbors', view, { ...query, tourName: 'possible-paths-between-two-nodes' })).toBe(
        false,
    );
    expect(pairCaption('common-neighbors', view, query)).toBe('a and d have no common neighbors.');
});

it('retains one minimum link for a tie and suppresses it for unmeasured legs', () => {
    const graph = [
        { id: 'z', origin: 'a', dest: 'b', weight: 2 },
        { id: 'a', origin: 'b', dest: 'c', weight: 2 },
        { id: 'd', origin: 'c', dest: 'd', weight: 4 },
    ];
    const query = { ids: ['a', 'd'] };
    const slide = 'shortest-path-minimum-weight';
    const view = createTourSession(nodes, graph, true).view({ kind: 'visible', types: [] });
    expect(pairEligible(slide, view, query)).toBe(true);
    expect(pairFacts(view, 'a', 'd').route()?.weights.minimum).toBe(graph[1]);
    expect(pairCaption(slide, view, query)).toContain('from b to c is one of 2 links tied');
    const missing = createTourSession(nodes, [graph[0], graph[1], { ...graph[2], weight: NaN }], true).view({
        kind: 'visible',
        types: [],
    });
    expect(pairEligible(slide, missing, query)).toBe(false);
    expect(pairFacts(missing, 'a', 'd').route()?.weights.minimum).toBeUndefined();
    expect(pairCaption(slide, missing, query)).toBe('No path weight is available.');
});
