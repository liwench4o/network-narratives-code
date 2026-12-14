import netClustering from 'netclustering';
import { afterEach, expect, it, vi } from 'vitest';
import { marieNetwork } from './helpers/marie-data';
import type { LinkItem } from '../src/interfaces';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { partition } from '../src/tour/families/partition';
import { regionFacts } from '../src/tour/families/region';
import { createTourSession } from '../src/tour/session';

const visible = { kind: 'visible', types: [] } as const;

function graph(edges: LinkItem[], ids = ['a', 'b', 'c', 'd', 'e']) {
    const nodes = ids.map((id, index) => Object.freeze({ id, name: id, _nid: index + 10, cluster: 'old' }));
    Object.freeze(nodes);
    edges.forEach(Object.freeze);
    Object.freeze(edges);
    return createTourSession(nodes, edges, true).view(visible);
}

const links = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
    { id: 'ca', origin: 'c', dest: 'a', weight: 1 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 15 },
    { id: 'de', origin: 'd', dest: 'e', weight: 1 },
];

afterEach(() => vi.restoreAllMocks());

it('isolates frozen input rows, reusing each flow and event partition independently of a regional view', () => {
    const view = graph(links);
    const cluster = vi.spyOn(netClustering, 'cluster');
    const full = partition(view);
    expect(full.membersByCluster.get('1')).toEqual(['c', 'd', 'e']);
    expect(full.inside.get('1')).toEqual(['cd', 'de']);
    expect(full.crossing.get('0')).toEqual(['bc', 'ca']);
    expect(full.crossing.get('1')).toEqual(['bc', 'ca']);
    expect(partition(view, 'flow')).toBe(full);
    expect(cluster).toHaveBeenCalledTimes(1);
    const region = regionFacts(view, ['e', 'c', 'd']).graph;
    // The bridge has weight 15, keeping c and d together when the weaker d-e connection splits locally.
    expect([...partition(region).membersByCluster.values()]).toEqual([['c', 'd'], ['e']]);
    expect(cluster.mock.calls[1][0].map((n) => n._nid)).toEqual([0, 1, 2]);
    expect(cluster.mock.calls[1][1]).toEqual([
        { source: 0, target: 1, count: 15 },
        { source: 1, target: 2, count: 1 },
    ]);
    const events = partition(view, 'events');
    expect(events.membersByCluster.get('0')).toEqual(['a', 'b', 'c']);
    expect(partition(view, 'flow')).toBe(full);
    expect(partition(view, 'events')).toBe(events);
    expect(cluster).toHaveBeenCalledTimes(3);
    expect(view.nodes.every((n) => n.cluster === 'old')).toBe(true);
});

it('groups event counts by ordered pair in legacy enumeration order, retaining every original crossing', () => {
    const view = graph(
        [
            { id: 'rx', origin: '10', dest: 'x', weight: 6 },
            { id: 'x10', origin: 'x', dest: '10', weight: 8 },
            { id: 'x2', origin: 'x', dest: '2', weight: 7 },
            { id: 'second', origin: 'x', dest: '10', weight: 3 },
            { id: 'empty', origin: 'x', dest: '10', weight: 0 },
            { id: 'loop', origin: 'x', dest: 'x', weight: 1 },
        ],
        ['x', '10', '2', 'isolate'],
    );
    const cluster = vi.spyOn(netClustering, 'cluster').mockImplementationOnce((nodes) => {
        nodes[0].cluster = '5';
        nodes[1].cluster = '0';
        nodes[2].cluster = '5';
        nodes[3].cluster = '9';
        return [];
    });
    const model = partition(view, 'events');
    expect(cluster.mock.calls[0][1]).toEqual([
        { source: 0, target: 2, count: 1 },
        { source: 0, target: 1, count: 5 },
        { source: 0, target: 0, count: 1 },
        { source: 1, target: 0, count: 1 },
    ]);
    expect(model.clusterOrder).toEqual(['5', '0', '9']);
    expect(model.crossing.get('5')).toEqual(['rx', 'x10', 'second', 'empty']);
    expect(model.inside.get('5')).toEqual(['x2', 'loop']);
    expect(model.membersByCluster.get('9')).toEqual(['isolate']);
    expect(model.crossing.get('9')).toEqual([]);
});

it('retains isolated nodes assigned by the library and skips graphs with no finite flow weight', () => {
    const model = partition(graph([links[0]]));
    expect(model.clusterByNode.size).toBe(5);
    expect(model.membersByCluster.get(model.clusterByNode.get('e')!)).toContain('e');
    const invalid = graph([{ ...links[0], weight: NaN }]);
    expect(partition(invalid).clusterOrder).toEqual([]);
    expect(partition(invalid, 'events').clusterByNode.size).toBe(5);
});

it('returns no partition for empty, single-node, loop-only or incomplete assignments', () => {
    const cluster = vi.spyOn(netClustering, 'cluster');
    const loop = { id: 'loop', origin: 'a', dest: 'a', weight: 1 };
    for (const view of [graph([], []), graph([loop], ['a']), graph([], ['a', 'b']), graph([loop])]) {
        expect(partition(view).clusterOrder).toEqual([]);
    }
    expect(cluster).not.toHaveBeenCalled();
    cluster.mockImplementationOnce((nodes) => {
        nodes[0].cluster = '0';
        return [];
    });
    const view = graph(links);
    const result = partition(view);
    expect(result.clusterByNode.size).toBe(0);
    expect(partition(view)).toBe(result);
    expect(cluster).toHaveBeenCalledTimes(1);
});

it('keeps the third Marie Boucher community and its original event IDs', () => {
    const data = toVistorianDataSet(marieNetwork());
    const nodes = convertVistorianNodeData(data);
    const edges = convertVistorianLinkData(data);
    const view = createTourSession(nodes, edges, true, {
        connectivity: 'incidentEvents',
        density: 'unorderedPairs',
        clustering: 'events',
    }).view(visible);
    const model = partition(view);
    const byCrossings = [...model.clusterOrder].sort(
        (a, b) => model.crossing.get(b)!.length - model.crossing.get(a)!.length,
    );
    expect(byCrossings.slice(0, 3)).toEqual(['3', '13', '0']);
    const members = new Set([34, 35, 121, 124, ...Array.from({ length: 24 }, (_, i) => 152 + i)].map(String));
    expect(model.membersByCluster.get('0')).toEqual([...members]);
    const crossing = edges.filter((e) => members.has(e.origin) !== members.has(e.dest));
    expect(crossing).toHaveLength(40);
    expect(model.crossing.get('0')).toEqual(crossing.map((e) => e.id));
    expect(nodes.every((n) => n.cluster === undefined)).toBe(true);
});
