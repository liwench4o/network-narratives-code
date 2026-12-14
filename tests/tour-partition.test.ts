import netClustering from 'netclustering';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registeredCaption } from './helpers/caption';
import type { LinkItem, TourContext } from '../src/interfaces';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import { staticMapLayers, tourMap } from './helpers/tour-map';

const centrality: {
    betweenness(graph: { getLinksCount(): number }, directed: boolean): Record<string, number>;
} = require('ngraph.centrality');

function network() {
    const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => ({
        id,
        _nid,
        name: id.toUpperCase(),
        lat: 52,
        lon: 4 + _nid,
    }));
    // A triangle and a pair, joined only by c -> d.
    const links: LinkItem[] = [
        { id: 'ab', origin: 'a', dest: 'b', weight: 6 },
        { id: 'ab-2', origin: 'a', dest: 'b', weight: 2 },
        { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
        { id: 'ca', origin: 'c', dest: 'a', weight: 1 },
        { id: 'cd', origin: 'c', dest: 'd', weight: 1 },
        { id: 'de', origin: 'd', dest: 'e', weight: 1 },
    ];
    return { nodes, links };
}

beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

describe('community partitions', () => {
    it('preserves separate flow weights and the legacy first-event count for parallel records', () => {
        const { nodes, links } = network();
        const cluster = vi.spyOn(netClustering, 'cluster');
        expect(registeredCaption('node-cluster', nodes, links)).toContain('2 clusters');
        expect(registeredCaption('node-cluster', nodes, links, { isVistorian: true })).toContain('2 clusters');
        expect(cluster.mock.calls[0][1].slice(0, 2)).toEqual([
            { source: 0, target: 1, count: 6 },
            { source: 0, target: 1, count: 2 },
        ]);
        // In the event policy the first a -> b counts as one and the second adds its weight.
        expect(cluster.mock.calls[1][1]).toHaveLength(5);
        expect(cluster.mock.calls[1][1][0]).toEqual({ source: 0, target: 1, count: 3 });
    });

    it('restores full-network members, colors and the bridge after inspecting a local partition', () => {
        const { nodes, links } = network();
        const show = tourMap(nodes, links);
        const expectRank = (slide: string, members: string[], color: string) => {
            const live = show(slide);
            expect(live.focus?.nodeIds.slice().sort()).toEqual(members);
            for (const layers of [live.layers, staticMapLayers(slide, nodes, links, [])]) {
                const mark = layers[layers.length - 1].props;
                expect(mark.locations).toMatchObject(members.map((id) => ({ id })));
                expect(mark.colors).toMatchObject({ locationCircles: { inner: color } });
            }
        };
        expect(registeredCaption('largest-cluster', nodes, links)).toContain('cluster 0 with 3 nodes');
        expectRank('largest-cluster', ['a', 'b', 'c'], '#1f77b4');
        expect(registeredCaption('smallest-cluster', nodes, links)).toContain('cluster 1 with 2 nodes');
        expectRank('smallest-cluster', ['d', 'e'], '#ff7f0e');
        const local = ['c', 'd', 'e'];
        expect(registeredCaption('node-cluster-regional', nodes, links, { ids: local })).toContain('1 cluster');
        const region = show('node-cluster-regional', { kind: 'subgraph', nodeIds: local });
        expect(region.focus?.nodeIds.slice().sort()).toEqual(local);
        expectRank('smallest-cluster', ['d', 'e'], '#ff7f0e');
        expect(registeredCaption('link-number-clusters', nodes, links)).toContain('16.67%');
        expect(show('link-number-clusters').focus?.links.map((link) => link.id)).toEqual(['cd']);
    });

    // A heavy c → d bridge pulls c into the d/e group when flow weights are consumed.
    // The installed library defaults to 'value', while the current adapter supplies 'count'.
    it('uses flow weights when placing the bridge node in the largest community', () => {
        const { nodes, links } = network();
        const weighted = links.filter((e) => e.id !== 'ab-2').map((e) => ({ ...e, weight: e.id === 'cd' ? 15 : 1 }));
        const { focus } = tourMap(nodes, weighted)('largest-cluster');
        expect(focus?.nodeIds.slice().sort()).toEqual(['c', 'd', 'e']);
    });

    it('does not write cluster assignments to imported records', () => {
        const { nodes, links } = network();
        const before = structuredClone({ nodes, links });
        registeredCaption('node-cluster', nodes, links);
        tourMap(nodes, links)('node-cluster-regional', { kind: 'subgraph', nodeIds: ['c', 'd', 'e'] });
        expect({ nodes, links }).toEqual(before);
    });

    it('computes only one full and one local partition when changing pages', () => {
        const { nodes, links } = network();
        const cluster = vi.spyOn(netClustering, 'cluster');
        for (const slide of ['node-cluster', 'largest-cluster', 'smallest-cluster']) {
            registeredCaption(slide, nodes, links);
        }
        registeredCaption('node-cluster-regional', nodes, links, { ids: ['c', 'd', 'e'] });
        registeredCaption('node-cluster', nodes, links);
        expect(cluster.mock.calls.map(([members]) => members.length)).toEqual([5, 3]);
    });
});

describe('betweenness ranking', () => {
    const { nodes } = network();
    // Only e -> d -> b has an intermediate node. Without direction b separates five pairs.
    const links: LinkItem[] = [
        { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
        { id: 'cb', origin: 'c', dest: 'b', weight: 1 },
        { id: 'db', origin: 'd', dest: 'b', weight: 1 },
        { id: 'ed', origin: 'e', dest: 'd', weight: 1 },
    ];
    const slide = 'highest-betweenness-centrality';
    const context: TourContext = {
        selection: { kind: 'none', nodeIds: [] },
        isVistorian: false,
        hasGeography: true,
        hasTimeInfo: false,
        directed: true,
    };

    it('gives the same directed score in both captions and frames the two incident events', () => {
        for (const isVistorian of [false, true]) {
            expect(
                registeredCaption(slide, nodes, links, {
                    ...context,
                    isVistorian,
                    hasGeography: !isVistorian,
                }),
            ).toContain('D has the highest betweenness centrality (1.00)');
        }
        expect(tourMap(nodes, links)(slide).focus?.links.map((link) => link.id)).toEqual(['db', 'ed']);
    });

    it('honors an undirected dataset when ranking the same edges', () => {
        expect(registeredCaption(slide, nodes, links, { ...context, directed: false })).toContain(
            'B has the highest betweenness centrality (5.00)',
        );
    });

    it('checks available positions without running betweenness or counting isolated nodes', () => {
        const rank = vi.spyOn(centrality, 'betweenness');
        const view = standaloneView(nodes, links.slice(0, 1), true);
        expect(resolveDefinition(slide + '-2')?.eligible(view)).toBe(true);
        expect(resolveDefinition(slide + '-3')?.eligible(view)).toBe(false);
        expect(rank).not.toHaveBeenCalled();
    });

    it('shares a ranking across captions and maps until the edge scope changes', () => {
        const initial = [...links];
        const scoped = links.slice(0, 3);
        const rank = vi.spyOn(centrality, 'betweenness');
        const show = tourMap(nodes, initial);
        for (const suffix of ['', '-2', '-3', '']) {
            registeredCaption(slide + suffix, nodes, initial, context);
            show(slide + suffix);
            staticMapLayers(slide + suffix, nodes, initial, [], undefined, true);
        }
        registeredCaption(slide, nodes, scoped, context);
        expect(rank.mock.calls.map(([graph]) => graph.getLinksCount())).toEqual([4, 3]);
    });
});
