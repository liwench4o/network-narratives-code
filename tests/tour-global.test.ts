import { describe, expect, it } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { connectivity, nodeFacts, rankedNodes, rankOf } from '../src/tour/families/connectivity';
import { geography } from '../src/tour/families/geography';
import { medianFact, rankedEdges, weights } from '../src/tour/families/weights';
import { createTourSession } from '../src/tour/session';

const nodes = ['b', 'a', 'c', 'd'].map((id, _nid) => ({ id, name: id.toUpperCase(), _nid }));
const links = [
    { id: 'heavy', origin: 'a', dest: 'b', weight: 6, type: 'letter' },
    { id: 'light', origin: 'a', dest: 'b', weight: 2, type: 'trade' },
    { id: 'loop', origin: 'b', dest: 'b', weight: 1, type: 'trade' },
];
const visible = { kind: 'visible', types: [] } as const;
const query = { ids: [] };
const scoped = (edges: LinkItem[]) => createTourSession(nodes, edges, true).view(visible);

describe('overall connectivity', () => {
    it('counts a loop once as an event or pair, twice as degree, and never as a neighbor', () => {
        const view = scoped(links);
        const facts = nodeFacts(view, 'b');
        expect(facts).toMatchObject({
            incidentEvents: 3,
            totalDegree: 4,
            uniquePairs: 2,
            distinctNeighbors: 1,
            incomingWeight: 9,
            outgoingWeight: 1,
            incidentWeight: 9,
            netWeight: 8,
        });
        const rows = rankedNodes(view, 'totalDegree');
        expect(rows[0]).toBe(facts);
        expect(rankedNodes(view, 'totalDegree')).toBe(rows);
    });

    it('keeps zero-degree outliers on an isolated graph and treats tied positions as one rank', () => {
        const view = scoped([]);
        const rows = rankedNodes(view, 'totalDegree');
        expect(rankOf(rows, 'totalDegree', 0)).toEqual({ rank: 1, tieCount: 4 });
        expect(connectivity.resolve('node-degree-outlier-top', view, query).scene.emphasis.nodes).toEqual(['b']);
        expect(connectivity.eligible!('node-degree-outlier-bottom', view, query)).toBe(true);
    });

    it('uses the view policy and the visible event IDs for ties and empty intersections', () => {
        const session = createTourSession(nodes, links, true, {
            connectivity: 'incidentEvents',
            density: 'unorderedPairs',
            clustering: 'events',
        });
        const first = session.view({ kind: 'visible', types: ['letter'] });
        const page = connectivity.resolve('most-connected-node', first, query);
        expect(page.caption).toMatch(/B .*with 1 link\..*2 nodes are tied/);
        expect(page.scene.focus).toMatchObject({ edges: ['heavy'] });
        expect(page.scene.emphasis.nodes).toEqual(['b']);
        const next = connectivity.resolve('most-connected-node-2', first, query);
        expect(next.scene.emphasis.nodes).toEqual(['a']);
        const empty = session.view({ kind: 'visible', types: ['other'] });
        expect(connectivity.resolve('most-connected-node', empty, query)).toMatchObject({
            kind: 'unavailable',
            scene: { focus: 'neutral', emphasis: { nodes: [], edges: [] } },
        });
    });

    it('counts distinct pairs including reciprocal edges once for flows', () => {
        const session = createTourSession(
            nodes,
            [
                links[0],
                links[1],
                { ...links[0], id: 'ba', origin: 'b', dest: 'a' },
                { id: 'bc', origin: 'b', dest: 'c', weight: 2 },
                { id: 'cd', origin: 'c', dest: 'd', weight: 2 },
            ],
            true,
            { connectivity: 'uniquePairs', density: 'orderedPairs', clustering: 'flow' },
        );
        const page = connectivity.resolve('most-connected-node-2', session.view(visible), query);
        expect(page.scene.emphasis.nodes).toEqual(['c']);
        expect(page.caption).toContain('1 incoming and 1 outgoing');
    });
});

describe('overall weights', () => {
    const sample = (values: number[]) => values.map((weight, i) => ({ id: String(i), origin: 'a', dest: 'b', weight }));

    it('keeps both original middle observations and ignores nonfinite or blank weights', () => {
        const rows = sample([1, 9, 3, 5, NaN, Infinity, '' as unknown as number]);
        Object.freeze(rows);
        const view = scoped(rows);
        expect(medianFact(view)).toEqual({ value: 4, edgeIds: ['2', '3'] });
        const page = weights.resolve('median-link-weight', view, query);
        expect(page.scene.emphasis.edges).toEqual(['2', '3']);
        expect(page.scene.subject).toMatchObject({ edges: ['2', '3'] });
        expect(medianFact(scoped(sample([NaN])))).toBeUndefined();
        expect(weights.eligible!('weakest-link-2', scoped(sample([NaN, 1])), query)).toBe(false);
    });

    it('preserves input order for tied observations in both directions and caches by subset', () => {
        const view = scoped(sample([9, 1, 9, 1]));
        const ids = ['0', '2', '3'];
        expect(rankedEdges(view, 'desc', ids)).toBe(rankedEdges(view, 'desc', ids));
        expect(weights.resolve('strongest-link-2', view, query).scene.emphasis.edges).toEqual(['2']);
        expect(weights.resolve('weakest-link-2', view, query).scene.emphasis.edges).toEqual(['3']);
        expect(weights.resolve('strongest-link', view, query).scene.emphasis.nodes).toEqual(['a', 'b']);
    });

    it('orders high totals by first endpoint appearance and includes zero totals only in the low ranking', () => {
        const view = scoped([
            { id: 'ac', origin: 'a', dest: 'c', weight: 3 },
            { id: 'ab', origin: 'a', dest: 'b', weight: 3 },
        ]);
        expect(weights.resolve('node-most-incoming-link', view, query).scene.focus).toMatchObject({ edges: ['ac'] });
        expect(weights.eligible!('node-most-incoming-link-3', view, query)).toBe(false);
        expect(weights.resolve('node-least-incoming-link', view, query).scene.emphasis.nodes).toEqual(['a']);
        expect(weights.resolve('node-least-outgoing-link-3', view, query).scene.emphasis.nodes).toEqual(['d']);
    });

    it('retains the legacy highest-flow ranking independently of net gain', () => {
        const view = scoped([
            { id: 'ab', origin: 'a', dest: 'b', weight: 10 },
            { id: 'bc', origin: 'b', dest: 'c', weight: 9 },
        ]);
        expect(weights.resolve('largest-link-gain', view, query).scene.emphasis.nodes).toEqual(['b']);
        expect(weights.resolve('node-link-gain', view, query).scene.emphasis.nodes).toEqual(['b', 'c']);
        expect(weights.resolve('total-link-weight', view, query).scene.focus).toBe('neutral');
    });
});

it('only describes extents from complete valid coordinate pairs', () => {
    expect(geography.resolve('geographic-position', scoped(links), query).kind).toBe('unavailable');
    const view = createTourSession(
        [
            { ...nodes[0], lon: 6, lat: 52 },
            { ...nodes[1], lon: 4, lat: 51 },
            { ...nodes[2], lon: 1, lat: 92 },
            { ...nodes[3], lat: 0 },
        ],
        links,
        true,
    ).view(visible);
    expect(geography.resolve('geographic-position', view, query).caption).toMatch(/4\.00 .*6\.00 .*52\.00 .*51\.00/);
});
