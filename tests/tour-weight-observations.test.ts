import { expect, it } from 'vitest';
import { parseFlowmapRows } from '../src/data/flowmap-adapter';
import { getFlowMagnitude } from '../src/geo-flow-util';
import type { LinkItem } from '../src/interfaces';
import { getSubgraphStats } from '../src/tour-metrics';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { nodeFacts, rankedNodes } from '../src/tour/families/connectivity';
import { pageAvailability } from '../src/tour/page-availability';
import { routeCandidates, routeFacts } from '../src/tour/families/route';
import { resolveDefinition } from '../src/tour/registry';
import { sourceSession } from '../src/tour/resolve-page';
import type { GraphView } from '../src/tour/graph-view';

const nodes = [...'ABCDE'].map((id, i) => ({ id, name: id, _nid: i, lat: 52, lon: 4 + i }));
const scope = { kind: 'visible', types: [] } as const;
const edge = (id: string, weight: unknown, type = 'x'): LinkItem => ({
    id,
    origin: id[0],
    dest: id[1],
    weight: weight as number,
    type,
});
const graph = (rows: LinkItem[]) => sourceSession(nodes, rows, true, 'flow').view(scope);
const page = (view: GraphView, id: string, ids: string[] = []) => resolveDefinition(id)!.evaluate(view, { ids });

it('keeps all-missing map pairs distinct from zero while retaining topology, order and safe magnitudes', () => {
    const { links } = parseFlowmapRows(nodes, [
        { origin: 'A', dest: 'D', weight: '' },
        { origin: 'A', dest: 'D', weight: 'NaN' },
        { origin: 'A', dest: 'E', weight: '-1' },
        { origin: 'A', dest: 'E', weight: null },
        { origin: 'B', dest: 'D', weight: '0' },
    ]);
    expect(links.map((l) => l._lid)).toEqual([0, 1, 2]);
    expect(links[0].weight).toBeNaN();
    expect(links.slice(1).map((l) => l.weight)).toEqual([-1, 0]);
    expect(links.map(getFlowMagnitude)).toEqual([0, -1, 0]);
    expect(getFlowMagnitude(edge('AD', Infinity))).toBe(0);
    expect(analyzeDatasetCapabilities({ directed: true }, nodes, links.slice(0, 2)).hasMeaningfulLinkWeights).toBe(
        false,
    );
    expect(nodeFacts(graph(links), 'D').incomingCount).toBe(2);
});

it('selects the highest observed endpoint and draws only finite evidence for both directions', () => {
    const view = graph([edge('AD', ' '), edge('AE', -1)]);
    for (const [id, node] of [
        ['node-most-incoming-link', 'E'],
        ['node-most-outgoing-link', 'A'],
        ['largest-link-gain', 'E'],
        ['largest-link-loss', 'A'],
    ]) {
        const p = page(view, id);
        expect(p.scene.emphasis.nodes, id).toEqual([node]);
        expect(p.scene.focus, id).toMatchObject({ edges: ['AE'] });
        for (const mode of ['static', 'interactive'] as const)
            expect(projectGeo(p.scene, view, mode).layers.at(-1)?.flows).toEqual([view.edgeById.get('AE')]);
    }
    expect(resolveDefinition('node-most-incoming-link-2')!.eligible(view)).toBe(false);
    expect(page(view, 'node-most-incoming-link-2').kind).toBe('unavailable');
    const zero = graph([edge('AD', null), edge('AE', -1), edge('BD', 0)]);
    expect(page(zero, 'node-most-incoming-link').scene.focus).toMatchObject({ edges: ['BD'] });
    expect(page(zero, 'average-link-weight').caption).toContain('-0.50');
    expect(page(zero, 'average-link-weight').scene.focus).toMatchObject({ edges: ['AE', 'BD'] });
});

it('keeps no-event nodes in the low rank but excludes an endpoint with only unknown values', () => {
    const view = graph([edge('AC', ''), edge('BD', 0)]);
    expect(rankedNodes(view, 'incomingWeight', 'asc').map((n) => n.id)).toEqual(['A', 'B', 'D', 'E']);
    expect(page(view, 'node-least-incoming-link-3').scene.focus).toMatchObject({ edges: ['BD'] });
    expect(page(view, 'node-least-incoming-link').scene.emphasis.nodes).toEqual(['A']);
});

it('never reports an all-missing sample as a measured zero, even after filtering', () => {
    const filtered = sourceSession(
        nodes,
        [edge('AB', ''), edge('AC', Infinity), edge('AE', 1, 'y')],
        true,
        'flow',
    ).view({ ...scope, types: ['x'] });
    for (const id of [
        'average-link-weight',
        'total-link-weight',
        'median-link-weight',
        'node-most-incoming-link',
        'node-least-incoming-link',
        'node-link-gain',
        'node-link-loss',
        'largest-link-gain',
        'largest-link-loss',
    ]) {
        expect(resolveDefinition(id)!.eligible(filtered), id).toBe(false);
        expect(page(filtered, id), id).toMatchObject({ kind: 'unavailable', scene: { focus: 'neutral' } });
    }
    const valid = graph([edge('AE', 0)]);
    expect(page(valid, 'average-link-weight')).toMatchObject({
        kind: 'ready',
        caption: expect.stringContaining('0.00'),
    });
    expect(page(valid, 'median-link-weight').scene.emphasis.edges).toEqual(['AE']);
    expect(page(valid, 'node-link-gain').scene.emphasis.nodes).toEqual([]);
});

it('applies the same observations to ego, regional totals and the standalone subgraph mean', () => {
    const links = [edge('AB', null), edge('AC', 4), edge('CA', 2), edge('AA', 0)];
    const view = graph(links);
    for (const [id, ids] of [
        ['link-weight-sum-node', ['A']],
        ['neighboring-link-weight-proportion', ['A']],
        ['total-link-weight-regional', ['A', 'B', 'C']],
        ['most-connected-node-regional-link-weight-ranking', ['A', 'B', 'C']],
    ] as const) {
        expect(page(view, id, [...ids]).scene.focus, id).toMatchObject({ edges: ['AC', 'CA', 'AA'] });
    }
    expect(page(view, 'link-weight-sum-node', ['B']).kind).toBe('unavailable');
    // The measured zero self-loop belongs to A and B's induced graph.
    expect(page(view, 'total-link-weight-regional', ['A', 'B']).scene.focus).toMatchObject({ edges: ['AA'] });
    expect(page(graph([links[0]]), 'total-link-weight-regional', ['A', 'B']).kind).toBe('unavailable');
    expect(getSubgraphStats(nodes, links, ['A', 'B', 'C'], false)).toMatchObject({
        linkCount: 4,
        averageLinkWeight: 2,
        totalLinkWeight: 6,
    });
});

it('treats rounding noise as balanced without losing a real microscopic flow or counting self-loops twice', () => {
    for (const sign of [1, -1]) {
        const view = graph([
            edge('AB', sign * 0.1),
            edge('CB', sign * 0.2),
            edge('BA', sign * 0.3),
            edge('DE', 1e-24),
            edge('DD', 1e12),
        ]);
        expect(nodeFacts(view, 'B').netWeight).toBe(0);
        expect(page(view, 'node-link-gain').scene.emphasis.nodes).toEqual([sign > 0 ? 'A' : 'C', 'E']);
        expect(page(view, 'node-link-loss').scene.emphasis.nodes).toEqual([sign > 0 ? 'C' : 'A', 'D']);
    }
});

it('does not read weights for topology, and shares one finite sample across ranking, routes, and captions per view', () => {
    let reads = 0;
    const links = [edge('AB', 2), edge('BC', 4), edge('AC', 6, 'y'), edge('AD', NaN)].map((e) => ({
        ...e,
        get weight() {
            reads++;
            return e.weight;
        },
    }));
    const session = sourceSession(nodes, links, true, 'flow');
    const view = session.view(scope);
    page(view, 'most-connected-node');
    expect(reads).toBe(0);
    expect(page(view, 'average-link-weight').caption).toContain('4.00');
    expect(reads).toBe(4);
    const route = routeFacts(view, ['A', 'B', 'C']);
    expect(route.networkMean).toBe(4);
    expect(route.mean).toBe(3);
    expect(routeFacts(view, ['A', 'D']).complete).toBe(false);
    page(view, 'median-link-weight');
    page(view, 'node-most-incoming-link');
    page(view, 'node-link-gain');
    expect(reads).toBe(4);
    const narrower = session.view({ ...scope, types: ['x'] });
    expect(routeFacts(narrower, ['A', 'B']).networkMean).toBe(3);
    expect(page(narrower, 'average-link-weight').caption).toContain('3.00');
});

it('keeps event counts independent from the presence of numeric weights', () => {
    const view = sourceSession(nodes, [edge('AB', ''), edge('CB', NaN), edge('CA', 1)], true, 'events').view(scope);
    const def = resolveDefinition('node-most-incoming-link')!;
    const q = { ids: [], hasMeaningfulLinkWeights: false };
    expect(def.eligible(view, q)).toBe(true);
    expect(def.evaluate(view, q).scene.focus).toMatchObject({ edges: ['AB', 'CB'] });
    expect(def.evaluate(view, { ...q, hasMeaningfulLinkWeights: true }).scene.focus).toMatchObject({ edges: ['CA'] });
});

it('distinguishes an unknown direction from an absent one and never labels an unmeasured path step as zero', () => {
    const view = graph([edge('AB', 2), edge('BC', NaN)]);
    const p = page(view, 'link-weight-sum-node', ['B']);
    expect(p.caption).toMatch(/2 incoming.*(?:no measured outgoing|outgoing.*unavailable)/i);
    expect(p.scene.focus).toMatchObject({ edges: ['AB'] });
    expect(page(view, 'link-weight-sum-node', ['A']).caption).toContain('0 incoming');
    const step = resolveDefinition('path-node-b-next-link')!.evaluate(view, { ids: ['A', 'B', 'C'], legacyPath: true });
    expect(step.caption).not.toContain('weight 0');
    expect(routeFacts(view, ['A', 'B', 'C']).mean).toBeUndefined();
});

it('prefers a measured parallel hop and falls back to unmeasured links only for topology', () => {
    const view = graph([edge('AB-blank', NaN), edge('AB-good', 3), edge('BC', 1)]);
    const route = routeFacts(view, ['A', 'B', 'C']);
    expect(route.edgeIds).toEqual(['AB-good', 'BC']);
    expect(route.mean).toBe(2);
    expect(page(view, 'shortest-path-summary', ['A', 'C']).scene.focus).toMatchObject({ edges: ['AB-good', 'BC'] });
});

it('distinguishes missing evidence from zero in optional pages and candidate links', () => {
    const view = graph([edge('AB', NaN), edge('CD', 4)]);
    const summary = resolveDefinition('most-connected-node-regional-link-weight-ranking')!;
    const q = { ids: ['A', 'B'] };
    expect(summary.evaluate(view, q).kind).toBe('unavailable');
    expect(pageAvailability(summary, view, q, 'extension')).toMatchObject({
        enabled: false,
        reason: 'missing-evidence',
    });
    const ratio = resolveDefinition('neighboring-link-weight-proportion')!;
    expect(pageAvailability(ratio, view, { ids: ['B'] }, 'extension')).toMatchObject({
        enabled: false,
        reason: 'missing-evidence',
    });
    expect(routeCandidates(view, ['A']).candidates[0].weight).toBeUndefined();
    expect(routeCandidates(graph([edge('AB', 0)]), ['A']).candidates[0].weight).toBe(0);
});
