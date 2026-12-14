import { afterEach, expect, it, vi } from 'vitest';
import { marieNetwork } from './helpers/marie-data';
import { parseEventRows } from '../src/data/event-list-adapter';
import { marieBoucher } from '../src/data/examples';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { applyNetworkFrame } from '../src/tour/adapters/network/apply';
import { createNetworkIds } from '../src/tour/adapters/network/ids';
import { projectNetwork } from '../src/tour/adapters/network/project';
import { closenessPageAt, resolveDefinition } from '../src/tour/registry';
import { TOUR_PALETTE } from '../src/tour-palette';
import { createTourSession } from '../src/tour/session';
import { sourceSession } from '../src/tour/resolve-page';
import { toCanonicalNetwork } from '../src/vistorian/canonical-network';
import { DirectRenderer } from '../src/vistorian/direct-renderer';
import { createIdMapping } from '../src/vistorian/id-mapping';

afterEach(() => {
    vi.restoreAllMocks();
});

const parsed = marieNetwork();
const canonical = toCanonicalNetwork(parsed);
const data = toVistorianDataSet(parsed);
const nodes = convertVistorianNodeData(data);
const links = convertVistorianLinkData(data);

it.each(['neighboring-node-neighbor', 'neighboring-node-proportion-neighbor'])(
    '%s emphasizes only the external neighbors of Marie, keeping their connecting events',
    (slide) => {
        const ids = createNetworkIds(canonical, nodes, links);
        const view = createTourSession(nodes, links, true).view({ kind: 'visible', types: [] });
        const page = resolveDefinition(slide)!.evaluate(view, { ids: ['2'] });
        const focus = projectNetwork(page.scene, view, ids).focus!;
        const center = 'marie-node-2';
        const neighbors = new Set<string>();
        for (const { source, target } of canonical.links) {
            if (source === center) neighbors.add(target);
            if (target === center) neighbors.add(source);
        }
        neighbors.delete(center);
        const outside = new Set<string>();
        const events = new Set<string>();
        for (const { id, source, target } of canonical.links) {
            if (neighbors.has(source) === neighbors.has(target)) continue;
            const other = neighbors.has(source) ? target : source;
            if (other === center) continue;
            events.add(id);
            outside.add(other);
        }
        expect(outside.size).toBe(75);
        expect(page.caption).toContain(slide.includes('proportion') ? '39.89%' : '75 external neighbors');
        expect(new Set(focus.emphasizedNodeIds)).toEqual(outside);
        expect(new Set(focus.linkIds)).toEqual(events);
        expect(focus.nodeIds).toHaveLength(90);
        for (const id of focus.nodeIds) {
            expect(focus.nodeColors?.[id]).toBe(outside.has(id) ? TOUR_PALETTE.primary : TOUR_PALETTE.primaryLight);
        }
    },
);

it('keeps the two same-day events after skipped Marie row 178 distinct in the analysis tables', () => {
    const ids = createNetworkIds(canonical, nodes, links);
    expect(parsed.skippedRows).toEqual([178]);
    expect(
        links
            .slice(176, 178)
            .map((edge) => [
                edge.id,
                nodes[Number(edge.origin)].name,
                nodes[Number(edge.dest)].name,
                edge.time?.toISOString(),
                edge.type,
            ]),
    ).toEqual([
        ['176', 'Jean Boucher', 'Marie Boucher', '1667-11-27T00:00:00.000Z', 'Famille'],
        ['177', 'Jean Boucher', 'Marie Boucher', '1667-11-27T00:00:00.000Z', 'Commerce'],
    ]);
    expect(ids.edges.internalToExternal.get('176')).toBe('marie-link-177');
    expect(ids.edges.externalToInternal.get('marie-link-178')).toBe('177');
    expect(ids.nodes.internalToExternal.get('103')).toBe('marie-node-103');
});

it('refuses mismatched event order, endpoints, times, weights, and missing external IDs', () => {
    const swapped = links.slice();
    [swapped[176], swapped[177]] = [links[177], links[176]];
    expect(() => createNetworkIds(canonical, nodes, swapped)).toThrow(/176/);
    for (const field of [
        { origin: '2' },
        { dest: '0' },
        { time: new Date(0) },
        { weight: 2 },
        { type: 'Commerce' },
        { _lid: 177 },
    ]) {
        const changed = links.slice();
        changed[176] = { ...links[176], ...field };
        expect(() => createNetworkIds(canonical, nodes, changed)).toThrow(/176/);
    }
    const broken = { ...canonical, links: [{ ...canonical.links[0], id: '' }, ...canonical.links.slice(1)] };
    expect(() => createNetworkIds(broken, nodes, links)).toThrow(/ID/i);
    const orphan = { ...parsed.links[0], target: 'missing' };
    expect(() => toVistorianDataSet({ ...parsed, links: [orphan] })).toThrow(/missing/);
});

it('projects exact parallel events by original row number even when the first event is hidden', () => {
    const events = parseEventRows(
        marieBoucher,
        ['01', '02', '02'].map((day) => ({
            Sender: 'A',
            Receiver: 'B',
            Date: day + '/01/1660',
        })),
    );
    const source = toVistorianDataSet(events);
    const people = convertVistorianNodeData(source);
    const edges = convertVistorianLinkData(source).map(({ origin, dest, time, weight }) => ({
        origin,
        dest,
        time,
        weight,
    }));
    const ids = createNetworkIds(toCanonicalNetwork(events), people, edges);
    const day = Date.UTC(1660, 0, 2);
    const view = createTourSession(people, edges, true).view({ kind: 'visible', types: [], range: [day, day] });
    const { scene } = closenessPageAt(view, 0);
    const frame = projectNetwork(scene, view, ids);
    expect(frame.range).toEqual([day, day]);
    expect(frame.focus).toMatchObject({
        nodeIds: ['marie-node-0', 'marie-node-1'],
        linkIds: ['marie-link-1', 'marie-link-2'],
        emphasizedNodeIds: ['marie-node-0'],
        emphasizedLinkIds: [],
        linkMode: 'exact',
    });
    expect(frame.focus?.contextLinkIds).toBeUndefined();
    const chosen = { ...scene, emphasis: { nodes: [], edges: ['0->1#2'] } };
    expect(projectNetwork(chosen, view, ids).focus?.emphasizedLinkIds).toEqual(['marie-link-2']);
    ids.edges.internalToExternal.delete('0->1#2');
    expect(() => projectNetwork(scene, view, ids)).toThrow(/0->1#2/);
    ids.nodes.internalToExternal.delete('1');
    expect(() => projectNetwork(scene, view, ids)).toThrow(/node.*1/);
});

it('removes all stale viewer styles and restores the full history while preserving user selection', () => {
    const renderer = new DirectRenderer({ containerId: 'network' });
    const selectedNodes = { nodes: [canonical.nodes[2]], links: [] };
    const state: Record<string, unknown> = { network: canonical, selectedNodes };
    const setParam = vi.fn((name: string, value: unknown) => {
        state[name] = value;
    });
    Object.assign(renderer, { viewer: { state, setParam } });
    renderer.setSemanticFocus({
        nodeIds: [],
        linkIds: [],
        contextLinkIds: [],
        nodeColors: { 'marie-node-2': 'red' },
        linkOpacities: { 'marie-link-0': 0.7 },
    });
    renderer.setNodeColorOverrides({ 'marie-node-2': 'red' });
    renderer.setSelectionHalos({ 'marie-node-2': 'red' });
    renderer.setTemporalInactiveNodes(['marie-node-0']);
    renderer.setTimeRange(1, 1);
    const ids = createNetworkIds(canonical, nodes, links);
    const view = createTourSession(nodes, links, true).view({ kind: 'visible', types: [] });
    const page = closenessPageAt(view, 0);
    const frame = projectNetwork(page.scene, view, ids);
    applyNetworkFrame(renderer, frame);
    expect(state).toMatchObject({
        time: [Date.parse(canonical.time!.min), Date.parse(canonical.time!.max)],
        tourFocusActive: true,
        tourEmphasis: { nodes: [canonical.nodes[103]], links: [] },
    });
    for (const key of [
        'tourNodeColors',
        'tourLinkOpacities',
        'tourLinkContext',
        'nodeClusterColors',
        'selectionHaloColors',
        'temporalInactiveNodes',
    ]) {
        expect(state[key], key).toEqual({});
    }
    const calls = setParam.mock.calls.length;
    applyNetworkFrame(renderer, frame);
    expect(setParam).toHaveBeenCalledTimes(calls);
    const empty = projectNetwork(
        { ...page.scene, focus: { nodes: [], edges: [] }, emphasis: { nodes: [], edges: [] } },
        view,
        ids,
    );
    applyNetworkFrame(renderer, empty);
    expect(state.tourFocusActive).toBe(true);
    expect(state.tourFocus).toEqual({ nodes: [], links: [] });
    applyNetworkFrame(renderer, projectNetwork(closenessPageAt(view, 999).scene, view, ids));
    expect(state.tourFocusActive).toBe(false);
    expect(state.tourEmphasis).toEqual({ nodes: [], links: [] });
    expect(state.selectedNodes).toBe(selectedNodes);
    expect(setParam.mock.calls.map(([key]) => key)).not.toContain('selectedNodes');
});

it('does not send a time command for a timeless network', () => {
    const staticNetwork = {
        ...canonical,
        time: undefined,
        links: canonical.links.map((edge) => ({ ...edge, time: undefined })),
    };
    const staticLinks = links.map((link) => ({ ...link, time: undefined }));
    const ids = createNetworkIds(staticNetwork, nodes, staticLinks);
    const view = createTourSession(nodes, staticLinks, true).view({ kind: 'visible', types: [], range: [0, 0] });
    expect(projectNetwork(closenessPageAt(view, 0).scene, view, ids).range).toBeUndefined();
});

it('shares one ranking across directed pages and recomputes it for direction and time changes', () => {
    const people = ['2', '10', '30', '1'].map((id, _nid) => ({ id, _nid, name: id }));
    const edges = ['2', '10', '30'].map((origin, i) => ({
        id: String(i),
        origin,
        dest: '1',
        weight: 1,
        time: new Date(i),
    }));
    const ids = {
        nodes: createIdMapping(
            people.map((n) => 'n' + n.id),
            people.map((n) => n.id),
        ),
        edges: createIdMapping(
            edges.map((e) => 'e' + e.id),
            edges.map((e) => e.id),
        ),
    };
    const session = sourceSession(people, edges, true, 'events');
    const scope = { kind: 'visible' as const, types: [] };
    const view = session.view(scope);
    const closeness = vi.spyOn(require('ngraph.centrality'), 'closeness');
    const slide = 'highest-closeness-centrality';
    const focus = (suffix: string, graph = view) =>
        projectNetwork(resolveDefinition(slide + suffix)!.evaluate(graph).scene, graph, ids).focus;
    const winners = ['', '-2', '-3'].map((suffix) => focus(suffix)?.emphasizedNodeIds);
    winners.push(projectNetwork(closenessPageAt(view, 3).scene, view, ids).focus?.emphasizedNodeIds);
    expect(winners).toEqual([['n10'], ['n2'], ['n30'], ['n1']]);
    expect(closeness).toHaveBeenCalledTimes(1);
    const undirected = sourceSession(people, edges, false, 'events').view(scope);
    expect(focus('', undirected)?.emphasizedNodeIds).toEqual(['n1']);
    expect(closeness).toHaveBeenCalledTimes(2);
    const filtered = session.view({ ...scope, range: [1, 1] });
    expect(focus('', filtered)?.linkIds).toEqual(['e1']);
    expect(focus('-3', filtered)).toBeUndefined();
    expect(closeness).toHaveBeenCalledTimes(3);
});

it('emphasizes only the Marie winner and keeps all incident events without a DynamicGraph lookup', () => {
    const ids = createNetworkIds(canonical, nodes, links);
    const view = sourceSession(nodes, links, true, 'events').view({ kind: 'visible', types: [] });
    const page = resolveDefinition('highest-closeness-centrality')!.evaluate(view);
    const focus = projectNetwork(page.scene, view, ids).focus!;
    expect(focus.emphasizedNodeIds).toEqual(['marie-node-103']);
    expect(focus.linkIds).toEqual(
        canonical.links
            .filter((edge) => edge.source === 'marie-node-103' || edge.target === 'marie-node-103')
            .map((edge) => edge.id),
    );
});

it('indexes emphasized IDs once for a large network frame', () => {
    const renderer = new DirectRenderer({ containerId: 'network' });
    const state: any = { network: canonical };
    Object.assign(renderer, {
        viewer: {
            state,
            setParam: (name: string, value: unknown) => {
                state[name] = value;
            },
        },
    });
    const ids = canonical.links.map((link) => link.id);
    let reads = 0;
    const observed = new Proxy(ids, {
        get(target, key, receiver) {
            if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
            return Reflect.get(target, key, receiver);
        },
    });
    renderer['applySemanticFocus']({ nodeIds: [], linkIds: ids, emphasizedLinkIds: observed });
    expect(state.tourEmphasis.links).toEqual(canonical.links);
    expect(reads).toBeLessThanOrEqual(ids.length * 2);
});

it('projects member-only groups and precise edge emphasis to viewer IDs', () => {
    const ids = createNetworkIds(canonical, nodes, links);
    const view = sourceSession(nodes, links, true, 'events').view({ kind: 'visible', types: [] });
    const region = resolveDefinition('node-number-regional')!.evaluate(view, { ids: ['0', '2'] });
    expect(projectNetwork(region.scene, view, ids).focus).toMatchObject({
        nodeIds: ['marie-node-0', 'marie-node-2'],
        linkIds: [],
    });
    const strongest = resolveDefinition('strongest-link')!.evaluate(view);
    expect(projectNetwork(strongest.scene, view, ids).focus?.emphasizedLinkIds).toEqual([canonical.links[0].id]);
});
