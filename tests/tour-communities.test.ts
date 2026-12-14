import { describe, expect, it } from 'vitest';
import { communities } from '../src/tour/families/communities';
import { createTourSession } from '../src/tour/session';

const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => Object.freeze({ id, _nid, name: id.toUpperCase() }));
const edges = ['ab', 'bc', 'ca', 'cd', 'de'].map((id) => Object.freeze({ id, origin: id[0], dest: id[1], weight: 1 }));
const scope = { kind: 'visible', types: [] } as const;
const view = createTourSession(nodes, edges, true).view(scope);
const show = (id: string, ids: string[] = []) => communities.resolve(id, view, { ids });

describe('community pages', () => {
    it('keeps membership and the full color domain stable across ranking and a local partition', () => {
        const overview = show('node-cluster');
        expect(overview.scene.focus).toBe('neutral');
        expect(overview.scene.clusterOrder).toEqual(['0', '1']);
        expect(overview.scene.marks.map((m) => [m.group, m.nodes])).toEqual([
            ['0', ['a', 'b', 'c']],
            ['1', ['d', 'e']],
        ]);
        expect(show('node-cluster-regional', ['c', 'd', 'e']).scene.focus).toEqual({
            nodes: ['c', 'd', 'e'],
            edges: [],
        });
        const second = show('largest-cluster-2');
        expect(second.caption).toContain('40.00%');
        expect(second.scene.clusterOrder).toBe(overview.scene.clusterOrder);
        expect(second.scene.focus).toEqual({ nodes: ['d', 'e'], edges: [] });
        expect([...second.scene.clusterByNode!]).toEqual([
            ['d', '1'],
            ['e', '1'],
        ]);
        expect(show('smallest-cluster').scene.focus).toEqual(second.scene.focus);
    });

    it('keeps only the selected community in focus even when the bridge goes outside it', () => {
        const page = show('most-connected-outside-cluster-2');
        expect(page.caption).toMatch(/Cluster-1.*1 link/);
        expect(page.scene.focus).toEqual({ nodes: ['d', 'e'], edges: ['cd'] });
        expect(page.scene.marks[0]).toMatchObject({ edges: ['cd'] });
        expect(show('least-connected-outside-cluster').scene.focus).toEqual({ nodes: ['a', 'b', 'c'], edges: ['cd'] });
        const link = show('link-number-clusters');
        expect(link.caption).toContain('20.00%');
        expect(link.scene.emphasis.edges).toEqual(['cd']);
        expect(link.scene.subject).toMatchObject({ edges: ['cd'] });
    });

    it('ranks nodes independently of cluster sizes and keeps the original incident events', () => {
        const page = show('most-connected-node-cluster');
        expect(page.caption).toMatch(/C.*cluster-0/);
        expect(page.scene.emphasis.nodes).toEqual(['c']);
        expect(page.scene.focus).toEqual({ nodes: ['a', 'b', 'c'], edges: ['bc', 'ca', 'cd'] });
        expect(communities.eligible!('most-connected-node-cluster-3', view, { ids: [] })).toBe(true);
        expect(communities.eligible!('largest-cluster-3', view, { ids: [] })).toBe(false);
    });

    it('separates source order from rank for equal external-link and node counts', () => {
        const outside = show('most-connected-outside-cluster-2');
        expect(outside.caption).toContain('2 clusters are tied');
        expect(outside.caption).not.toContain('2nd most');
        const leader = show('most-connected-node-cluster-3');
        expect(leader.scene.emphasis.nodes).toEqual(['b']);
        expect(leader.caption).toMatch(/2nd most connected.*3 nodes are tied/);
    });

    it('compares the same first smallest group when two groups tie for smallest', () => {
        const graph = createTourSession(
            [...nodes, { id: 'f', name: 'F', _nid: 5 }, { id: 'g', name: 'G', _nid: 6 }],
            [...edges, { id: 'fg', origin: 'f', dest: 'g', weight: 1 }],
            true,
        ).view(scope);
        const first = communities.resolve('smallest-cluster', graph, { ids: [] });
        expect(first.scene.focus).toMatchObject({ nodes: ['d', 'e'] });
        const bridge = communities.resolve('link-number-clusters', graph, { ids: [] });
        expect(bridge.scene.focus).toEqual({ nodes: ['a', 'b', 'c', 'd', 'e'], edges: ['cd'] });
        const next = communities.resolve('smallest-cluster-2', graph, { ids: [] });
        expect(next.scene.focus).toMatchObject({ nodes: ['f', 'g'] });
        expect(next.caption).toContain('2 clusters are tied');
        expect(next.caption).not.toContain('2nd smallest');
    });

    it('compares the first two distinct groups and labels equal sizes when every group has two members', () => {
        const graph = createTourSession(
            [...nodes, { id: 'f', name: 'F', _nid: 5 }],
            ['ab', 'bc', 'cd', 'de', 'ef'].map((id) => ({ id, origin: id[0], dest: id[1], weight: 1 })),
            true,
        ).view(scope);
        const bridge = communities.resolve('link-number-clusters', graph, { ids: [] });
        expect(bridge.scene.focus).toEqual({ nodes: ['a', 'b', 'c', 'd'], edges: ['bc'] });
        expect(bridge.caption).toMatch(/same size|equal size/);
        expect(bridge.caption).not.toContain('largest and smallest');
    });

    it('does not offer a node rank on a loop-only graph with no valid partition', () => {
        const loops = createTourSession(nodes, [{ origin: 'a', dest: 'a', weight: 1 }], true).view(scope);
        const slide = 'most-connected-node-cluster-2';
        expect(communities.eligible!(slide, loops, { ids: [] })).toBe(false);
        expect(communities.resolve(slide, loops, { ids: [] }).kind).toBe('unavailable');
    });

    it('clears previous focus and overrides on missing positions or an empty local graph', () => {
        const page = show('least-connected-outside-cluster-3');
        expect(page.kind).toBe('unavailable');
        expect(page.caption).toContain('Only 2 clusters available');
        expect(page.scene.focus).toBe('neutral');
        expect(page.scene.clusterByNode).toBeUndefined();
        expect(show('node-cluster-regional', ['a', 'e']).kind).toBe('unavailable');
        expect(show('node-cluster-regional', ['a']).kind).toBe('unavailable');
        expect(show('node-cluster-regional', ['a', 'b']).scene.clusterByNode?.size).toBe(2);
    });
});
