import { describe, expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { registeredCaption } from './helpers/caption';
import type { LinkItem, TourSelection, Walkthrough } from '../src/interfaces';
import { getPathLinks, resolveOrderedPath } from '../src/path-metrics';
import { appendPathNode, getPathCandidates, truncatePath, reconcilePathSelection } from '../src/path-selection';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { tourCatalog } from '../src/tour-catalog';
import { createTourPages } from '../src/tour-page-visibility';
import { createPathSelection } from '../src/tour-selection';
import { routeCandidates, routeFacts } from '../src/tour/families/route';
import { createTourSession } from '../src/tour/session';
import { selectionIds } from '../src/tour/request';
import { standaloneView } from '../src/tour/resolve-page';
import { routeFocus } from '../src/tour/route-focus';
import { locations, flows } from './helpers/commuters';
import { trackEdgeReads } from './helpers/edge-reads';
import { tourMap } from './helpers/tour-map';

const nodes = ['0060', 'b', 'c', 'd', 'x'].map((id, _nid) => ({ id, _nid, name: id, lat: _nid, lon: _nid }));
const links: LinkItem[] = [
    { id: 'heavy', origin: '0060', dest: 'b', weight: 6 },
    { origin: '0060', dest: 'b', weight: 2 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 4 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 3 },
    { id: 'cx1', origin: 'c', dest: 'x', weight: 2 },
    { id: 'xc', origin: 'x', dest: 'c', weight: 1 },
    { id: 'cx2', origin: 'c', dest: 'x', weight: 5 },
    { id: 'loop', origin: 'c', dest: 'c', weight: 1 },
];
const tour = tourCatalog.find((t) => t.name === 'follow-a-path')!;
const path: TourSelection = { kind: 'path', nodeIds: ['0060', 'b', 'c', 'd'] };
const routeView = standaloneView(nodes, links, true);
const pages = (selection: TourSelection, edges = links, previous?: Walkthrough) =>
    createTourPages(
        tour,
        {
            selection,
            nodes,
            links: edges,
            capabilities: analyzeDatasetCapabilities({ directed: true }, nodes, edges),
        },
        previous,
    ).walkthrough;
const caption = (slide: string, selection: TourSelection) =>
    registeredCaption(slide, nodes, links, {
        selection,
        tourName: tour.name,
        directed: true,
        hasGeography: true,
    });

describe('from path editing to playback', () => {
    it('offers all 146 outgoing Rotterdam destinations and plays the selected Amsterdam event', () => {
        const candidates = getPathCandidates(['0599'], locations, flows, true);
        expect(candidates).toHaveLength(146);
        expect(candidates.find((c) => c.nodeId === '0363')).toMatchObject({
            label: 'Amsterdam',
            direction: 'outgoing',
            linkId: '2234',
            weight: 6100,
        });
        const route = createPathSelection(['0599', '0363'], flows, true);
        const view = standaloneView(locations, flows, true);
        expect(routeFocus('path-node-a-next-link', view, selectionIds(route)).emphasizedLinkIds).toEqual(['2234']);
    });

    it('keeps every candidate event pickable but follows only the lightest parallel edge', () => {
        const draft: TourSelection = { kind: 'path', nodeIds: ['0060'] };
        const map = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: draft.nodeIds,
            tourSelection: draft,
            pathModeActive: true,
            directed: true,
            slideName: '',
            mapDrawingControlVisible: false,
            onNodeSelectionChange() {},
        });
        const layers = map.getSlideLayers('', nodes, links, draft.nodeIds, draft, true);
        const pick = layers.find((layer) => layer.props.pickable);
        expect(pick?.props.locations).toEqual([nodes[0], nodes[1]]);
        expect(pick?.props.flows).toEqual([links[0], links[1]]);
        expect(getPathCandidates(draft.nodeIds, nodes, links, true)).toMatchObject([
            { nodeId: 'b', linkId: '0060->b#1' },
        ]);
        const step = appendPathNode(draft.nodeIds, 'b', links, true);
        const route = createPathSelection(step.nodeIds, links, true);
        expect(caption('path-node-a-next-link', route)).toContain('Its weight is 2.');
        expect(routeFocus('path-node-a-next-link', routeView, selectionIds(route)).emphasizedLinkIds).toEqual([
            '0060->b#1',
        ]);
        expect(appendPathNode(['b'], '0060', links, true).reason).toBe('not-connected');
        expect(appendPathNode(step.nodeIds, '0060', links, false).reason).toBe('duplicate-node');
        expect(resolveOrderedPath(nodes, links, ['b', '0060'], false)?.edgeIds).toEqual(['0060->b#1']);
    });

    const tied = ['a', 'Z'].map((id) => ({ id, origin: '0060', dest: 'b', weight: 2 }));
    it('breaks equal-weight ties by code unit order in the graph index and during playback', () => {
        const view = createTourSession(nodes, tied, true).view({ kind: 'visible', types: [] });
        expect(view.canonical('0060', 'b')).toBe('Z');
        expect(view.edgeById.get('Z')).toBe(tied[1]);
        expect(resolveOrderedPath(nodes, tied, ['0060', 'b'], true)?.edgeIds).toEqual(['Z']);
        const route = createPathSelection(['0060', 'b'], tied, true);
        expect(routeFocus('path-node-a-next-link', view, selectionIds(route)).emphasizedLinkIds).toEqual(['Z']);
    });

    it('uses the same equal-weight representative in the editor as in playback', () => {
        expect(getPathCandidates(['0060'], nodes, tied, true)[0].linkId).toBe('Z');
        expect(getPathLinks(tied, ['0060', 'b'], true)[0]).toBe(tied[1]);
    });

    it('visits an unrelated edge at most once while finding all candidates', () => {
        const { graph, reads } = trackEdgeReads(links, 0);
        getPathCandidates(['c'], nodes, graph, true);
        expect(reads()).toBeLessThanOrEqual(1);
    });
});

describe('dynamic stops and invalidated routes', () => {
    it('retains all events for one outside neighbor, then treats the removed stop as another neighbor', () => {
        const slide = 'path-node-2-outside-neighbors';
        const before = pages(path);
        expect(before.children.flatMap((s) => s.children.map((p) => p.name))).toContain('path-node-2-next-link');
        expect(caption('path-node-2-degree', path)).toContain('degree across the network is 7');
        expect(caption(slide, path)).toContain('1 neighbor outside');
        expect(routeFocus(slide, routeView, path.nodeIds).emphasizedLinkIds).toEqual(['cx1', 'xc', 'cx2']);
        const shortened: TourSelection = { kind: 'path', nodeIds: truncatePath(path.nodeIds, 'c') };
        const after = pages(shortened, links, before);
        expect(after.children.flatMap((s) => s.children.map((p) => p.name)).slice(-2)).toEqual([
            'path-node-2-degree',
            slide,
        ]);
        expect(caption(slide, shortened)).toContain('2 neighbors outside');
        expect(tourMap(nodes, links)(slide, shortened).focus?.links).toEqual([links[3], links[4], links[5], links[6]]);
        expect(routeFocus('path-node-2-next-link', routeView, shortened.nodeIds).emphasizedLinkIds).toEqual([]);
    });

    const broken = links.filter((link) => link.id !== 'bc');
    it('clears navigation and focus if filtering removes a middle hop', () => {
        expect(pages(path, broken, pages(path)).children).toEqual([]);
        expect(() => createPathSelection(path.nodeIds, broken, true)).toThrow(/between b and c/);
        const brokenView = standaloneView(nodes, broken, true);
        expect(routeFocus('path-node-b-next-link', brokenView, path.nodeIds).linkIds).toEqual([]);
        expect(tourMap(nodes, broken)('path-node-b-next-link', path).focus).toBeUndefined();
    });

    it('rejects a new leg when filtering removed a previous step, but still allows truncation', () => {
        const view = createTourSession(nodes, broken, true).view({ kind: 'visible', types: [] });
        const draft = path.nodeIds.slice(0, 3);
        const rejected = { accepted: false, nodeIds: draft, reason: 'not-connected' };
        expect(appendPathNode(draft, 'd', broken, true, view)).toEqual(rejected);
        expect(reconcilePathSelection(draft, path.nodeIds, broken, true, view)).toEqual(rejected);
        expect(appendPathNode(draft, 'd', broken, true)).toEqual(rejected);
        expect(truncatePath(draft, 'b')).toEqual(['0060', 'b']);
    });

    it('never moves c → d into the missing b → c position', () => {
        expect(getPathLinks(broken, path.nodeIds, true)).toEqual([]);
    });
});

it('looks up raw route steps without scanning every event again for each step', () => {
    const { graph, reads } = trackEdgeReads(links, 7);
    expect(getPathLinks(graph, path.nodeIds, true)).toEqual([links[1], links[2], links[3]]);
    expect(reads()).toBeLessThanOrEqual(1);
    expect(resolveOrderedPath(nodes, graph, path.nodeIds, true)?.edgeIds).toEqual(['0060->b#1', 'bc', 'cd']);
    expect(createPathSelection(path.nodeIds, graph, true)).toEqual(path);
    expect(appendPathNode(['0060'], 'b', graph, true).accepted).toBe(true);
    expect(reads()).toBeLessThanOrEqual(1);
});

describe('scoped route facts', () => {
    const view = createTourSession(nodes, links, true).view({ kind: 'visible', types: [] });
    it('distinguishes incomplete drafts, committed paths, reversed and repeated nodes', () => {
        for (const ids of [
            [],
            ['0060'],
            ['b', '0060'],
            ['0060', 'b', '0060'],
            ['0060', 'missing'],
            ['0060', 'c', 'd'],
        ]) {
            const invalid = routeFacts(view, ids);
            expect(invalid.valid).toBe(false);
            expect(invalid.edgeIds).toEqual([]);
            expect(invalid.stop(0)).toBeUndefined();
        }
        expect(routeCandidates(view, []).nodes).toEqual([]);
        const draft = routeCandidates(view, ['0060']);
        expect(draft.nodes).toEqual(['b']);
        expect(draft.edgeIds).toEqual(['heavy', '0060->b#1']);
        expect(draft.candidates[0].linkId).toBe('0060->b#1');
        expect(routeCandidates(view, ['0060'])).toBe(draft);
        const route = routeFacts(view, ['0060', 'b']);
        expect(route.valid).toBe(true);
        expect(route.edgeIds).toEqual(['0060->b#1']);
        expect(route.stop(0)?.nextEdgeId).toBe('0060->b#1');
        expect(route.stop(1)?.nextEdgeId).toBeUndefined();
        expect(route.stop(2)).toBeUndefined();
    });

    it('retains all internal events and counts each loop twice at its stop', () => {
        const route = routeFacts(view, path.nodeIds);
        expect(routeFacts(view, [...path.nodeIds])).toBe(route);
        expect(route.contextEdgeIds).toEqual(['heavy', '0060->b#1', 'bc', 'cd', 'loop']);
        expect(route.edgeIds).toEqual(['0060->b#1', 'bc', 'cd']);
        expect(route.links[0]).toBe(links[1]);
        expect(route.stop(2)).toMatchObject({
            degree: 7,
            hasLoop: true,
            outsideNodeIds: ['x'],
            outsideEdgeIds: ['cx1', 'xc', 'cx2'],
            nextEdgeId: 'cd',
        });
        expect(route.stop(2)).toBe(route.stop(2));
        expect(route).toMatchObject({
            mean: 3,
            networkMean: 3,
            complete: true,
            varied: true,
            strongest: { id: 'bc', ties: 1 },
            weakest: { id: '0060->b#1', ties: 1 },
        });
    });
    it('preserves visible source IDs for filtered drafts, playback and the sole minimum', () => {
        const events = links.map((edge, index) => ({ ...edge, type: index === 0 ? 'hide' : 'show' }));
        const scoped = createTourSession(nodes, events, true).view({ kind: 'visible', types: ['show'] });
        expect(routeCandidates(scoped, ['0060']).edgeIds).toEqual(['0060->b#1']);
        const route = routeFacts(scoped, path.nodeIds);
        expect(route.weakest?.id).toBe('0060->b#1');
        expect(route.links[0]).toBe(events[1]);
    });
    it('leaves incomplete weight summaries unavailable and excludes blanks from the network mean', () => {
        const graph = [links[1], { ...links[2], weight: NaN }, links[3]];
        const scoped = createTourSession(nodes, graph, true).view({ kind: 'visible', types: [] });
        const route = routeFacts(scoped, path.nodeIds);
        expect(route.valid).toBe(true);
        expect(route.complete).toBe(false);
        expect(route.varied).toBe(false);
        expect(route.strongest).toBeUndefined();
        expect(route.mean).toBeUndefined();
        expect(route.networkMean).toBe(2.5);
    });
});
