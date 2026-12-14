import { describe, expect, it } from 'vitest';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { comparisonContext } from '../src/tour/comparison';
import { routeFacts } from '../src/tour/families/route';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';

const nodes: NodeItem[] = Array.from('abcde', (id, _nid) => ({ id, name: id, _nid }));
// No supplied link IDs. After filtering, the original row references still
// identify the lighter of the two a-b links in the shortest path.
const links: LinkItem[] = ['ab', 'ab', 'bc', 'ad', 'dc', 'bd', 'ca', 'de'].map(([origin, dest], i) => ({
    origin,
    dest,
    weight: i === 0 ? 5 : 1,
}));
const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'c'] };
const path: TourSelection = { kind: 'path', nodeIds: ['a', 'b', 'c'] };
const groups: TourSelection = { kind: 'two-subgraphs', groups: { a: ['a', 'b', 'c'], b: ['d'] } };
const directed = standaloneView(nodes, links, true);
const undirected = standaloneView(nodes, links, false);

describe('gray links for the current tour slide', () => {
    it('keeps the difference between a preview, an isolated group and a local multigraph', () => {
        expect(comparisonContext('subgraph-selection', directed, groups)).toBeUndefined();
        expect(comparisonContext('link-weight-outlier-top-b', directed, groups)).toEqual([]);
        const page = resolveDefinition('path-node-b-next-link')!.evaluate(directed, { ids: path.nodeIds });
        expect(page.scene.emphasis.edges).toEqual(['b->c#2']);
        for (const ids of [
            comparisonContext('link-weight-outlier-top-a', directed, groups),
            routeFacts(directed, path.nodeIds).contextEdgeIds,
            page.scene.contextEdges,
        ]) {
            expect(ids).toEqual(['a->b#0', 'a->b#1', 'b->c#2', 'c->a#6']);
            expect(directed.edgeById.get(ids![0])).toBe(links[0]);
            expect(directed.edgeById.get(ids![1])).toBe(links[1]);
        }
    });

    it('respects the direction on a direct slide even if the reverse edge exists', () => {
        expect(comparisonContext('direct-connection', directed, pair)).toEqual([]);
        expect(comparisonContext('direct-connection', undirected, pair)).toEqual(['c->a#6']);
    });

    it('retains other shortest paths for comparison without extra parallel or unrelated edges', () => {
        const shortest = ['a->b#1', 'b->c#2', 'a->d#3', 'd->c#4'];
        expect(comparisonContext('shortest-path-summary', directed, pair)).toEqual(shortest);
        expect(comparisonContext('alternative-path-1', directed, pair)).toEqual(shortest);
        expect(comparisonContext('alternative-path-2', directed, pair)).toEqual([
            'a->b#1',
            'b->c#2',
            'd->c#4',
            'b->d#5',
        ]);
    });
});
