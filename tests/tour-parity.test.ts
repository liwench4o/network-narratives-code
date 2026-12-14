import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import library from '../assets/walkthroughs/library.json';
import App from '../src/components/App';
import { registeredCaption } from './helpers/caption';
import type { LinkItem, NodeItem, Slide, TourSelection } from '../src/interfaces';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { tourCatalog } from '../src/tour-catalog';
import { filterSlidesByCapabilities, getVisibleWalkthroughForDataset } from '../src/walkthrough-util';
import { tourMap } from './helpers/tour-map';
import { mountTourViewer } from './helpers/tour-viewer';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));

// Parallel Alpha → Beta events distinguish a specific observation from an endpoint pair.
// Only the map fixture has coordinates. The network has no time information either.
const nodes: NodeItem[] = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Echo'].map((name, i) =>
    Object.freeze({ id: String(i), _nid: i, name }),
);
const links: LinkItem[] = [
    [0, 1, 10],
    [0, 1, 2],
    [1, 2, 5],
    [2, 3, 12],
    [3, 1, 4],
    [3, 4, 8],
    [2, 4, 1],
].map(([a, b, weight], i) => Object.freeze({ id: String(i), _lid: i, origin: String(a), dest: String(b), weight }));
Object.freeze(nodes);
Object.freeze(links);
const map = tourMap(
    nodes.map((n, i) => ({ ...n, lat: 52, lon: 4 + i })),
    links,
);
const graph = {
    nodes: () => ({ get: (i: number) => nodes[i] }),
    links: () => ({ get: (i: number) => links[i] }),
};
const caps = analyzeDatasetCapabilities({ directed: true }, nodes, links);
let app: any;
let viewer: Awaited<ReturnType<typeof mountTourViewer>>;
beforeEach(async () => {
    app = new App({});
    Object.assign(app.state, {
        nodeData: nodes,
        linkData: links,
        isVistorian: true,
        withGeography: false,
        datasetStatus: 'ready',
        datasetCapabilities: caps,
    });
    app.vistorianGraph = graph;
    viewer = await mountTourViewer(app, nodes, links, true);
});
afterEach(() => {
    viewer?.renderer.dispose();
    vi.restoreAllMocks();
});

function show(slide: string, selection: TourSelection) {
    const ids = selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
    const template = {
        none: 'network-overview',
        'two-nodes': 'two-nodes-comparison',
        'two-subgraphs': 'two-subgraphs-comparison',
        subgraph: 'subgraph-overview',
        path: 'follow-a-path',
        'one-node': 'ego-network-analysis',
    }[selection.kind];
    const source = tourCatalog.find((t) => t.name === template)!;
    // The built-in subgraph tours need a map. Exercise the same slides with supplied
    // groups in a custom outline, keeping the network adapter's evidence checks.
    const tour =
        selection.kind === 'subgraph' || selection.kind === 'two-subgraphs'
            ? { ...source, name: 'custom', walkthroughType: 'custom' }
            : source;
    if (tour.name === 'custom') app.state.customWalkthroughData = tour;
    app.state.selectedWalkthrough = tour.name;
    app.state.walkthroughSourceData = tour;
    app.state.walkthroughData = tour;
    app.state.selectionSnapshot.latestSelectionSource = 'click';
    app.state.selectionSnapshot.pathDraftNodeIds = selection.kind === 'path' ? ids : [];
    app.state.tourSelection = selection;
    app.state.selectionSnapshot.latestNodeIds = ids;
    app.vistorianHighlightNodeIds = ids;
    app.getCurrentSlideName = () => slide;
    if (!app.getTourAvailability(tour.name).enabled) throw new Error('Invalid selection for ' + slide);
    app.applyVisualizationIfNeeded();
    return viewer.state;
}
const eventId = (e: { id: string | number }) => viewer.linkIds.externalToInternal.get(String(e.id));
const nodeId = (n: { id: string | number }) => viewer.nodeIds.externalToInternal.get(String(n.id));

const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['0', '2'] };
const path: TourSelection = { kind: 'path', nodeIds: ['0', '1', '2', '3'] };
const groups: TourSelection = { kind: 'two-subgraphs', groups: { a: ['0', '1', '2'], b: ['3', '4'] } };
const none: TourSelection = { kind: 'none', nodeIds: [] };

describe('Geo subject and direct-renderer emphasis in analysis IDs', () => {
    it('previews the replacement endpoint without retaining the old route, halos or evidence', () => {
        const state = show('shortest-path-minimum-weight', pair);
        expect(Object.keys(state.selectionHaloColors).sort()).toEqual(['node-0', 'node-2']);
        expect(state.tourEmphasis.links.map(eventId)).toEqual(['1']);
        app.vistorianHighlightNodeIds = ['4'];
        app.state.selectionSnapshot.latestNodeIds = ['4'];
        app.applyVisualizationIfNeeded();
        expect(state.tourFocus.nodes.map(nodeId)).toEqual(['4']);
        expect(state.tourFocus.links).toEqual([]);
        expect(state.tourEmphasis.links).toEqual([]);
        expect(Object.keys(state.selectionHaloColors)).toEqual(['node-4']);
    });

    it('keeps the editor on visible events while a temporal page is open', () => {
        const events = links.map((edge, i) => ({ ...edge, time: new Date(i === 3 ? 10 : 20) }));
        Object.assign(app.state, {
            selectedWalkthrough: 'temporal-network-exploration',
            linkData: events,
            pathModeActive: true,
            pathDraftNodeIds: ['2'],
        });
        app.vistorianTimeRange = [10, 10];
        app.networkIds = { ...app.networkIds, fullRange: [10, 20] };
        app.getCurrentSlideName = () => 'temporal-node-link-first';
        app.directRenderer.setSelection(['node-4']);
        app.applyVisualizationIfNeeded();
        expect(viewer.state.time).toEqual([10, 10]);
        expect(viewer.state.tourFocus.links.map(eventId)).toEqual(['3']);
        expect(viewer.state.tourEmphasis.nodes.map(nodeId)).toEqual(['2']);
        expect(viewer.state.selectedNodes.nodes).toEqual([viewer.state.network.nodes[4]]);
    });

    it('clears a closed draft on the viewer that showed it', async () => {
        const other = new App({});
        const second = await mountTourViewer(other, nodes, links, true);
        try {
            Object.assign(app.state, { selectedWalkthrough: 'none', pathModeActive: true, pathDraftNodeIds: ['0'] });
            app.getCurrentSlideName = () => '';
            app.applyVisualizationIfNeeded();
            expect(viewer.state.tourFocus.links.map(eventId)).toEqual(['0', '1']);
            app.state.pathModeActive = false;
            app.applyVisualizationIfNeeded();
            expect(viewer.state.tourFocusActive).toBe(false);
            expect(viewer.state.tourFocus.links).toEqual([]);
            expect(second.state.tourFocusActive).toBe(false);
        } finally {
            second.renderer.dispose();
        }
    });

    it('keeps each App instance bound to its own viewer', async () => {
        const other = new App({});
        const second = await mountTourViewer(other, nodes, links, true);
        try {
            const state = show('shortest-path-minimum-weight', pair);
            expect([state.tourEmphasis.links.map(eventId), second.state.tourFocusActive]).toEqual([['1'], false]);
        } finally {
            second.renderer.dispose();
        }
    });

    it.each([
        {
            slide: 'shortest-path-minimum-weight',
            selection: pair,
            focus: ['1', '2'],
            evidence: ['1'],
            emphasis: ['0', '2'],
        },
        {
            slide: 'inter-subgraph-strongest-link',
            selection: groups,
            focus: ['3'],
            evidence: ['3'],
            emphasis: ['2', '3'],
        },
        { slide: 'path-node-2-next-link', selection: path, focus: ['1', '2', '3'], evidence: ['3'], emphasis: ['2'] },
        {
            slide: 'path-node-2-outside-neighbors',
            selection: path,
            focus: ['1', '2', '3', '6'],
            evidence: ['6'],
            emphasis: ['2'],
        },
    ])(
        '$slide keeps context, emphasis and the user selection distinct',
        ({ slide, selection, focus, evidence, emphasis }) => {
            app.directRenderer.setSelection(['node-4']);
            const scene = map(slide, selection);
            const state = show(slide, selection);
            expect(scene.focus?.links.map((link) => link.id)).toEqual(evidence);
            expect(state.tourFocusActive).toBe(true);
            expect(state.tourFocus.links.map(eventId)).toEqual(focus);
            expect(state.tourEmphasis.links.map(eventId)).toEqual(evidence);
            expect(state.tourEmphasis.nodes.map(nodeId)).toEqual(emphasis);
            expect(state.selectedNodes.nodes[0]).toBe(viewer.state.network.nodes[4]);
        },
    );
});

const region: TourSelection = { kind: 'subgraph', nodeIds: ['0', '1', '2'] };
const ego: TourSelection = { kind: 'one-node', nodeIds: ['1'] };
const overviews = [
    { slide: 'total-link-weight', value: '42' },
    { slide: 'average-link-weight', value: '6.00' },
];
const weights = [
    { slide: 'strongest-link', selection: none, evidence: ['3'], value: /12.*Gamma.*Delta/ },
    { slide: 'weakest-link', selection: none, evidence: ['6'], value: /1.*Gamma.*Echo/ },
    { slide: 'total-link-weight-regional', selection: region, evidence: ['0', '1', '2'], value: /17/ },
    {
        slide: 'most-connected-node-regional-link-weight-ranking',
        selection: region,
        evidence: ['0', '1', '2', '4'],
        value: /Beta.*21.*rank 2/,
    },
    { slide: 'strongest-link-regional', selection: region, evidence: ['0'], value: /Alpha.*Beta.*10/ },
    { slide: 'weakest-link-regional', selection: region, evidence: ['1'], value: /Alpha.*Beta.*2/ },
    { slide: 'strongest-link-outside', selection: region, evidence: ['3'], value: /Delta/ },
    { slide: 'weakest-link-outside', selection: region, evidence: ['6'], value: /Echo/ },
    {
        slide: 'link-weight-sum-node',
        selection: ego,
        evidence: ['0', '1', '2', '4'],
        value: /Beta.*16 incoming.*5 outgoing/,
    },
    { slide: 'largest-link-neighbor', selection: ego, evidence: ['0'], value: /Beta.*Alpha/ },
    { slide: 'smallest-link-neighbor', selection: ego, evidence: ['1'], value: /Beta.*Alpha/ },
    { slide: 'neighboring-link-weight-proportion', selection: ego, evidence: ['0', '1', '2', '4'], value: /50\.00%/ },
];

describe('weighted network without geography or time', () => {
    it('keeps all 14 weight pages and excludes the three geography-only pages', () => {
        const pages = tourCatalog.flatMap((tour) =>
            getVisibleWalkthroughForDataset(tour, true, caps, false).children.flatMap((section) =>
                section.children.map((slide) => slide.name),
            ),
        );
        expect(pages).toEqual(expect.arrayContaining([...weights, ...overviews].map((row) => row.slide)));
        for (const id of ['geographic-position', 'node-geography', 'farthest-node-neighbor'])
            expect(pages).not.toContain(id);
    });

    it('can still show hop distance from the library in a custom tour', () => {
        const available = filterSlidesByCapabilities(library.children[0].children as Slide[], caps);
        const distance = available.find((item) => item.name === 'node-distance')!;
        const text = registeredCaption(distance.name, nodes, links, {
            selection: pair,
            directed: true,
            isVistorian: true,
            hasGeography: false,
        });
        expect(text).toContain('Alpha is 2 links from Gamma');
        expect(show(distance.name, pair).tourFocus.links.map(eventId)).toEqual(['1', '2']);
    });

    it.each(overviews)('$slide clears the previous emphasis without clearing the selection', ({ slide, value }) => {
        app.directRenderer.setSelection(['node-4']);
        expect(show('shortest-path-minimum-weight', pair).tourEmphasis.links).toHaveLength(1);
        const state = show(slide, none);
        expect(registeredCaption(slide, nodes, links, { isVistorian: true })).toContain(value);
        expect(state.tourFocusActive).toBe(false);
        expect(state.tourEmphasis).toEqual({ nodes: [], links: [] });
        expect(state.tourLinkContext).toEqual({});
        expect(state.selectedNodes.nodes).toEqual([viewer.state.network.nodes[4]]);
    });

    it.each(weights)('$slide frames the relevant events on the map', ({ slide, selection, evidence }) => {
        const { focus } = map(slide, selection);
        expect(focus?.links.map((link) => link.id).sort()).toEqual(evidence);
    });

    for (const { slide, selection, evidence, value } of weights) {
        it(slide + ' describes the selected weight or endpoints', () => {
            expect(registeredCaption(slide, nodes, links, { ids: selection.nodeIds, isVistorian: true })).toMatch(
                value,
            );
        });

        it(slide + ' focuses the original events', () => {
            const state = show(slide, selection);
            const edges = state.tourFocus.links.map(eventId);
            expect({ active: state.tourFocusActive, edges }).toEqual({ active: true, edges: evidence });
            if (evidence.length === 1) {
                const edge = links[Number(evidence[0])];
                expect(state.tourEmphasis.links.map(eventId)).toEqual(evidence);
                expect(state.tourEmphasis.nodes.map(nodeId).sort()).toEqual([edge.origin, edge.dest].sort());
            }
        });
    }
});
