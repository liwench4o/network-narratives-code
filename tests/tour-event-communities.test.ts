import { describe, expect, it } from 'vitest';
import { partition } from '../src/tour/families/partition';
import { resolveDefinition } from '../src/tour/registry';
import { sourceSession } from '../src/tour/resolve-page';
import { defaultTerminology, formatCaption } from '../src/tour/terminology';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { marieNetwork } from './helpers/marie-data';

const slide = (id: string) => resolveDefinition(id)!;
const visible = { kind: 'visible', types: [] } as const;
const data = toVistorianDataSet(marieNetwork());
const marie = sourceSession(convertVistorianNodeData(data), convertVistorianLinkData(data), true, 'events');

describe('event community analysis', () => {
    it('keeps the original full network and distinguishes a zero crossing count from missing evidence', () => {
        const full = marie.view(visible);
        const bridge = slide('link-number-clusters').evaluate(full);
        expect(bridge.kind).toBe('ready');
        expect(bridge.scene.community?.partition).toBe(partition(full));
        expect(bridge.scene.community?.inactive).toEqual([]);
        expect(bridge.scene.clusterOrder).toHaveLength(14);
        expect(bridge.scene.clusterByNode?.size).toBe(47);
        expect(bridge.scene.emphasis.edges).toEqual([]);
        expect(bridge.caption).toContain('0 events');
    });

    it('excludes 122 people with no Commerce events from the partition, ranks and size denominator', () => {
        const graph = marie.view({ ...visible, types: ['Commerce'] });
        const overview = slide('node-cluster').evaluate(graph);
        expect(overview.scene.clusterByNode?.size).toBe(66);
        expect(overview.scene.clusterOrder).toHaveLength(11);
        expect(overview.scene.community?.inactive).toHaveLength(122);
        const largest = slide('largest-cluster').evaluate(graph);
        expect(largest.scene.clusterByNode?.size).toBe(15);
        expect(largest.scene.community?.partition).toBe(overview.scene.community?.partition);
        expect(largest.caption).toMatch(/22\.73%.*66 active nodes/);
        expect(largest.caption).toContain('2 clusters are tied');
        expect(formatCaption(overview, { ...defaultTerminology, node: 'person' })).toContain('66 active people');
        const outside = slide('most-connected-outside-cluster').evaluate(graph);
        expect(outside.scene.emphasis.edges).toHaveLength(11);
        expect(outside.caption).toContain('11 events');
        expect(outside.scene.emphasis.edges.every((id) => graph.edgeById.has(id))).toBe(true);
        expect(graph.nodes).toHaveLength(188);
        expect(slide('node-cluster').evaluate(marie.view(visible)).scene.clusterByNode?.size).toBe(188);
    });

    const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, _nid) => ({ id, _nid, name: id }));
    const edges = ['cd', 'ab', 'ab', 'cc', 'cc', 'cc', 'de'].map((pair, i) => ({
        id: 'event-' + i,
        origin: pair[0],
        dest: pair[1],
        type: i === 6 ? 'other' : 'x',
        time: new Date(i === 0 ? 1 : 2),
        weight: 1,
    }));
    const events = sourceSession(nodes, edges, true, 'events');
    const range = { ...visible, range: [2, 2] as const, types: ['x'] };

    it('keeps parallel event IDs and ranks only endpoints of non-loop events in the date/type intersection', () => {
        const graph = events.view(range);
        const leader = slide('most-connected-node-cluster').evaluate(graph);
        expect(leader.scene.emphasis.nodes).toEqual(['a']);
        expect(leader.scene.focus).toEqual({ nodes: ['a', 'b'], edges: ['event-1', 'event-2'] });
        expect(leader.caption).toContain('2 events');
        expect(leader.scene.community?.inactive).toEqual(['c', 'd', 'e', 'f']);
        for (const id of ['most-connected-node-cluster-3', 'largest-cluster-2', 'link-number-clusters']) {
            expect(slide(id).eligible(graph)).toBe(false);
            const missing = slide(id).evaluate(graph);
            expect(missing.kind).toBe('unavailable');
            expect(missing.scene.community).toBeUndefined();
        }
        expect(slide('link-number-clusters').evaluate(graph).caption).toContain('two clusters');
    });

    it('checks for active endpoints inside the selected subgraph, even when external events exist', () => {
        const graph = events.view({ ...visible, types: ['x'] });
        const regional = slide('node-cluster-regional');
        const page = regional.evaluate(graph, { ids: ['a', 'b', 'c'] });
        expect(page.scene.focus).toEqual({ nodes: ['a', 'b'], edges: [] });
        expect(page.scene.community?.inactive).toEqual(['c']);
        expect(page.caption).toContain('2 active nodes');
        const loopOnly = { ids: ['a', 'c'] };
        expect(regional.eligible(graph, loopOnly)).toBe(false);
        expect(regional.evaluate(graph, loopOnly).kind).toBe('unavailable');
    });

    it('leaves isolated nodes in unfiltered event and filtered flow partitions', () => {
        const flows = sourceSession(nodes, edges, true, 'flow');
        for (const graph of [events.view(visible), flows.view(range)]) {
            const page = slide('node-cluster').evaluate(graph);
            expect(page.scene.community?.partition).toBe(partition(graph));
            expect(page.scene.community?.inactive).toEqual([]);
        }
    });
});
