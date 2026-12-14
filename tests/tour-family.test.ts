import { directionalTotals, rankNodesByLowestLinkWeight } from '../src/tour-metrics';
import { formatNodes } from '../src/data/flowmap-adapter';
import { expect, it, vi } from 'vitest';
import { metric, type Family } from '../src/tour/family';
import { registerFamily, resolveDefinition } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';
import { standaloneView } from '../src/tour/resolve-page';

const nodes = ['a', 'b', 'c'].map((id, _nid) => ({ id, name: id, _nid }));
const edges = [
    { origin: 'a', dest: 'b', weight: 8 },
    { origin: 'b', dest: 'c', weight: 2 },
];
const view = createTourSession(nodes, edges, true).view({ kind: 'visible', types: [] });

it('caches a local page until the actual selection changes, and indexes the evidence endpoints', () => {
    const family: Family = {
        ids: ['local'],
        resolve: (_id, view, query) => metric(view, query.ids[0], { edges: view.incident(query.ids[0]) }),
    };
    const spy = vi.spyOn(family, 'resolve');
    const [page] = registerFamily(family);
    const first = page.evaluate(view, { ids: ['a'] });
    expect(page.evaluate(view, { ids: ['a'] })).toBe(first);
    expect(first.scene.focus).toEqual({ nodes: ['a', 'b'], edges: ['a->b#0'] });
    expect(page.evaluate(view, { ids: ['c'] }).scene.focus).toEqual({ nodes: ['b', 'c'], edges: ['b->c#1'] });
    expect(spy).toHaveBeenCalledTimes(2);
});

it('separates flow and event conventions for standalone helpers without dropping either cached view', () => {
    const flow = standaloneView(nodes, edges, true);
    const events = standaloneView(nodes, edges, true, undefined, 'events');
    expect(events.policy.connectivity).toBe('incidentEvents');
    expect(flow.policy.connectivity).toBe('uniquePairs');
    expect(standaloneView(nodes, edges, true)).toBe(flow);
    expect(standaloneView(nodes, edges, true, undefined, 'events')).toBe(events);
});

it('labels filtered captions in every migrated family without duplicating notices', () => {
    const scoped = createTourSession(
        nodes,
        edges.map((e, i) => ({ ...e, type: String(i) })),
        true,
    ).view({ kind: 'visible', types: ['0'] });
    for (const id of [
        'most-connected-node',
        'link-number',
        'strongest-link',
        'node-cluster',
        'link-weight-sum-node',
        'total-link-weight-regional',
    ]) {
        const page = resolveDefinition(id)!.evaluate(scoped, { ids: ['a', 'b'] });
        expect(page.kind, id).toBe('ready');
        expect(page.caption.match(/current filters/g), id).toHaveLength(1);
    }
});

it('distinguishes zero coordinates from missing fields during CSV conversion', () => {
    const data = formatNodes([
        { id: 'missing', name: 'Blank', lat: ' ', lon: '' },
        { id: 'real', name: 'Zero', lat: '0', lon: '0' },
    ]);
    const view = createTourSession(data, [], true).view({ kind: 'visible', types: [] });
    const page = resolveDefinition('node-geography')!;
    expect(page.evaluate(view, { ids: ['missing'] }).kind).toBe('unavailable');
    expect(page.evaluate(view, { ids: ['real'] }).caption).toContain('[0.00, 0.00]');
});

it('keeps zeros in domain order but only ranks measured endpoints on highest-weight pages', () => {
    const links = [
        { origin: 'b', dest: 'a', weight: true as unknown as number },
        { origin: 'a', dest: 'b', weight: 0 },
    ];
    const domain = [nodes[1], nodes[0]];
    expect(rankNodesByLowestLinkWeight(domain, links, 'dest')).toEqual([
        { key: 'b', value: 0 },
        { key: 'a', value: 0 },
    ]);
    expect([...directionalTotals(['b', 'a'], links, 'dest')]).toEqual([
        ['b', 0],
        ['a', 0],
    ]);
    const graph = standaloneView(domain, links, true);
    expect(resolveDefinition('node-most-incoming-link')!.evaluate(graph).scene.emphasis.nodes).toEqual(['b']);
    expect(resolveDefinition('node-most-incoming-link-2')!.eligible(graph)).toBe(false);
});

it('isolates the last numeric path page per view and changes it for another stop or query', () => {
    const other = createTourSession(nodes, edges, true).view({ kind: 'visible', types: [] });
    const degree = 'path-node-2-degree';
    const name = 'path-node-2-name';
    const query = { ids: ['a', 'b', 'c'] };
    const first = resolveDefinition(degree)!.evaluate(view, query);
    expect(first.kind).toBe('ready');
    expect(resolveDefinition(name)!.evaluate(other, query).view).toBe(other);
    expect(resolveDefinition(degree)!.evaluate(view, query)).toBe(first);
    const different = resolveDefinition(name)!.evaluate(view, query);
    expect(different).not.toBe(first);
    expect(resolveDefinition(name)!.evaluate(view, { ids: ['a', 'b'] })).not.toBe(different);
});
