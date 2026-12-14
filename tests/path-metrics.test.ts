import { describe, expect, it } from 'vitest';
import {
    countShortestPaths,
    findKShortestPaths,
    findShortestPath,
    findShortestPathUnion,
    getCommonNeighborLinks,
    getCommonNeighbors,
    getDirectLinks,
    getPairAnalysis,
    getPathLinks,
    resolveOrderedPath,
} from '../src/path-metrics';
import { LinkItem, NodeItem } from '../src/interfaces';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => ({ _nid, id, name: id }));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 9 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
    { id: 'ad', origin: 'a', dest: 'd', weight: 2 },
    { id: 'dc', origin: 'd', dest: 'c', weight: 2 },
    { id: 'ae', origin: 'a', dest: 'e', weight: 1 },
    { id: 'ec', origin: 'e', dest: 'c', weight: 8 },
    { id: 'bd', origin: 'b', dest: 'd', weight: 1 },
];

describe('path metrics', () => {
    it('reuses analysis for one ordered selection and invalidates it for new data or direction', () => {
        const pair = getPairAnalysis(nodes, links, 'a', 'c', true);
        expect(pair.common).toEqual(['b', 'd', 'e']);
        expect(pair.commonLinks.map((link) => link.id)).toEqual(['ab', 'bc', 'ad', 'dc', 'ae', 'ec']);
        expect(pair.direct).toEqual([]);
        expect(pair.paths[0].edgeIds).toEqual(['ad', 'dc']);
        expect(getPairAnalysis(nodes, links, 'a', 'c', true).paths).toBe(pair.paths);
        expect(getPairAnalysis(nodes, links, 'a', 'c', true).union).toBe(pair.union);
        expect(getPairAnalysis(nodes, links.slice(0, 2), 'a', 'c', true).count).toBe(1);
        expect(getPairAnalysis(nodes.slice(0, 2), links, 'a', 'c', true).paths).toEqual([]);
        expect(getPairAnalysis(nodes, links, 'c', 'a', true).count).toBe(0);
        expect(getPairAnalysis(nodes, links, 'c', 'a', false).count).toBe(3);
    });

    it('counts and highlights all shortest paths when only four representatives are shown', () => {
        const graph = [...nodes, { id: 's', name: 'start', _nid: 5 }, { id: 't', name: 'end', _nid: 6 }];
        const routes = nodes.flatMap(({ id }) => [
            { origin: 's', dest: id, id: 's' + id, weight: 1 },
            { origin: id, dest: 't', id: id + 't', weight: 1 },
        ]);
        const pair = getPairAnalysis(graph, routes, 's', 't', true);
        expect(pair.paths).toHaveLength(4);
        expect(pair.count).toBe(5);
        expect(pair.union.edgeIds).toHaveLength(10);
        expect(pair.union.edgeIds).toContain('et');
    });
    it('minimizes hops, then total weight, then node IDs', () => {
        const path = findShortestPath(nodes, links, 'a', 'c');
        expect(path).toMatchObject({
            nodeIds: ['a', 'd', 'c'],
            edgeIds: ['ad', 'dc'],
            hopCount: 2,
            totalWeight: 4,
            minimumWeight: 2,
            averageWeight: 2,
        });
    });

    it('returns deterministic loopless alternatives', () => {
        const paths = findKShortestPaths(nodes, links, 'a', 'c', 3);
        expect(paths.map((path) => path.nodeIds)).toEqual([
            ['a', 'd', 'c'],
            ['a', 'e', 'c'],
            ['a', 'b', 'c'],
        ]);
    });

    it('finds a longer undirected detour even when it starts like a shorter route', () => {
        const routes = getPairAnalysis(nodes, links, 'a', 'c', false).paths;
        expect(routes[3]?.nodeIds).toEqual(['a', 'd', 'b', 'c']);
        expect(routes[3]?.edgeIds).toEqual(['ad', 'bd', 'bc']);
    });

    it('supports directed traversal and common neighbors', () => {
        expect(findShortestPath(nodes, links, 'c', 'a', true)).toBeUndefined();
        expect(getCommonNeighbors(links, 'a', 'c')).toEqual(['b', 'd', 'e']);
    });

    it('counts all shortest node sequences without counting parallel links twice', () => {
        const parallel = [...links, { id: 'ad-cheap', origin: 'a', dest: 'd', weight: 1 }];
        expect(countShortestPaths(nodes, parallel, 'a', 'c')).toBe(3);
        expect(findShortestPath(nodes, parallel, 'a', 'c')?.edgeIds).toEqual(['ad-cheap', 'dc']);
        expect(getPathLinks(parallel, ['a', 'd', 'c']).map((link) => link.id)).toEqual(['ad-cheap', 'dc']);
        expect(getPathLinks(parallel, findShortestPath(nodes, parallel, 'a', 'c')!).map((link) => link.id)).toEqual([
            'ad-cheap',
            'dc',
        ]);
    });

    it('uses hop count before negative weights, then node-ID order for equal-weight ties', () => {
        const tieLinks: LinkItem[] = [
            { id: 'ab', origin: 'a', dest: 'b', weight: -20 },
            { id: 'bc', origin: 'b', dest: 'c', weight: 21 },
            { id: 'ad', origin: 'a', dest: 'd', weight: -10 },
            { id: 'dc', origin: 'd', dest: 'c', weight: 11 },
            { id: 'be', origin: 'b', dest: 'e', weight: -1000 },
            { id: 'ec', origin: 'e', dest: 'c', weight: -1000 },
        ];
        expect(findShortestPath(nodes, tieLinks, 'a', 'c', true)?.nodeIds).toEqual(['a', 'b', 'c']);
        expect(findKShortestPaths(nodes, tieLinks, 'a', 'c', 3, true).map((path) => path.nodeIds)).toEqual([
            ['a', 'b', 'c'],
            ['a', 'd', 'c'],
            ['a', 'b', 'e', 'c'],
        ]);
    });

    it('handles unknown, identical, and disconnected endpoints', () => {
        expect(countShortestPaths(nodes, links, 'missing', 'missing')).toBe(0);
        expect(findShortestPath(nodes, links, 'missing', 'missing')).toBeUndefined();
        expect(countShortestPaths(nodes, links, 'a', 'a')).toBe(1);
        expect(findShortestPath(nodes, links, 'a', 'a')).toMatchObject({ nodeIds: ['a'], hopCount: 0 });
        expect(countShortestPaths(nodes, links, 'c', 'a', true)).toBe(0);
        expect(getPathLinks(links, ['c', 'd', 'a']).map((link) => link.id)).toEqual(['dc', 'ad']);
        expect(getPathLinks(links, ['c', 'd', 'a'], true)).toEqual([]);
    });

    it('quickly rejects a dense disconnected component without enumerating its simple paths', () => {
        // Calling the new API first makes the RED run fail without invoking
        // the old exhaustive DFS on this deliberately pathological graph.
        expect(typeof countShortestPaths).toBe('function');
        const denseNodes = Array.from({ length: 41 }, (_, i) => ({ _nid: i, id: String(i), name: String(i) }));
        const denseLinks: LinkItem[] = [];
        for (let a = 0; a < 40; a += 1) {
            for (let b = a + 1; b < 40; b += 1) {
                denseLinks.push({ origin: String(a), dest: String(b), weight: 1 });
            }
        }
        expect(findShortestPath(denseNodes, denseLinks, '0', '40')).toBeUndefined();
        expect(findKShortestPaths(denseNodes, denseLinks, '0', '40', 4)).toEqual([]);
        expect(countShortestPaths(denseNodes, denseLinks, '0', '40')).toBe(0);
    }, 1000);

    it('ignores self-loops when selecting a loopless shortest path', () => {
        const withLoop: LinkItem[] = [
            { id: 'aa', origin: 'a', dest: 'a', weight: -100 },
            { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
            { id: 'bc', origin: 'b', dest: 'c', weight: 2 },
        ];
        expect(findShortestPath(nodes, withLoop, 'a', 'c')?.nodeIds).toEqual(['a', 'b', 'c']);
        expect(findKShortestPaths(nodes, withLoop, 'a', 'c', 4).map((path) => path.nodeIds)).toEqual([['a', 'b', 'c']]);
        expect(findShortestPath(nodes, withLoop, 'a', 'a')).toMatchObject({ nodeIds: ['a'], edgeIds: [] });
    });

    it('coerces string weights and treats NaN and infinity as zero', () => {
        const weighted = [
            { id: 'ab', origin: 'a', dest: 'b', weight: '3' },
            { id: 'bc', origin: 'b', dest: 'c', weight: Number.NaN },
            { id: 'ad', origin: 'a', dest: 'd', weight: Number.POSITIVE_INFINITY },
            { id: 'dc', origin: 'd', dest: 'c', weight: 1 },
        ] as unknown as LinkItem[];
        expect(findShortestPath(nodes, weighted, 'a', 'c')?.totalWeight).toBe(1);
        expect(findShortestPath(nodes, weighted, 'a', 'c')?.edgeIds).toEqual(['ad', 'dc']);
    });

    it('uses deterministic node and edge IDs for equal-score alternatives', () => {
        const tied = [
            { id: 'ad', origin: 'a', dest: 'd', weight: 1 },
            { id: 'dc', origin: 'd', dest: 'c', weight: 1 },
            { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
            { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
            { id: 'ab-late', origin: 'a', dest: 'b', weight: 1 },
        ];
        expect(findShortestPath(nodes, tied, 'a', 'c')?.nodeIds).toEqual(['a', 'b', 'c']);
        expect(findShortestPath(nodes, tied, 'a', 'c')?.edgeIds).toEqual(['ab', 'bc']);
        expect(findKShortestPaths(nodes, tied, 'a', 'c', 3).map((path) => path.nodeIds)).toEqual([
            ['a', 'b', 'c'],
            ['a', 'd', 'c'],
        ]);
    });

    it('honours K boundaries and isolated endpoints', () => {
        expect(findKShortestPaths(nodes, links, 'a', 'c', 0)).toEqual([]);
        expect(findKShortestPaths(nodes, links, 'a', 'c', -2)).toEqual([]);
        expect(findKShortestPaths(nodes, links, 'a', 'c', 1)).toHaveLength(1);
        expect(findKShortestPaths(nodes, links, 'a', 'a', 20)).toHaveLength(1);
        expect(findKShortestPaths(nodes, links, 'e', 'd', 1)).toHaveLength(1);
        expect(findKShortestPaths(nodes, links, 'd', 'e', 1)).toHaveLength(1);
        const isolatedNodes = [...nodes, { _nid: 5, id: 'isolated', name: 'isolated' }];
        expect(findKShortestPaths(isolatedNodes, links, 'isolated', 'd', 20)).toEqual([]);
        expect(countShortestPaths(isolatedNodes, links, 'isolated', 'd')).toBe(0);
        expect(findKShortestPaths(nodes, links, 'e', 'missing', 20)).toEqual([]);
        expect(countShortestPaths(nodes, links, 'e', 'd')).toBe(2);
    });

    it('returns every equal-hop shortest branch as one deterministic node and edge union', () => {
        const branchingNodes: NodeItem[] = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ _nid, id, name: id }));
        const branchingLinks: LinkItem[] = [
            { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
            { id: 'ac', origin: 'a', dest: 'c', weight: 1 },
            { id: 'bd', origin: 'b', dest: 'd', weight: 1 },
            { id: 'cd', origin: 'c', dest: 'd', weight: 1 },
            { id: 'ab-heavy', origin: 'a', dest: 'b', weight: 4 },
        ];

        expect(findShortestPathUnion(branchingNodes, branchingLinks, 'a', 'd')).toEqual({
            count: 2,
            hopCount: 2,
            nodeIds: ['a', 'b', 'c', 'd'],
            edgeIds: ['ab', 'ac', 'bd', 'cd'],
        });
    });

    it('resolves an ordered path to canonical parallel links and honors direction', () => {
        const pathLinks: LinkItem[] = [
            { id: 'ab-heavy', origin: 'a', dest: 'b', weight: 9 },
            { id: 'ab-light', origin: 'a', dest: 'b', weight: 1 },
            { id: 'cb', origin: 'c', dest: 'b', weight: 2 },
        ];

        expect(resolveOrderedPath(nodes, pathLinks, ['a', 'b', 'c'])).toMatchObject({
            nodeIds: ['a', 'b', 'c'],
            edgeIds: ['ab-light', 'cb'],
            hopCount: 2,
            totalWeight: 3,
        });
        expect(resolveOrderedPath(nodes, pathLinks, ['a', 'b', 'c'], { directed: true })).toBeUndefined();
    });

    it('returns direct links and common-neighbor links without losing parallel edges', () => {
        const neighborLinks: LinkItem[] = [
            { id: 'a-b', origin: 'a', dest: 'b', weight: 1 },
            { id: 'b-a', origin: 'b', dest: 'a', weight: 1 },
            { id: 'a-x', origin: 'a', dest: 'x', weight: 1 },
            { id: 'b-x', origin: 'b', dest: 'x', weight: 1 },
            { id: 'x-a', origin: 'x', dest: 'a', weight: 1 },
            { id: 'x-b', origin: 'x', dest: 'b', weight: 1 },
            { id: 'a-x-2', origin: 'a', dest: 'x', weight: 2 },
        ];

        expect(getDirectLinks(neighborLinks, 'a', 'b', { directed: true }).map((link) => link.id)).toEqual(['a-b']);
        expect(getDirectLinks(neighborLinks, 'a', 'b').map((link) => link.id)).toEqual(['a-b', 'b-a']);
        expect(getCommonNeighbors(neighborLinks, 'a', 'b', { direction: 'outgoing' })).toEqual(['x']);
        expect(
            getCommonNeighborLinks(neighborLinks, 'a', 'b', { direction: 'outgoing' }).map((link) => link.id),
        ).toEqual(['a-x', 'b-x', 'a-x-2']);
    });

    it('includes more than four shortest branches while excluding longer detours and parallel duplicates', () => {
        const branchIds = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'];
        const branchNodes: NodeItem[] = ['source', ...branchIds, 'detour', 'target'].map((id, _nid) => ({
            _nid,
            id,
            name: id,
        }));
        const branchLinks: LinkItem[] = branchIds.flatMap((id) => [
            { id: `source-${id}`, origin: 'source', dest: id, weight: 1 },
            { id: `${id}-target`, origin: id, dest: 'target', weight: 1 },
        ]);
        branchLinks.push(
            { id: 'parallel-heavy', origin: 'source', dest: 'b1', weight: 2 },
            { id: 'detour-enter', origin: 'b1', dest: 'detour', weight: -100 },
            { id: 'detour-exit', origin: 'detour', dest: 'target', weight: -100 },
        );

        const union = findShortestPathUnion(branchNodes, branchLinks, 'source', 'target', { directed: true });
        expect(union.count).toBe(6);
        expect(union.hopCount).toBe(2);
        expect(union.nodeIds).toEqual([...branchIds, 'source', 'target']);
        expect(union.edgeIds).toHaveLength(12);
        expect(union.edgeIds).not.toContain('parallel-heavy');
        expect(union.edgeIds).not.toContain('detour-enter');
        expect(union.edgeIds).not.toContain('detour-exit');
    });

    it('keeps shortest-path union direction and endpoint boundaries explicit', () => {
        const sample: LinkItem[] = [{ id: 'ab', origin: 'a', dest: 'b', weight: 1 }];
        expect(findShortestPathUnion(nodes, sample, 'b', 'a', true)).toEqual({
            count: 0,
            hopCount: 0,
            nodeIds: [],
            edgeIds: [],
        });
        expect(findShortestPathUnion(nodes, sample, 'b', 'a', false)).toMatchObject({
            count: 1,
            hopCount: 1,
            nodeIds: ['a', 'b'],
            edgeIds: ['ab'],
        });
        expect(findShortestPathUnion(nodes, sample, 'a', 'a')).toEqual({
            count: 1,
            hopCount: 0,
            nodeIds: ['a'],
            edgeIds: [],
        });
        expect(findShortestPathUnion(nodes, sample, 'missing', 'missing').count).toBe(0);
        expect(findShortestPathUnion(nodes, sample, 'a', 'c').count).toBe(0);
    });

    it('builds a union without enumerating exponentially many shortest paths', () => {
        const layerCount = 24;
        const layeredIds = Array.from({ length: layerCount }, (_, index) => [`${index}-a`, `${index}-b`]);
        const graphNodes: NodeItem[] = ['source', ...layeredIds.flat(), 'target'].map((id, _nid) => ({
            _nid,
            id,
            name: id,
        }));
        const graphLinks: LinkItem[] = [];
        const layers = [['source'], ...layeredIds, ['target']];
        for (let layer = 0; layer < layers.length - 1; layer += 1) {
            for (const origin of layers[layer]) {
                for (const dest of layers[layer + 1]) {
                    graphLinks.push({ id: `${origin}:${dest}`, origin, dest, weight: 1 });
                }
            }
        }

        const union = findShortestPathUnion(graphNodes, graphLinks, 'source', 'target', true);
        expect(union.count).toBe(2 ** layerCount);
        expect(union.nodeIds).toHaveLength(graphNodes.length);
        expect(union.edgeIds).toHaveLength(graphLinks.length);
    }, 1000);

    it('rejects invalid ordered paths rather than returning partial edge lists', () => {
        expect(resolveOrderedPath(nodes, links, [])).toBeUndefined();
        expect(resolveOrderedPath(nodes, links, ['a', 'unknown'])).toBeUndefined();
        expect(resolveOrderedPath(nodes, links, ['a', 'b', 'a'])).toBeUndefined();
        expect(
            resolveOrderedPath(nodes, [{ id: 'ab', origin: 'a', dest: 'b', weight: 1 }], ['a', 'b', 'c']),
        ).toBeUndefined();
        expect(resolveOrderedPath(nodes, links, ['a'])).toEqual({
            nodeIds: ['a'],
            edgeIds: [],
            hopCount: 0,
            totalWeight: 0,
            minimumWeight: 0,
            averageWeight: 0,
        });
    });

    it('keeps common-neighbor direction explicit while defaulting to both directions', () => {
        const sample: LinkItem[] = [
            { id: 'ax', origin: 'a', dest: 'x', weight: 1 },
            { id: 'bx', origin: 'b', dest: 'x', weight: 1 },
            { id: 'ya', origin: 'y', dest: 'a', weight: 1 },
            { id: 'yb', origin: 'y', dest: 'b', weight: 1 },
            { id: 'az', origin: 'a', dest: 'z', weight: 1 },
            { id: 'zb', origin: 'z', dest: 'b', weight: 1 },
            { id: 'aa', origin: 'a', dest: 'a', weight: 1 },
            { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
        ];
        expect(getCommonNeighbors(sample, 'a', 'b')).toEqual(['x', 'y', 'z']);
        expect(getCommonNeighbors(sample, 'a', 'b', { directed: true })).toEqual(['x']);
        expect(getCommonNeighbors(sample, 'a', 'b', { direction: 'outgoing' })).toEqual(['x']);
        expect(getCommonNeighbors(sample, 'a', 'b', { direction: 'incoming' })).toEqual(['y']);
        expect(getCommonNeighborLinks(sample, 'a', 'b', { direction: 'incoming' }).map((link) => link.id)).toEqual([
            'ya',
            'yb',
        ]);
        expect(getCommonNeighborLinks(sample, 'a', 'b').map((link) => link.id)).toEqual([
            'ax',
            'bx',
            'ya',
            'yb',
            'az',
            'zb',
        ]);
    });
});
