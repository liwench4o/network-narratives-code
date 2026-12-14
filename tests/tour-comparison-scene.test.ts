import { expect, it } from 'vitest';
import { createTourSession } from '../src/tour/session';
import { regionFacts } from '../src/tour/families/region';
import { resolveDefinition } from '../src/tour/registry';
import { projectNetwork } from '../src/tour/adapters/network/project';
import { createIdMapping } from '../src/vistorian/id-mapping';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id.toUpperCase() }));
const edges = ['ab', 'ab', 'bc', 'cd'].map(([origin, dest], i) => ({
    origin,
    dest,
    weight: [5, 2, 4, 6][i],
    type: i ? 'chosen' : 'other',
}));
const ids = {
    nodes: createIdMapping(
        ['A', 'B', 'C', 'D'],
        nodes.map((n) => n.id),
    ),
    edges: createIdMapping(['zero', 'one', 'two', 'three'], ['a->b#0', 'a->b#1', 'b->c#2', 'c->d#3']),
};
const session = createTourSession(nodes, edges, true);
const view = session.view({ kind: 'visible', types: ['chosen'] });
it('keeps source row IDs in a filtered pair, even in the gray context, colors and emphasis', () => {
    const entry = resolveDefinition('shortest-path-minimum-weight')!;
    const query = { ids: ['a', 'c'], tourName: 'two-nodes-comparison', hasMeaningfulLinkWeights: true };
    const first = entry.evaluate(view, query);
    expect(first).toBe(entry.evaluate(view, { ...query }));
    expect(first.caption).toContain('from A to B');
    expect(first.scene.subject).toMatchObject({ edges: ['a->b#1'] });
    expect(first.scene.legend?.map((item) => item.label)).toContain('Minimum-weight link');
    const frame = projectNetwork(first.scene, view, ids);
    expect(frame.focus?.linkIds).toEqual(['one', 'two']);
    expect(frame.focus?.contextLinkIds).toEqual(['one', 'two']);
    expect(frame.focus?.emphasizedLinkIds).toEqual(['one']);
    expect(Object.keys(frame.focus!.linkColors!)).toEqual(['one', 'two']);
    expect(Object.keys(frame.halos)).toEqual(['A', 'C']);
});
it('retains original event IDs in an induced region inside a filtered view', () => {
    const region = regionFacts(view, ['a', 'b', 'c']).graph;
    const page = resolveDefinition('shortest-path-summary')!.evaluate(region, { ids: ['a', 'c'] });
    expect(projectNetwork(page.scene, region, ids).focus?.linkIds).toEqual(['one', 'two']);
});
it('retains group identity and both weight scales on a network without coordinates', () => {
    const entry = resolveDefinition('average-link-weight-comparison')!;
    const query = { ids: [], groups: { a: ['a', 'b'], b: ['c', 'd'] }, tourName: 'two-subgraphs-comparison' };
    const first = entry.evaluate(view, query);
    const frame = projectNetwork(first.scene, view, ids);
    expect(frame.focus?.linkIds).toEqual(['one', 'three']);
    expect(frame.focus?.linkOpacities).toEqual({ one: expect.closeTo(0.45 + 0.55 / 3), three: 1 });
    expect(frame.focus?.nodeColors?.A).toBe(frame.focus?.nodeColors?.B);
    expect(frame.focus?.nodeColors?.A).not.toBe(frame.focus?.nodeColors?.C);
    const swapped = entry.evaluate(view, { ...query, groups: { a: query.groups.b, b: query.groups.a } });
    expect(swapped).not.toBe(first);
    expect(projectNetwork(swapped.scene, view, ids).focus?.nodeColors?.C).toBe(frame.focus?.nodeColors?.A);
});
it('keeps the new endpoint but clears the route and legend on a replacement preview', () => {
    const entry = resolveDefinition('pair-selection')!;
    const preview = entry.evaluate(view, { ids: ['a'] });
    expect(preview.scene.legend ?? []).toEqual([]);
    const frame = projectNetwork(preview.scene, view, ids);
    expect(frame.focus?.nodeIds).toEqual(['A']);
    expect(frame.focus?.contextLinkIds).toBeUndefined();
    expect(frame.focus?.linkIds).toEqual([]);
    expect(Object.keys(frame.halos)).toEqual(['A']);
});
it('uses all candidate events while editing and only the selected leg during playback, without coordinates', () => {
    const network = session.view({ kind: 'visible', types: [] });
    const entry = resolveDefinition('path-node-count')!;
    const query = { ids: ['a'], tourName: 'follow-a-path', editing: true };
    const draft = entry.evaluate(network, query);
    const frame = projectNetwork(draft.scene, network, ids);
    expect(frame.focus?.nodeIds).toEqual(['A', 'B']);
    expect(frame.focus?.linkIds).toEqual(['zero', 'one']);
    expect(frame.focus?.contextLinkIds).toBeUndefined();
    expect(frame.focus?.emphasizedNodeIds).toEqual(['A']);
    expect(draft.scene.legend ?? []).toEqual([]);
    const complete = { ...query, ids: ['a', 'b'], editing: false };
    const playback = entry.evaluate(network, complete);
    const committed = projectNetwork(playback.scene, network, ids);
    expect(committed.focus?.linkIds).toEqual(['one']);
    expect(committed.focus?.contextLinkIds).toEqual(['zero', 'one']);
    expect(entry.evaluate(network, { ...complete, editing: true })).not.toBe(playback);
    const broken = entry.evaluate(network, { ...complete, ids: ['a', 'b', 'd'] });
    expect(broken.kind).toBe('unavailable');
    expect(projectNetwork(broken.scene, network, ids).focus).toBeUndefined();
    expect(broken.scene.legend ?? []).toEqual([]);
});
it('resolves numeric stops from the active filtered view and reuses the page', () => {
    const query = { ids: ['a', 'b', 'c', 'd'], tourName: 'follow-a-path' };
    const stop = () => resolveDefinition('path-node-2-next-link')!.evaluate(view, query);
    const page = stop();
    expect(page).toBe(stop());
    expect(page.scene.emphasis.edges).toEqual(['c->d#3']);
    expect(projectNetwork(page.scene, view, ids).focus?.emphasizedLinkIds).toEqual(['three']);
    expect(page.caption).toContain('from C to D');
    expect(resolveDefinition('path-node-3-next-link')!.eligible(view, query)).toBe(false);
});

it('clears unavailable selections and stops without stale labels, colors or halos', () => {
    for (const [slide, query] of [
        ['node-a-degree', { ids: ['a', 'missing'], tourName: 'two-nodes-comparison' }],
        [
            'number-of-links-a',
            { ids: [], groups: { a: ['a', 'b'], b: ['b', 'c'] }, tourName: 'two-subgraphs-comparison' },
        ],
        ['path-node-2-degree', { ids: ['a', 'b'], tourName: 'follow-a-path' }],
    ] as const) {
        const page = resolveDefinition(slide)!.evaluate(view, {
            ...query,
            groups: 'groups' in query ? { a: [...query.groups.a], b: [...query.groups.b] } : undefined,
        });
        expect(page.kind, slide).toBe('unavailable');
        expect(page.scene.legend ?? [], slide).toEqual([]);
        const frame = projectNetwork(page.scene, view, ids);
        expect(frame.halos, slide).toEqual({});
        expect(frame.focus, slide).toBeUndefined();
    }
});
it('preserves known endpoints without a path key when no directed route exists', () => {
    const page = resolveDefinition('node-distance')!.evaluate(view, {
        ids: ['d', 'a'],
        tourName: 'two-nodes-comparison',
    });
    expect(page.scene.legend?.map((item) => item.label)).toEqual(['A · D', 'B · A', 'Other network elements']);
    expect(projectNetwork(page.scene, view, ids).focus?.nodeIds).toEqual(['D', 'A']);
});
