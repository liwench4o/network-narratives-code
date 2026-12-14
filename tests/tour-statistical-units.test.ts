import { expect, it } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { tourCatalog } from '../src/tour-catalog';
import { resolveDefinition } from '../src/tour/registry';
import { sourceSession } from '../src/tour/resolve-page';
import { getVisibleWalkthroughForDataset } from '../src/walkthrough-util';

const nodes = [...'ABCD'].map((id, _nid) => ({ id, name: id, _nid }));
const scope = { kind: 'visible', types: [] } as const;
const edge = (id: string, weight: number): LinkItem => ({ id, origin: id[0], dest: id[1], weight });
const internal = Array.from({ length: 13 }, (_, i) => edge((i % 2 ? 'BA' : 'AB') + i, i + 1));
const links = [...internal, edge('BC', 3)];
const events = sourceSession(nodes, links, true, 'events').view(scope);
const groups = { a: ['A', 'B'], b: ['C', 'D'] };
const page = (id: string, ids = groups.a) =>
    resolveDefinition(id)!.evaluate(events, { ids, groups, hasMeaningfulLinkWeights: true });

it('uses unordered pairs and every event in weighted, untimed Vistorian views and their induced graphs', () => {
    expect(page('network-density').caption).toContain('233.33 events per 100 node pairs');
    const local = page('subgraph-density');
    expect(local.caption).toContain('1300.00 events per 100 node pairs');
    expect(local.scene.focus).toMatchObject({ edges: internal.map((l) => l.id) });
    expect(page('subgraph-density-comparison').caption).toContain('1066.67 more events per 100 node pairs');
    expect(page('subgraph-density-comparison', groups.b).caption).toContain('233.33 fewer events per 100 node pairs');
    expect(page('subgraph-density-comparison', [...groups.a, ...groups.b]).caption).toMatch(
        /same.*events per 100 node pairs/i,
    );
    for (const id of ['network-density', 'subgraph-density', 'subgraph-density-comparison']) {
        expect(page(id).caption).not.toMatch(/%|percentage|density/i);
    }
});

it('reports the same internal event rates for groups, including an empty pair', () => {
    expect(page('number-of-links-a').caption).toMatch(/13 internal events.*1300\.00 events per 100 node pairs/);
    expect(page('number-of-links-b').caption).toMatch(/0 internal events.*0\.00 events per 100 node pairs/);
    const loops = sourceSession(nodes, [edge('AA', 1), edge('AB', 1)], true, 'events').view(scope);
    expect(resolveDefinition('number-of-links-a')!.evaluate(loops, { ids: [], groups }).caption).toContain(
        '200.00 events per 100 node pairs',
    );
    for (const id of ['subgraph-density', 'subgraph-density-comparison']) {
        expect(resolveDefinition(id)!.evaluate(loops, { ids: ['A'] }).caption).toMatch(/at least two nodes/i);
    }
});

it('keeps the event unit when no time field or weights trigger the count-based ranking pages', () => {
    const tour = tourCatalog.find((t) => t.name === 'network-overview')!;
    const capabilities = analyzeDatasetCapabilities({ directed: true }, nodes, links);
    const title = (network: boolean) =>
        getVisibleWalkthroughForDataset(tour, network, capabilities)
            .children.flatMap((s) => s.children)
            .find((s) => s.name === 'network-density')?.title;
    expect(title(true)).toMatch(/events per 100 node pairs/i);
    expect(title(false)).toMatch(/density/i);
});

it.each(['flow', 'events'] as const)('reports the actual highlighted share and cutoff ties on %s', (source) => {
    const all = [...'ABCDEFGHIJKLMNO'].map((id, _nid) => ({ id, name: id, _nid }));
    const view = sourceSession(all, [edge('AB', 1), edge('CD', 2)], true, source).view(scope);
    for (const side of ['top', 'bottom']) {
        const p = resolveDefinition('node-degree-outlier-' + side)!.evaluate(view, {
            ids: [],
            hasMeaningfulLinkWeights: true,
        });
        expect(p.scene.emphasis.nodes).toHaveLength(2);
        expect(p.caption).toContain('13.33%');
        expect(p.caption).toMatch(/ties at the cutoff/);
    }
});

it('keeps gross total rankings separate from the sign of net flow', () => {
    const view = sourceSession(nodes, [edge('AB', 100), edge('BC', 99), edge('AD', 80)], true, 'flow').view(scope);
    for (const [id, ids, description] of [
        ['largest-link-gain', ['B'], /highest total incoming link weight \(100\)/],
        ['largest-link-loss', ['A'], /highest total outgoing link weight \(180\)/],
        ['node-link-gain', ['B', 'C', 'D'], /net flow gain/],
        ['node-link-loss', ['A'], /net flow loss/],
    ] as const) {
        const p = resolveDefinition(id)!.evaluate(view);
        expect(p.scene.emphasis.nodes).toEqual(ids);
        expect(p.caption).toMatch(description);
    }
});

it('applies the event unit to nested legacy pages without changing the saved template', () => {
    const tour = tourCatalog.find((t) => t.name === 'network-overview')!;
    const template = tour.children.flatMap((s) => s.children).find((s) => s.name === 'network-density')!;
    const legacy = { ...template, requires: undefined, children: undefined };
    const subgraph = { ...legacy, name: 'subgraph-density', title: 'Subgraph density' };
    const source = { ...tour, children: [{ ...tour.children[0], children: [{ ...legacy, children: [subgraph] }] }] };
    const caps = analyzeDatasetCapabilities({ directed: true }, nodes, links);
    const network = getVisibleWalkthroughForDataset(source, true, caps).children[0].children[0];
    expect(network.title).toMatch(/events per 100 node pairs/i);
    expect(network.children?.[0].title).toMatch(/events per 100 node pairs/i);
    expect(source.children[0].children[0].title).toBe('Network density');
});
