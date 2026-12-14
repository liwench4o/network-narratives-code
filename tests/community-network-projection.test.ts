import { expect, it } from 'vitest';
import { projectNetwork } from '../src/tour/adapters/network/project';
import { communities } from '../src/tour/families/communities';
import { partition } from '../src/tour/families/partition';
import { sourceSession } from '../src/tour/resolve-page';
import { createIdMapping } from '../src/vistorian/id-mapping';

const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => ({ id, name: id, _nid }));
const edges = [{ id: 'ab', origin: 'a', dest: 'b', weight: 1 }];
const ids = {
    nodes: createIdMapping(
        ['A', 'B', 'C', 'D', 'E'],
        nodes.map((node) => node.id),
    ),
    edges: createIdMapping(['event-7'], ['ab']),
};
const visible = { kind: 'visible', types: [] } as const;
const view = sourceSession(nodes, edges, true, 'events').view(visible);
const active = sourceSession(nodes.slice(0, 2), edges, true, 'events').view(visible);
const scene = {
    ...communities.resolve('node-cluster', active, { ids: [] }).scene,
    community: { partition: partition(active), inactive: ['c', 'd'] },
};

it('fades inactive community members by viewer ID even without a slide focus', () => {
    const frame = projectNetwork(scene, view, ids);
    expect(frame.inactive).toEqual(['C', 'D']);
    expect(frame.focus).toBeUndefined();
    expect(Object.keys(frame.clusters)).toEqual(['A', 'B']);
});

it('combines overlapping time and community exclusions once without expanding the focused events', () => {
    const frame = projectNetwork(
        {
            ...scene,
            time: { kind: 'set', range: [2, 4], inactive: ['d', 'e'] },
            focus: { nodes: ['a', 'b'], edges: ['ab'] },
        },
        view,
        ids,
    );
    expect(frame.inactive.sort()).toEqual(['C', 'D', 'E']);
    expect(frame.focus).toMatchObject({ nodeIds: ['A', 'B'], linkIds: ['event-7'], linkMode: 'exact' });
    expect(frame.range).toEqual([2, 4]);
});
