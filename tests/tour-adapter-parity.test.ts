import { expect, it } from 'vitest';
import bookmarks from '../assets/walkthroughs/bookmarked.json';
import library from '../assets/walkthroughs/library.json';
import legacy from './fixtures/legacy-weighted-tour.json';
import type { LinkItem, NodeItem } from '../src/interfaces';
import { tourCatalog } from '../src/tour-catalog';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { createNetworkIds } from '../src/tour/adapters/network/ids';
import { projectNetwork } from '../src/tour/adapters/network/project';
import type { PageQuery } from '../src/tour/family';
import { pageRequest } from '../src/tour/request';
import { sourceSession } from '../src/tour/resolve-page';
import type { ResolvedPage } from '../src/tour/scene';
import type { CanonicalNetwork } from '../src/vistorian/canonical-network';

// Four dense communities. A→E has four shortest paths, A→G only one.
// A→B has two events, and B→A is a third, independently identifiable event.
const blocks = ['abcd', 'efgh', 'ijkl', 'mnop'];
const names = [...blocks.join('')];
const pairs = [
    'ab',
    ...blocks.flatMap((block) => [...block].flatMap((a) => [...block].filter((b) => a !== b).map((b) => a + b))),
    'be',
    'ce',
    'de',
    'af',
    'hi',
    'lm',
    'pa',
];
const times = [1, 2, 3, 4, 5, 6];

function freeze<T>(input: T): T {
    if (input && typeof input === 'object') {
        Object.values(input).forEach(freeze);
        Object.freeze(input);
    }
    return input;
}

const nodes: NodeItem[] = freeze(names.map((id, _nid) => ({ id, name: id.toUpperCase(), _nid })));
const places = freeze(nodes.map((node, i) => ({ ...node, lat: 50 + i / 4, lon: 4 + i / 5 })));
const edges: LinkItem[] = freeze(
    pairs.map(([origin, dest], i) => ({
        id: 'row-' + i,
        _lid: i,
        origin,
        dest,
        weight: i ? i : 100,
        type: i % 2 ? 'x' : 'y',
        time: new Date(i < 4 ? i + 1 : i < 13 ? 5 : 6),
    })),
);
const graph = freeze({
    directed: true,
    nodeArrays: { id: names, label: nodes.map((node) => node.name) },
    linkArrays: {
        id: pairs.map((_, i) => 'presence-' + i),
        source: pairs.map((p) => p[0]),
        target: pairs.map((p) => p[1]),
    },
    timeArrays: {
        unixTime: times,
        links: times.map((t) => edges.flatMap((edge, i) => (edge.time!.getTime() === t ? ['presence-' + i] : []))),
    },
});
const values = times.map((t) => new Date(t).toISOString());
const network: CanonicalNetwork = freeze({
    id: 'parity',
    directed: true,
    linkTypes: ['x', 'y'],
    time: { field: '_time', values, min: values[0], max: values[5] },
    nodes: names.map((n) => ({ id: 'person-' + n, label: n.toUpperCase(), data: {} })),
    links: pairs.map(([a, b], i) => ({
        id: 'event-' + (90 + i),
        source: 'person-' + a,
        target: 'person-' + b,
        directed: true,
        weight: edges[i].weight,
        linkType: edges[i].type,
        time: edges[i].time!.toISOString(),
        data: {},
    })),
});
const ids = createNetworkIds(network, nodes, edges);
const rendered = new Map(network.links.map((event) => [event.id, event]));
const session = sourceSession(nodes, edges, true, 'events', graph);
const mapped = sourceSession(places, edges, true, 'events', graph);
const visible = { kind: 'visible', types: [] } as const;
const path = ['a', 'b', 'c', 'd'];
const groups = { a: ['a', 'b', 'c'], b: ['e', 'f', 'g'] };
const geographic = new Set(['geographic-position', 'node-geography', 'farthest-node-neighbor']);
const gaps = new Set([
    'link-weight-outlier-top',
    'link-weight-outlier-bottom',
    'link-sum-outlier-top',
    'link-sum-outlier-bottom',
    'neighboring-link-weight-proportion-neighbor',
]);
const catalog = library.children[0].children.filter(({ name }) => !gaps.has(name));

function selection(name: string, scope: string): PageQuery {
    switch (scope) {
        case 'path':
            return { ids: path, tourName: 'follow-a-path' };
        case 'region':
            return { ids: groups.a, tourName: 'subgraph-overview' };
        case 'two-subgraphs':
            return { ids: [], groups, tourName: 'two-subgraphs-comparison' };
        case 'two-nodes':
            if (name === 'shortest-path-minimum-weight') return { ids: ['a', 'g'], tourName: 'two-nodes-comparison' };
            if (name === 'direct-connection') return { ids: ['a', 'b'], tourName: 'two-nodes-comparison' };
            return { ids: ['a', 'e'], tourName: 'possible-paths-between-two-nodes' };
        case 'nodes':
        case 'node':
            return { ids: ['a'], tourName: 'ego-network-analysis' };
        default:
            return {
                ids: [],
                tourName: name.startsWith('temporal-') ? 'temporal-network-exploration' : 'network-overview',
            };
    }
}

function checkNetwork({ scene, view }: ResolvedPage) {
    const frame = projectNetwork(scene, view, ids);
    const node = (key: string) => ids.nodes.externalToInternal.get(key);
    const event = (key: string) => ids.edges.externalToInternal.get(key);
    expect(frame.range).toEqual(scene.time?.range ?? [1, 6]);
    expect(frame.inactive.map(node)).toEqual(scene.time?.inactive ?? []);
    expect(new Set(Object.keys(frame.clusters).map(node))).toEqual(new Set(scene.clusterByNode?.keys()));
    if (scene.focus === 'neutral') {
        expect(frame.focus).toBeUndefined();
        expect(frame.halos).toEqual({});
        return frame;
    }
    const focus = frame.focus!;
    expect(focus.nodeIds.map(node)).toEqual(scene.focus.nodes);
    expect(focus.linkIds.map(event)).toEqual(scene.focus.edges);
    expect(focus.emphasizedNodeIds?.map(node)).toEqual(scene.emphasis.nodes);
    expect(focus.emphasizedLinkIds?.map(event)).toEqual(scene.emphasis.edges);
    expect(focus.contextLinkIds?.map(event)).toEqual(scene.contextEdges);
    for (const key of ['nodeColors', 'nodeOpacities', 'linkColors', 'linkOpacities'] as const) {
        const unmap = key.startsWith('node') ? node : event;
        const restored = Object.fromEntries(Object.entries(focus[key] ?? {}).map(([id, value]) => [unmap(id), value]));
        expect(restored).toEqual(scene.paint?.[key] ?? {});
    }
    const selected = scene.selection;
    const halos =
        selected?.kind === 'two-subgraphs'
            ? [...selected.groups.a, ...selected.groups.b]
            : selected?.kind === 'two-nodes'
            ? selected.nodeIds
            : [];
    expect(new Set(Object.keys(frame.halos).map(node))).toEqual(new Set(halos));
    for (const key of new Set([
        ...focus.linkIds,
        ...(focus.contextLinkIds ?? []),
        ...(focus.emphasizedLinkIds ?? []),
    ])) {
        const edge = view.edgeById.get(event(key)!)!;
        const link = rendered.get(key)!;
        expect([node(link.source), node(link.target), link.weight]).toEqual([edge.origin, edge.dest, edge.weight]);
    }
    return frame;
}

function checkMap({ scene, view }: ResolvedPage) {
    const clusters = scene.clusterByNode && projectNetwork(scene, view, ids).clusters;
    for (const mode of ['static', 'interactive'] as const) {
        const plan = projectGeo(scene, view, mode);
        expect(plan.missingNodeIds).toEqual([]);
        if (scene.subject === 'overview') expect(plan.focus).toBeUndefined();
        else {
            expect(plan.focus?.links.map(view.idOf) ?? []).toEqual(scene.subject.edges);
            const expected = new Set(scene.subject.nodes);
            for (const id of scene.subject.edges) {
                const edge = view.edgeById.get(id)!;
                expected.add(edge.origin);
                expected.add(edge.dest);
            }
            expect(new Set(plan.focus?.nodeIds)).toEqual(expected);
        }
        for (const layer of plan.layers) {
            if (clusters && layer.id.includes('-layer-cluster-')) {
                for (const { id } of layer.locations) {
                    expect(clusters[ids.nodes.internalToExternal.get(id)!]).toBe(layer.colors.locationCircles?.inner);
                }
            }
            const members = new Set(layer.locations.map((n) => n.id));
            const missing = layer.flows.filter((e) => !members.has(e.origin) || !members.has(e.dest));
            expect(missing, layer.id).toEqual([]);
            expect(layer.flows.every((e) => view.edgeById.get(e.id!) === e)).toBe(true);
            expect(layer.locations.every((n) => view.nodeById.get(n.id) === n)).toBe(true);
        }
    }
}

it('covers every implemented library ID', () => {
    expect(new Set(catalog.map((item) => item.name)).size).toBe(166);
});
it.each(catalog)('$name projects the same evidence and original endpoints', ({ name, scope }) => {
    const query = freeze(selection(name, scope));
    const filter = name.startsWith('temporal-') ? { kind: 'history' as const, types: [] } : visible;
    const request = pageRequest(name, session, filter, query)!;
    const geo = pageRequest(name, mapped, filter, query)!;
    expect(geo.eligible()).toBe(true);
    const page = geo.evaluate();
    expect(page.kind).toBe('ready');
    expect(page.caption.trim()).not.toBe('');
    expect(page.caption).not.toMatch(/NaN|undefined|Infinity|Invalid Date/);
    checkMap(page);
    expect(request.eligible()).toBe(!geographic.has(name));
    const plain = request.evaluate();
    expect(plain.kind).toBe(geographic.has(name) ? 'unavailable' : 'ready');
    expect(request.evaluate()).toBe(plain);
    if (!geographic.has(name)) {
        expect(plain.scene.focus).toEqual(page.scene.focus);
        expect(plain.scene.emphasis).toEqual(page.scene.emphasis);
    }
    checkNetwork(plain);
});

it.each([
    ['name', []],
    ['degree', ['event-92', 'event-95', 'event-97', 'event-98', 'event-99', 'event-102', 'event-140']],
    ['outside-neighbors', ['event-140']],
    ['next-link', ['event-99']],
] as const)('projects the numeric third stop and its %s detail', (kind, evidence) => {
    const id = 'path-node-2-' + kind;
    const query = { ids: path, tourName: 'follow-a-path' };
    const page = pageRequest(id, session, visible, query)!;
    expect(page.eligible()).toBe(true);
    const focus = checkNetwork(page.evaluate()).focus!;
    expect(focus.emphasizedNodeIds).toEqual(['person-c']);
    expect(focus.emphasizedLinkIds).toEqual(evidence);
    checkMap(pageRequest(id, mapped, visible, query)!.evaluate());
});

it('distinguishes directed parallel events from the reverse event and from the chosen hop', () => {
    const show = (name: string, selected: string[]) => {
        const page = pageRequest(name, session, visible, { ids: selected })!.evaluate();
        return checkNetwork(page).focus!;
    };
    expect(show('direct-connection', ['a', 'b']).linkIds).toEqual(['event-90', 'event-91']);
    expect(show('direct-connection', ['b', 'a']).linkIds).toEqual(['event-94']);
    expect(show('path-node-a-next-link', path).emphasizedLinkIds).toEqual(['event-91']);
    expect(show('path-node-count', path).linkIds).toEqual(['event-91', 'event-95', 'event-99']);
    expect(pageRequest('path-node-3-next-link', session, visible, { ids: path })!.eligible()).toBe(false);
    expect(show('strongest-link', []).emphasizedLinkIds).toEqual(['event-90']);
});

it('keeps partial comparisons and route candidates separate from the previous complete selection', () => {
    function preview(name: string, query: PageQuery) {
        const page = pageRequest(name, session, visible, freeze(query))!.evaluate();
        expect(page.kind).toBe('ready');
        checkMap(pageRequest(name, mapped, visible, query)!.evaluate());
        return checkNetwork(page);
    }
    const pair = preview('pair-selection', { ids: ['b'] });
    expect(pair.focus?.nodeIds).toEqual(['person-b']);
    expect(Object.keys(pair.halos)).toEqual(['person-b']);
    expect(pair.focus?.linkIds).toEqual([]);
    const group = preview('subgraph-selection', { ids: [], groups: { a: ['a', 'b'], b: [] } });
    expect(group.focus?.nodeIds).toEqual(['person-a', 'person-b']);
    expect(Object.keys(group.halos)).toEqual(['person-a', 'person-b']);
    expect(group.focus?.linkIds).toEqual([]);
    expect(preview('path-node-count', { ids: [], editing: true }).focus).toBeUndefined();
    const draft = preview('path-node-count', { ids: ['a'], editing: true, candidateIds: ['b'] });
    expect(draft.halos).toEqual({});
    expect(draft.focus?.nodeIds).toEqual(['person-a', 'person-b']);
    expect(draft.focus?.linkIds).toEqual(['event-90', 'event-91']);
    expect(draft.focus?.emphasizedNodeIds).toEqual(['person-a']);
});

it('replays period, extension and full-history commands from the original six observations', () => {
    const show = (name: string) =>
        checkNetwork(
            pageRequest(
                name,
                session,
                { kind: 'history', types: [] },
                { ids: [], tourName: 'temporal-network-exploration' },
            )!.evaluate(),
        );
    expect(show('temporal-initial-link-number').range).toEqual([1, 1]);
    expect(show('temporal-most-dense-period').range).toEqual([1, 2]);
    expect(show('average-degree-centrality').range).toEqual([1, 6]);
    const second = show('temporal-most-connected-node-second');
    expect(second.range).toEqual([3, 4]);
    expect(second.focus?.emphasizedNodeIds).toEqual(['person-a']);
    expect(second.focus?.linkIds).toEqual(['event-92', 'event-93']);
    expect(second.inactive).toEqual(['b', ...'efghijklmnop'].map((id) => 'person-' + id));
    expect(show('temporal-least-dense-period').range).toEqual([5, 6]);
    expect(show('temporal-time-span')).toMatchObject({ range: [1, 6], inactive: [] });
});

it('resolves every template position and both levels of explicit More about links in their parent tour', () => {
    const definitions = new Map(catalog.map((item) => [item.name, item.scope]));
    let main = 0;
    const slideExtras = new Set<string>();
    const sectionExtras = new Set<string>();
    for (const tour of tourCatalog) {
        function project(name: string) {
            const query = freeze({ ...selection(name, definitions.get(name)!), tourName: tour.name });
            const scope =
                tour.name === 'temporal-network-exploration' ? { kind: 'history' as const, types: [] } : visible;
            const request = pageRequest(name, geographic.has(name) ? mapped : session, scope, query)!;
            expect(request.eligible(), tour.name + ' / ' + name).toBe(true);
            const page = request.evaluate();
            expect(page.kind, name).toBe('ready');
            if (geographic.has(name)) checkMap(page);
            else checkNetwork(page);
        }
        for (const section of tour.children) {
            for (const slide of section.children) {
                main++;
                project(slide.name);
                for (const id of slide.moreAbout ?? []) {
                    slideExtras.add(id);
                    project(id);
                }
            }
            for (const id of section.moreAbout?.allow ?? []) {
                sectionExtras.add(id);
                project(id);
            }
        }
    }
    expect(main).toBe(105);
    expect(slideExtras.has('temporal-initial-link-number')).toBe(true);
    expect(sectionExtras.has('average-degree-centrality')).toBe(true);
});

it('reopens a legacy weighted page in bookmarks and custom tours with the same source event', () => {
    const saved = legacy.children.flatMap((s) => s.children).find((page) => page.name === 'strongest-link')!;
    for (const tourName of [legacy.name, bookmarks.name, 'custom']) {
        const page = pageRequest(saved.name, session, visible, { ids: [], tourName })!.evaluate();
        expect(page.caption).toMatch(/100.*A.*B/);
        expect(checkNetwork(page).focus?.emphasizedLinkIds).toEqual(['event-90']);
    }
});
