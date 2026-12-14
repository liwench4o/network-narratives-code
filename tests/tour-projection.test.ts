import { elements } from './helpers/elements';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notification } from 'antd';
import App from '../src/components/App';
import GeoFlow from '../src/components/GeoFlow';
import { createIdMapping } from '../src/vistorian/id-mapping';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { projectNetwork } from '../src/tour/adapters/network/project';
import { DirectRenderer } from '../src/vistorian/direct-renderer';
import { toCanonicalNetwork } from '../src/vistorian/canonical-network';
import { marieNetwork } from './helpers/marie-data';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { locations as nodes, flows as edges } from './helpers/commuters';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { getWalkthroughTopics } from '../src/walkthrough-util';
import type { LinkItem, NodeItem, Walkthrough } from '../src/interfaces';
import library from '../assets/walkthroughs/library.json';
import source from '../assets/walkthroughs/centrality-exploration.json';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));

const centrality = require('ngraph.centrality');
const title = 'highest-closeness-centrality';

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(notification, 'info').mockImplementation(() => undefined);
    vi.spyOn(notification, 'close').mockImplementation(() => undefined);
});
afterEach(() => {
    vi.restoreAllMocks();
});

function activeApp(nodes: NodeItem[], edges: LinkItem[], geo: boolean) {
    const app = new App({}) as any;
    const walkthrough = structuredClone(source) as Walkthrough;
    const section = walkthrough.children.findIndex((s) => s.name === 'closeness-centrality');
    const first = walkthrough.children[section].children[0];
    first.children = [2, 3].map((i) =>
        structuredClone(library.children[0].children.find((s) => s.name === title + '-' + i)!),
    ) as typeof first.children;
    Object.assign(app.state, {
        walkthroughSourceData: source,
        walkthroughData: walkthrough,
        selectedWalkthrough: source.name,
        selectedWalkthroughTopics: getWalkthroughTopics(walkthrough),
        currentSectionIndex: section,
        currentSlideIndex: 0,
        currentExtensionIndex: -1,
        currentSlidePosition: 8,
        totalSlideNumber: 10,
        datasetStatus: 'ready',
        isVistorian: !geo,
        withGeography: geo,
        nodeData: nodes,
        linkData: edges,
        datasetCapabilities: analyzeDatasetCapabilities({ directed: true }, nodes, edges),
    });
    app.setState = (update: object) => Object.assign(app.state, update);
    return app;
}

it('shares the live draft caption with GeoFlow and resumes the previous page after editing', () => {
    const places = ['Alpha', 'Beta', 'Gamma'].map((name, _nid) => ({
        id: String(_nid),
        _nid,
        name,
        lat: 52,
        lon: _nid,
    }));
    const app = activeApp(
        places,
        [
            { id: 'ab', origin: '0', dest: '1', weight: 2 },
            { id: 'bc', origin: '1', dest: '2', weight: 1 },
        ],
        true,
    );
    function display() {
        const tree = elements(app.render());
        const map = tree.find((el) => el.props.locations === places)!.props;
        const text = tree.find((el) => el.props['aria-label'] === 'Slide caption')!.props.children.props.children;
        expect(text).toBe(map.resolvedPage.caption);
        return map.resolvedPage;
    }
    const original = display();
    app.handlePathModeChange(true);
    expect(display().caption).toMatch(/start.*node/i);
    app.handlePathNodeSelect('0');
    const first = display();
    expect(first.scene.route.candidateIds).toEqual(['1']);
    expect(first.caption).toMatch(/Alpha.*next.*Beta/i);
    app.handlePathNodeSelect('1');
    app.handlePathNodeSelect('2');
    expect(display().caption).toMatch(/Alpha → Beta → Gamma.*no .*next/i);
    app.handlePathNodeSelect('1');
    expect(display().caption).toMatch(/Alpha → Beta.*next.*Gamma/i);
    app.handlePathModeChange(false);
    expect(display()).toBe(original);
});

it('shares a single commuter ranking across App text, map, camera, hover, terminology and navigation', () => {
    const app = activeApp(nodes, edges, true);
    const trace = vi.spyOn(centrality, 'closeness');
    const render = () => elements(app.render());
    const tree = render();
    const page = app.selectCurrentPage();
    expect(notification.info).not.toHaveBeenCalled();
    const props = tree.find((el) => el.props.locations === nodes)!.props;
    expect(props.resolvedPage).toBe(page);
    expect(page.caption).toContain('Rotterdam');
    const map = new GeoFlow(props) as any;
    const first = map.getCurrentScene();
    expect(first.focus.nodeIds[0]).toBe('0599');
    for (const node of nodes.slice(0, 3)) {
        map.state = { ...map.state, highlight: { type: 'location', locationId: node.id } };
        expect(map.getCurrentScene().focus).toEqual(first.focus);
    }
    app.state.terminology.node = 'city';
    app.state.terminology.link = 'flow';
    const updated = render();
    const caption = updated.find((el) => el.props['aria-label'] === 'Slide caption')!.props.children.props.children;
    expect(caption).toContain('other reachable cities use the fewest directed flows');
    expect(app.selectCurrentPage()).toBe(page);
    for (const [index, name] of [
        [0, 'Amsterdam'],
        [1, 'Utrecht'],
        [-1, 'Rotterdam'],
    ] as const) {
        app.state.currentExtensionIndex = index;
        const next = render().find((el) => el.props.locations === nodes)!.props.resolvedPage;
        expect(next.caption).toContain(name);
        expect(next.view.nodeById.get(next.scene.emphasis.nodes[0]).name).toBe(name);
    }
    expect(trace).toHaveBeenCalledTimes(1);
}, 15000);

async function networkApp() {
    const parsed = marieNetwork();
    const dataset = toVistorianDataSet(parsed);
    const network = toCanonicalNetwork(parsed);
    const nodes = convertVistorianNodeData(dataset);
    const edges = convertVistorianLinkData(dataset);
    const app = activeApp(nodes, edges, false);
    app.bindDirectNetwork(network, nodes, edges);
    app.vistorianGraph = { nodes: () => ({ get: (i: number) => nodes[i] }) };
    vi.spyOn(DirectRenderer.prototype, 'mount').mockResolvedValue(undefined);
    await app.mountDirectRenderer(network);
    const state: any = { network };
    app.directRenderer.viewer = {
        state,
        setParam: (name: string, value: unknown) => {
            state[name] = value;
        },
    };
    return { app, state, network };
}

it('keeps the named Marie event focus out of selectedNodes and invalidates only on a graph change', async () => {
    const { app, state, network } = await networkApp();
    const trace = vi.spyOn(centrality, 'closeness');
    const selection = vi.spyOn(app.directRenderer, 'setSelection');
    const command = vi.spyOn(app.directRenderer, 'setSemanticFocus');
    const tree = elements(app.render());
    expect(tree.some((el) => el.props.locations)).toBe(false);
    expect(tree.some((el) => String(el.props.children).includes('Charles Pocquelin'))).toBe(true);
    app.applyVisualizationIfNeeded();
    const first = app.selectCurrentPage();
    expect(state.tourEmphasis.nodes[0]).toBe(network.nodes[103]);
    expect(state.tourFocus.links).toEqual(
        network.links.filter((e) => e.source === 'marie-node-103' || e.target === 'marie-node-103'),
    );
    expect(state.tourLinkContext).toEqual({});
    app.applyVisualizationIfNeeded();
    expect(command).toHaveBeenCalledTimes(1);
    // Resetting the viewer to the entire date extent preserves the unfiltered ranking.
    const { min, max } = network.time!;
    app.vistorianTimeRange = [Date.parse(max), Date.parse(min)];
    expect(app.selectCurrentPage()).toBe(first);
    app.state.currentExtensionIndex = 0;
    app.applyVisualizationIfNeeded();
    expect(state.tourEmphasis.nodes[0]).toBe(network.nodes[11]);
    expect(app.selectCurrentPage().caption).toContain('26 nodes are tied');
    const extensions = app.state.walkthroughData.children[app.state.currentSectionIndex].children[0].children;
    expect(extensions.map((s: { title: string }) => s.title)).toEqual([
        'Closeness centrality · position 2',
        'Closeness centrality · position 3',
    ]);
    expect(trace).toHaveBeenCalledOnce();
    expect(selection).not.toHaveBeenCalled();
    const event = app.state.linkData[176];
    app.vistorianTimeRange = [+event.time, +event.time];
    app.state.vistorianLinkTypeFilter = [event.type];
    app.state.currentExtensionIndex = -1;
    expect(app.currentExtensionEligibility()(title + '-3')).toBe(false);
    const filtered = app.selectCurrentPage();
    expect(filtered.view).not.toBe(first.view);
    expect(filtered.caption).toContain('current filters');
    app.applyVisualizationIfNeeded();
    expect(trace).toHaveBeenCalledTimes(2);
    expect(state.tourFocus.links).toContain(network.links[176]);
    expect(state.tourFocus.links).not.toContain(network.links[177]);
    app.state.vistorianLinkTypeFilter = ['missing-type'];
    app.applyVisualizationIfNeeded();
    expect(app.selectCurrentPage().kind).toBe('unavailable');
    expect(state.tourFocusActive).toBe(false);
    expect(state.tourEmphasis.nodes).toEqual([]);
    expect(trace).toHaveBeenCalledTimes(2);
    expect(selection).not.toHaveBeenCalled();
});

it('preserves the user selection across connectivity, closeness, and overview without writing selectedNodes', async () => {
    const { app, state, network } = await networkApp();
    const selection = vi.spyOn(app.directRenderer, 'setSelection');
    app.setDirectRendererSelection(['2']);
    app.vistorianHighlightNodeIds = ['2'];
    app.state.selectionSnapshot.latestNodeIds = ['2'];
    selection.mockClear();
    let slide = 'most-connected-node';
    app.getCurrentSlideName = () => slide;
    app.applyVisualizationIfNeeded();
    expect(state.selectedNodes.nodes[0]).toBe(network.nodes[2]);
    expect(state.tourEmphasis.nodes[0]).toBe(network.nodes[0]);
    slide = title;
    app.applyVisualizationIfNeeded();
    expect(state.selectedNodes.nodes).toEqual([network.nodes[2]]);
    expect(state.tourFocusActive).toBe(true);
    slide = title + '-2';
    app.applyVisualizationIfNeeded();
    expect(selection).not.toHaveBeenCalled();
    slide = 'node-number';
    app.applyVisualizationIfNeeded();
    expect(state.tourFocusActive).toBe(false);
    expect(state.selectedNodes.nodes).toEqual([network.nodes[2]]);
});

it('projects the same subject and event IDs onto a map and a network with unrelated viewer IDs', () => {
    const nodes = ['2', '10', '30'].map((id, i) => ({ id, _nid: i, name: id, lat: 40 + i, lon: 5 + i }));
    const edges = nodes.map(({ id }, i) => ({ id: 'row-' + i, origin: id, dest: nodes[(i + 1) % 3].id, weight: 1 }));
    const page = activeApp(nodes, edges, true).selectCurrentPage();
    const ids = {
        nodes: createIdMapping(
            ['s', 't', 'u'],
            nodes.map((n) => n.id),
        ),
        edges: createIdMapping(
            ['v', 'w', 'x'],
            edges.map((e) => e.id),
        ),
    };
    const map = projectGeo(page.scene, page.view, 'interactive');
    const frame = projectNetwork(page.scene, page.view, ids);
    const mark = map.layers.find((layer) => layer.pickable)!;
    expect(mark.highlightedLocationId).toBe('10');
    expect(frame.focus!.emphasizedNodeIds!.map((id) => ids.nodes.externalToInternal.get(id))).toEqual([
        mark.highlightedLocationId,
    ]);
    expect(frame.focus!.linkIds.map((id) => ids.edges.externalToInternal.get(id))).toEqual(mark.flows.map((e) => e.id));
    expect(frame.focus!.nodeIds.map((id) => ids.nodes.externalToInternal.get(id))).toEqual(map.focus!.nodeIds);
});

it('returns from a stale third position to the closest surviving slide without computing ranks', async () => {
    const { app } = await networkApp();
    const trace = vi.spyOn(centrality, 'closeness');
    app.state.currentExtensionIndex = 1;
    expect(app.getCurrentSlideName()).toBe(title + '-3');
    const event = app.state.linkData[176];
    app.vistorianTimeRange = [+event.time, +event.time];
    app.state.vistorianLinkTypeFilter = [event.type];
    expect(app.pruneStaleExtensions()).toBe(true);
    expect(app.getCurrentSlideName()).toBe(title + '-2');
    app.state.vistorianLinkTypeFilter = ['unknown'];
    expect(app.pruneStaleExtensions()).toBe(true);
    expect(app.getCurrentSlideName()).toBe(title);
    expect(app.selectCurrentPage().kind).toBe('unavailable');
    expect(trace).not.toHaveBeenCalled();
});

it('clears a blocked page without evaluating it through a legacy renderer', async () => {
    const { app, state } = await networkApp();
    const trace = vi.spyOn(centrality, 'closeness');
    app.applyVisualizationIfNeeded();
    expect(state.tourFocusActive).toBe(true);
    app.state.currentExtensionIndex = 0;
    app.state.datasetStatus = 'loading';
    app.applyVisualizationIfNeeded();
    expect(state.tourFocusActive).toBe(false);
    expect(trace).toHaveBeenCalledOnce();
    app.state.datasetStatus = 'ready';
    app.applyVisualizationIfNeeded();
    expect(state.tourFocusActive).toBe(true);
    app.state.captionNotice = 'Notice';
    app.applyVisualizationIfNeeded();
    expect(state.tourFocusActive).toBe(false);
    expect(trace).toHaveBeenCalledOnce();
});

it.each([true, false])(
    'uses new picks on custom ego and regional pages including after reset (map %s)',
    async (geo) => {
        const app = geo
            ? activeApp(
                  ['0', '1', '2'].map((id, _nid) => ({ id, _nid, name: 'City ' + id, lat: 51, lon: 4 + _nid })),
                  [{ id: 'e', origin: '0', dest: '1', weight: 3 }],
                  true,
              )
            : (await networkApp()).app;
        const custom = { ...app.state.walkthroughData, name: 'custom', walkthroughType: 'custom' };
        Object.assign(app.state, {
            selectedWalkthrough: 'custom',
            walkthroughSourceData: custom,
            walkthroughData: custom,
            customWalkthroughData: custom,
        });
        let slide = 'node-name';
        app.getCurrentSlideName = () => slide;
        app.handleNodeSelectionChange(['0'], 'click');
        expect(app.selectCurrentPage().scene.emphasis.nodes).toEqual(['0']);
        app.state.tourSelection = { kind: 'one-node', nodeIds: ['0'] };
        app.handleNodeSelectionChange(['2'], 'click');
        expect(app.selectCurrentPage().scene.emphasis.nodes).toEqual(['2']);
        if (!geo) {
            app.applyVisualizationIfNeeded();
            expect(app.directRenderer.viewer.state.tourEmphasis.nodes[0].id).toBe('marie-node-2');
        }
        slide = 'node-number-regional';
        app.handleNodeSelectionChange(['0', '1'], 'lasso');
        expect(app.selectCurrentPage().scene.focus.nodes).toEqual(['0', '1']);
        slide = 'node-name';
        app.handleNodeSelectionChange([], 'click');
        expect(app.selectCurrentPage().kind).toBe('unavailable');
    },
);
