import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import React from 'react';
import { elements as renderedElements } from './helpers/elements';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));

import App from '../src/components/App';
import { mountTourViewer } from './helpers/tour-viewer';
import PathControls from '../src/components/PathControls';
import { resolveDefinition } from '../src/tour/registry';
import { DatasetCapabilities } from '../src/tour-capabilities';
import { Slide, Walkthrough } from '../src/interfaces';
import pathTemplate from '../assets/walkthroughs/follow-a-path.json';
import subgraphComparisonWalkthrough from '../assets/walkthroughs/two-subgraphs-comparison.json';

const capabilitiesWithoutWeights: DatasetCapabilities = {
    hasNodes: true,
    hasLinks: true,
    hasDirectedLinks: false,
    hasLinkTypes: false,
    hasMeaningfulLinkWeights: false,
    hasTime: false,
    hasNodeGeography: false,
    canComputeDensity: true,
    canComputeDegree: true,
    canCluster: true,
};

function makeSlide(name: string, requires?: Slide['requires']): Slide {
    return {
        name,
        title: name,
        walkthrough: 'slide',
        scope: 'path',
        linkType: 'both',
        weightType: 'both',
        topic: ['statistics'],
        text: '',
        extensible: false,
        extension: null,
        ...(requires ? { requires } : {}),
    };
}

function makeFollowPathWalkthrough(fixedSlides: Slide[] = [makeSlide('path-node-count')]): Walkthrough {
    return {
        name: 'follow-a-path',
        title: 'Follow a path',
        abstract: '',
        walkthrough: '',
        walkthroughType: '',
        children: [
            {
                name: 'follow-path',
                title: 'Follow a path',
                walkthrough: 'section',
                sectionType: 'statistics',
                children: fixedSlides,
            },
        ],
    };
}

function makeApp(state: Partial<any> = {}): any {
    const app: any = new App({});
    app.state = {
        selectedWalkthrough: 'follow-a-path',
        walkthroughData: makeFollowPathWalkthrough(),
        walkthroughSourceData: makeFollowPathWalkthrough(),
        datasetCapabilities: capabilitiesWithoutWeights,
        currentSectionIndex: 0,
        currentSlideIndex: -1,
        currentExtensionIndex: -1,
        currentSlidePosition: 0,
        bookmarkWalkthroughData: makeFollowPathWalkthrough([]),
        pathDraftNodeIds: [],
        ...state,
    };
    app.setState = (update: any, callback?: () => void) => {
        const next = typeof update === 'function' ? update(app.state) : update;
        app.state = { ...app.state, ...next };
        callback?.();
    };
    return app;
}

async function mountNetworkCanvas(app: any) {
    const { nodeData, linkData, datasetCapabilities } = app.state;
    const viewer = await mountTourViewer(app, nodeData, linkData, datasetCapabilities.hasDirectedLinks);
    onTestFinished(() => viewer.renderer.dispose());
    return viewer;
}

function makeStartedSubgraphApp(): any {
    return makeApp({
        ...new App({}).state,
        selectedWalkthrough: 'two-subgraphs-comparison',
        walkthroughData: subgraphComparisonWalkthrough,
        walkthroughSourceData: subgraphComparisonWalkthrough,
        selectedWalkthroughTopics: ['statistics', 'connectivity', 'weight'],
        currentSectionIndex: 0,
        currentSlideIndex: 1,
        currentSlidePosition: 2,
        currentExtensionIndex: -1,
        datasetStatus: 'ready',
        datasetCapabilities: capabilitiesWithoutWeights,
        isVistorian: false,
        nodeData: ['a', 'b', 'c', 'd'].map((id, index) => ({ id, name: id, _nid: index })),
        linkData: [
            { origin: 'a', dest: 'b', weight: 1 },
            { origin: 'c', dest: 'd', weight: 1 },
        ],
        tourSelection: { kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c', 'd'] } },
        selectionPhase: 'group-b',
        selectionSnapshot: {
            latestNodeIds: ['c', 'd'],
            latestSelectionSource: 'lasso',
            recentSubgraphs: [
                ['a', 'b'],
                ['c', 'd'],
            ],
            pathDraftNodeIds: [],
            recentSelections: [],
        },
    });
}

function renderedText(node: React.ReactNode): string {
    if (Array.isArray(node)) return node.map(renderedText).join('');
    if (React.isValidElement(node)) return renderedText(node.props.children);
    return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

describe('tour navigation state', () => {
    beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('can enter a saved path outside the active temporal period and resets the window when its tour arrives', async () => {
        const link = { id: 'ab', origin: 'a', dest: 'b', weight: 1, time: new Date(100) };
        const app = makeApp({
            selectedWalkthrough: 'temporal-network-exploration',
            isVistorian: true,
            withTimeInfo: true,
            datasetStatus: 'ready',
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [link],
            tourSelection: { kind: 'none', nodeIds: [] },
            pathDraftNodeIds: ['a', 'b'],
            selectionSnapshot: {
                latestNodeIds: [],
                latestSelectionSource: 'click',
                recentSubgraphs: [],
                pathDraftNodeIds: ['a', 'b'],
            },
        });
        const viewer = await mountNetworkCanvas(app);
        app.networkIds = { ...app.networkIds, fullRange: [1, 100] };
        app.vistorianTimeRange = [1, 2];
        viewer.state.time = [1, 2];
        app.showWalkthroughStart = vi.fn();
        let load!: (data: unknown) => void;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                json: () =>
                    new Promise((resolve) => {
                        load = resolve;
                    }),
            })),
        );
        expect(app.handleSelectedWalkthroughChange('follow-a-path')).toBe(true);
        expect(app.getVisibleTourLinks()).toEqual([]);
        expect(viewer.state.time).toEqual([1, 2]);
        expect(app.state.tourSelection.kind).toBe('none');
        await vi.waitFor(() => expect(load).toBeDefined());
        load(makeFollowPathWalkthrough());
        await vi.waitFor(() => expect(app.state.selectedWalkthrough).toBe('follow-a-path'));
        expect(viewer.setParam.mock.calls.filter(([name]) => name === 'time')).toEqual([['time', [1, 100], false]]);
        expect(app.getSlideLinks()).toEqual([link]);
    });

    it.each(
        ['network-overview', 'none'].flatMap((latest) =>
            ['community-exploration', 'follow-a-path'].map((firstTour) => ({ latest, firstTour })),
        ),
    )('keeps the latest tour choice when an older JSON response arrives late: %j', async ({ latest, firstTour }) => {
        const app = makeApp({
            selectedWalkthrough: 'none',
            datasetStatus: 'ready',
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
            tourSelection: { kind: 'none', nodeIds: [] },
            pathModeActive: firstTour === 'follow-a-path',
            pathDraftNodeIds: ['a', 'b'],
        });
        app.showWalkthroughStart = vi.fn();
        let loadFirst!: (data: unknown) => void;
        const first = new Promise((resolve) => {
            loadFirst = resolve;
        });
        const fetchTour = vi
            .fn()
            .mockResolvedValueOnce({ json: () => first })
            .mockResolvedValueOnce({ json: async () => makeFollowPathWalkthrough() });
        vi.stubGlobal('fetch', fetchTour);
        app.handleSelectedWalkthroughChange(firstTour);
        app.handleSelectedWalkthroughChange(latest);
        if (latest !== 'none') await vi.waitFor(() => expect(app.state.selectedWalkthrough).toBe(latest));
        loadFirst(makeFollowPathWalkthrough());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(fetchTour.mock.calls[0][1].signal.aborted).toBe(true);
        expect(app.state.selectedWalkthrough).toBe(latest);
        expect(app.showWalkthroughStart).toHaveBeenCalledTimes(latest === 'none' ? 0 : 1);
    });

    it.each([
        ['none', { kind: 'none', nodeIds: [] }, ['a', 'b'], 'single'],
        ['centrality-exploration', { kind: 'none', nodeIds: [] }, ['a', 'b'], 'single'],
        ['ego-network-analysis', { kind: 'one-node', nodeIds: [] }, ['a', 'b'], 'single'],
        ['subgraph-overview', { kind: 'subgraph', nodeIds: [] }, ['a', 'b'], 'single'],
        ['two-nodes-comparison', { kind: 'two-nodes', nodeIds: [] }, [], 'single'],
        ['possible-paths-between-two-nodes', { kind: 'two-nodes', nodeIds: [] }, [], 'single'],
        ['two-subgraphs-comparison', { kind: 'two-subgraphs', groups: { a: [], b: [] } }, [], 'group-a'],
        ['follow-a-path', { kind: 'path', nodeIds: [] }, [], 'path'],
    ])('clears every selection store on Reset in %s', (walkthrough, emptySelection, displayIds, phase) => {
        const app = makeApp({
            selectedWalkthrough: walkthrough,
            tourSelection:
                emptySelection.kind === 'two-subgraphs'
                    ? { kind: 'two-subgraphs', groups: { a: ['a'], b: ['b'] } }
                    : { kind: emptySelection.kind, nodeIds: ['a'] },
            selectionPhase: 'group-b',
            flowmapHighlightNodeIds: ['a'],
            nodeData: [{ id: 'a' }, { id: 'b' }],
        });
        app.vistorianHighlightNodeIds = ['a'];
        app.directRenderer = { setSelection: vi.fn() };

        app.handleResetButtonClick();

        expect(app.directRenderer.setSelection).toHaveBeenCalledWith([], []);
        expect(app.state.tourSelection).toEqual(emptySelection);
        expect(app.state.flowmapHighlightNodeIds).toEqual(displayIds);
        expect(app.vistorianHighlightNodeIds).toEqual([]);
        expect(app.state.selectionPhase).toBe(phase);
    });

    it.each([true, false])('offers one canvas path tool before selecting a tour (geographic=%s)', (withGeography) => {
        const app = makeApp({
            ...new App({}).state,
            datasetStatus: 'ready',
            withGeography,
            isVistorian: !withGeography,
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
        });
        const canvasTools = () =>
            renderedElements(app.render()).filter(
                (element) => element.type === PathControls || element.props.pathControls,
            );
        const [tool] = canvasTools();
        expect(canvasTools()).toHaveLength(1);
        expect(tool.type === PathControls).toBe(!withGeography);
        expect((tool.props.pathControls ?? tool.props).onClear).toBe(app.handleSelectionClear);

        app.state.datasetStatus = 'loading';
        expect(canvasTools()).toHaveLength(0);
        app.state.datasetStatus = 'ready';
        app.state.mapDrawingControlVisible = false;
        expect(canvasTools()).toHaveLength(0);
    });

    it('keeps the draft empty after undoing every node and leaving the path tool', () => {
        const app = makeApp({
            pathDraftNodeIds: ['a', 'b'],
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
        });
        app.handlePathModeChange(true);
        app.handleSelectionClear('undo');
        app.handleSelectionClear('undo');
        app.handlePathModeChange(false);

        expect(app.state.tourSelection.nodeIds).toEqual([]);
        expect(app.state.flowmapHighlightNodeIds).toEqual([]);
        expect(app.state.selectionSnapshot.pathDraftNodeIds).toEqual([]);
    });

    it.each([false, true])(
        'preserves a built path when selecting its tour (finish automatically: %s)',
        async (finishAutomatically) => {
            const fetchTour = vi.fn().mockResolvedValue({ json: async () => pathTemplate });
            vi.stubGlobal('fetch', fetchTour);
            const app = makeApp({
                selectedWalkthrough: 'none',
                tourSelection: { kind: 'none', nodeIds: [] },
                pathModeActive: false,
                nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
                linkData: [
                    { origin: 'a', dest: 'b', weight: 1 },
                    { origin: 'b', dest: 'c', weight: 1 },
                ],
            });
            app.showWalkthroughStart = vi.fn();
            app.directRenderer = { setSelection: vi.fn() };

            app.handlePathModeChange(true);
            expect(app.state.selectedWalkthrough).toBe('none');
            expect(app.state.tourSelection).toEqual({ kind: 'none', nodeIds: [] });
            expect(app.state.pathModeActive).toBe(true);
            app.handlePathNodeSelect('a');
            app.handleNodeSelectionChange(['a', 'b']);
            app.handlePathNodeSelect('c');
            expect(app.state.pathDraftNodeIds).toEqual(['a', 'b', 'c']);
            expect(app.state.flowmapHighlightNodeIds).toEqual(['a', 'b', 'c']);
            expect(fetchTour).not.toHaveBeenCalled();

            if (!finishAutomatically) app.handlePathModeChange(false);
            expect(app.state.pathDraftNodeIds).toEqual(['a', 'b', 'c']);
            expect(app.handleSelectedWalkthroughChange('follow-a-path')).toBe(true);
            expect(app.state.pathModeActive).toBe(false);
            expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['a', 'b', 'c'] });
            await vi.waitFor(() => expect(app.showWalkthroughStart).toHaveBeenCalled());
            expect(app.state.selectedWalkthrough).toBe('follow-a-path');
            expect(app.state.pathModeActive).toBe(false);
            expect(app.state.tourSelection.nodeIds).toEqual(['a', 'b', 'c']);
            expect(app.state.walkthroughData.children[1].children.map((slide: Slide) => slide.name)).toContain(
                'path-node-2-degree',
            );
        },
    );

    it.each(
        [false, true].flatMap((pathModeActive) =>
            [[], ['a'], ['a', 'c']].map((nodeIds) => ({ pathModeActive, nodeIds })),
        ),
    )('blocks Follow a Path with an invalid path and preserves editing: %j', ({ pathModeActive, nodeIds }) => {
        const fetchTour = vi.fn();
        vi.stubGlobal('fetch', fetchTour);
        const app = makeApp({
            selectedWalkthrough: 'none',
            pathModeActive,
            tourSelection: { kind: 'path', nodeIds },
            pathDraftNodeIds: nodeIds,
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
        });
        expect(app.handleSelectedWalkthroughChange('follow-a-path')).toBe(false);
        expect(fetchTour).not.toHaveBeenCalled();
        expect(app.state.selectedWalkthrough).toBe('none');
        expect(app.state.pathModeActive).toBe(pathModeActive);
        expect(app.state.pathDraftNodeIds).toEqual(nodeIds);
    });

    it.each([false, true])(
        'finishes an edited path when re-entering the selected tour (geography: %s)',
        async (withGeography) => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => pathTemplate }));
            const app = makeApp({
                withGeography,
                isVistorian: !withGeography,
                pathModeActive: true,
                pathDraftNodeIds: ['c', 'b', 'a'],
                tourSelection: { kind: 'path', nodeIds: ['c', 'b', 'a'] },
                nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
                linkData: [
                    { origin: 'a', dest: 'b', weight: 1 },
                    { origin: 'b', dest: 'c', weight: 1 },
                ],
            });
            app.showWalkthroughStart = vi.fn();
            expect(app.handleSelectedWalkthroughChange('follow-a-path')).toBe(true);
            expect(app.state.pathModeActive).toBe(false);
            await vi.waitFor(() => expect(app.showWalkthroughStart).toHaveBeenCalledOnce());
            expect(app.state.tourSelection.nodeIds).toEqual(['c', 'b', 'a']);
            expect(app.state.flowmapHighlightNodeIds).toEqual(['c', 'b', 'a']);
            expect(app.state.walkthroughData.children[1].children.map((slide: Slide) => slide.name)).toContain(
                'path-node-2-degree',
            );
        },
    );

    it('reset clears the completed path and returns to building before another tour', () => {
        const app = makeApp({
            pathModeActive: false,
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            nodeData: [{ id: 'a' }, { id: 'b' }],
        });
        app.handleResetButtonClick();
        expect(app.state.selectedWalkthrough).toBe('follow-a-path');
        expect(app.state.pathModeActive).toBe(true);
        expect(app.state.tourSelection.nodeIds).toEqual([]);
    });

    it('highlights the draft on the network canvas before any tour slide exists', async () => {
        const app = makeApp({
            isVistorian: true,
            selectedWalkthrough: 'none',
            pathModeActive: true,
            pathDraftNodeIds: ['a'],
            walkthroughData: { ...makeFollowPathWalkthrough(), children: [] },
            selectedWalkthroughTopics: [],
            tourSelection: { kind: 'path', nodeIds: ['a'] },
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [{ id: 'ab', origin: 'a', dest: 'b', weight: 1 }],
        });
        app.vistorianHighlightNodeIds = ['a'];
        const { state } = await mountNetworkCanvas(app);
        app.applyVisualizationIfNeeded();
        expect(state.tourFocus.nodes).toEqual(state.network.nodes);
        expect(state.tourFocus.links).toEqual(state.network.links);
        expect(state.tourEmphasis.nodes).toEqual([state.network.nodes[0]]);
        expect(state.tourEmphasis.links).toEqual([]);
        expect(state.tourLinkContext).toEqual({});
    });

    it.each([
        ['two-nodes-comparison', 'direct-connection', { kind: 'two-nodes', nodeIds: ['c', 'd'] }],
        // Custom pages can still render supplied groups without the map-only tour picker.
        ['custom', 'number-of-nodes-a', { kind: 'two-subgraphs', groups: { a: ['c'], b: ['d'] } }],
    ])(
        'uses the current %s scope when an earlier path draft is retained',
        async (walkthrough, slideName, selection) => {
            const app = makeApp({
                isVistorian: true,
                withGeography: false,
                selectedWalkthrough: walkthrough,
                pathModeActive: false,
                pathDraftNodeIds: ['a', 'b'],
                tourSelection: selection,
                walkthroughData: makeFollowPathWalkthrough([makeSlide(slideName as string)]),
                selectedWalkthroughTopics: ['statistics'],
                currentSectionIndex: 0,
                currentSlideIndex: 0,
                nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
                linkData: [
                    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
                    { id: 'cd', origin: 'c', dest: 'd', weight: 1 },
                ],
            });
            app.vistorianHighlightNodeIds = ['c', 'd'];
            app.state.flowmapHighlightNodeIds = ['c', 'd'];
            const { state } = await mountNetworkCanvas(app);
            app.applyVisualizationIfNeeded();

            const pair = slideName === 'direct-connection';
            expect(state.tourFocus.nodes).toEqual(state.network.nodes.slice(2));
            expect(Object.keys(state.selectionHaloColors)).toEqual(['node-c', 'node-d']);
            expect(state.tourEmphasis.nodes).toEqual(pair ? state.network.nodes.slice(2) : [state.network.nodes[2]]);
            expect(state.tourFocus.links).toEqual(pair ? [state.network.links[1]] : []);
        },
    );

    it.each([
        ['ego-network-analysis', { kind: 'one-node', nodeIds: ['c'] }, ['c']],
        ['subgraph-overview', { kind: 'subgraph', nodeIds: ['c', 'd'] }, ['c', 'd']],
        ['two-nodes-comparison', { kind: 'two-nodes', nodeIds: ['c', 'd'] }, ['c', 'd']],
        ['two-subgraphs-comparison', { kind: 'two-subgraphs', groups: { a: ['c'], b: ['d'] } }, ['c', 'd']],
        ['network-overview', { kind: 'none', nodeIds: [] }, []],
    ])('restores the current %s scope after finishing a separate path draft', (walkthrough, selection, selectedIds) => {
        const app = makeApp({
            selectedWalkthrough: walkthrough,
            tourSelection: selection,
            pathModeActive: false,
            flowmapHighlightNodeIds: selectedIds,
            selectionSnapshot: {
                latestNodeIds: selectedIds,
                latestSelectionSource: walkthrough === 'subgraph-overview' ? 'lasso' : 'click',
                recentSubgraphs: [['c'], ['d']],
                pathDraftNodeIds: [],
                recentSelections: [],
            },
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
        });
        app.directRenderer = { setSelection: vi.fn() };

        app.handlePathModeChange(true);
        app.handlePathNodeSelect('a');
        app.handlePathNodeSelect('b');
        app.handlePathModeChange(false);

        expect(app.state.selectedWalkthrough).toBe(walkthrough);
        expect(app.state.tourSelection).toEqual(selection);
        expect(app.state.pathDraftNodeIds).toEqual(['a', 'b']);
        expect(app.state.flowmapHighlightNodeIds).toEqual(selectedIds);
        expect(app.vistorianHighlightNodeIds).toEqual(selectedIds);
        expect(app.directRenderer.setSelection).toHaveBeenLastCalledWith(selectedIds, []);
        expect(app.getTourAvailability('follow-a-path').enabled).toBe(true);
        expect(app.getTourAvailability(walkthrough).enabled).toBe(true);
    });

    it('builds a path from network clicks without editing the current comparison groups', () => {
        const app = makeApp({
            selectedWalkthrough: 'two-subgraphs-comparison',
            tourSelection: { kind: 'two-subgraphs', groups: { a: ['c'], b: ['d'] } },
            selectionPhase: 'group-a',
            pathModeActive: false,
            flowmapHighlightNodeIds: ['c', 'd'],
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
            selectionSnapshot: {
                latestNodeIds: ['d'],
                latestSelectionSource: 'lasso',
                recentSubgraphs: [['c'], ['d']],
                pathDraftNodeIds: [],
                recentSelections: [],
            },
        });
        app.directRenderer = { setSelection: vi.fn() };

        app.handlePathModeChange(true);
        app.handleNodeSelectionChange(['a'], 'click');
        app.handleNodeSelectionChange(['a', 'b'], 'click');

        expect(app.state.pathDraftNodeIds).toEqual(['a', 'b']);
        expect(app.state.tourSelection).toEqual({ kind: 'two-subgraphs', groups: { a: ['c'], b: ['d'] } });

        app.handlePathModeChange(false);

        expect(app.state.flowmapHighlightNodeIds).toEqual(['c', 'd']);
        expect(app.state.selectionSnapshot.recentSubgraphs).toEqual([['c'], ['d']]);
        expect(app.getTourAvailability('two-subgraphs-comparison').enabled).toBe(true);
        expect(app.getTourAvailability('follow-a-path').enabled).toBe(true);
    });

    it.each([false, true])(
        'rebuilds and shortens the selected route with structural next links (weighted=%s)',
        (weighted) => {
            const app = makeApp({
                ...new App({}).state,
                selectedWalkthrough: 'follow-a-path',
                walkthroughSourceData: pathTemplate,
                walkthroughData: pathTemplate,
                selectedWalkthroughTopics: undefined,
                nodeData: ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() })),
                linkData: [
                    { origin: 'a', dest: 'b', weight: 1 },
                    { origin: 'b', dest: 'c', weight: 2 },
                ],
                datasetCapabilities: { ...capabilitiesWithoutWeights, hasMeaningfulLinkWeights: weighted },
                tourSelection: { kind: 'path', nodeIds: ['a', 'b', 'c'] },
            });
            app.updateFollowPathSlides(['a', 'b', 'c']);
            const stations = () => app.state.walkthroughData.children[1].children;
            expect(stations().map((s: Slide) => s.name)).toEqual([
                'path-node-a-degree',
                'path-node-a-outside-neighbors',
                'path-node-a-next-link',
                'path-node-b-degree',
                'path-node-b-outside-neighbors',
                'path-node-b-next-link',
                'path-node-2-degree',
                'path-node-2-outside-neighbors',
            ]);
            expect(stations()[5].requires).toEqual(['nodes', 'links']);
            expect(stations()[6].title).toContain('C');
            expect(app.state.totalSlideNumber).toBe(weighted ? 10 : 9);
            app.setCurrentTourPosition(app.state.totalSlideNumber - 1);
            app.updateFollowPathSlides(['a', 'b']);
            expect(stations().at(-1).name).toBe('path-node-b-outside-neighbors');
            expect(app.state.currentSlidePosition).toBe(weighted ? 7 : 6);
            expect(app.state.selectedSlideName).toBe('path-node-b-outside-neighbors');
            app.updateFollowPathSlides([]);
            expect(app.state.totalSlideNumber).toBe(0);
            expect(app.state.currentSlidePosition).toBe(0);
        },
    );

    it('preserves a narrowed filter through an empty route and restores only visible topics', () => {
        const app = makeApp({
            ...new App({}).state,
            selectedWalkthrough: 'follow-a-path',
            walkthroughSourceData: pathTemplate,
            walkthroughData: pathTemplate,
            selectedWalkthroughTopics: undefined,
            datasetCapabilities: capabilitiesWithoutWeights,
            nodeData: ['a', 'b'].map((id) => ({ id, name: id })),
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
        });
        app.updateFollowPathSlides(['a', 'b']);
        app.handleWalkthroughTopicChange(['connectivity']);
        const count = app.state.totalSlideNumber;
        app.updateFollowPathSlides(['a']);
        expect(app.state.totalSlideNumber).toBe(0);
        app.updateFollowPathSlides(['a', 'b']);
        expect(app.state.selectedWalkthroughTopics).toEqual(['connectivity']);
        expect(app.state.totalSlideNumber).toBe(count);
    });

    it('keeps the completed path unchanged during its tour', () => {
        const app = makeApp({
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
            ],
            linkData: [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }],
        });

        app.state.tourSelection = { kind: 'path', nodeIds: ['a', 'b'] };
        app.state.pathModeActive = false;
        app.handleNodeSelectionChange(['a']);

        expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['a', 'b'] });
    });

    it('builds and truncates a path through the dedicated path interaction', () => {
        const app = makeApp({
            pathModeActive: true,
            pathDraftNodeIds: ['a'],
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
                { _nid: 2, id: 'c', name: 'C' },
            ],
            linkData: [
                { id: 'a-b', origin: 'a', dest: 'b', weight: 1 },
                { id: 'b-c', origin: 'b', dest: 'c', weight: 1 },
            ],
            tourSelection: { kind: 'path', nodeIds: [] },
            flowmapHighlightNodeIds: [],
        });

        app.handlePathNodeSelect('a');
        app.handlePathNodeSelect('b');
        app.handlePathNodeSelect('c');
        expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['a', 'b', 'c'] });

        app.handlePathNodeSelect('b');
        expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['a', 'b'] });
    });

    it('ignores a non-neighbour in dedicated path mode', () => {
        const app = makeApp({
            pathModeActive: true,
            pathDraftNodeIds: ['a'],
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
                { _nid: 2, id: 'c', name: 'C' },
            ],
            linkData: [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }],
            tourSelection: { kind: 'path', nodeIds: ['a'] },
            flowmapHighlightNodeIds: ['a'],
        });

        app.handlePathNodeSelect('c');

        expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['a'] });
        expect(app.state.flowmapHighlightNodeIds).toEqual(['a']);
    });

    it('keeps the Vistorian selection cache aligned with the active tour selection', () => {
        const app = makeApp({
            selectedWalkthrough: 'two-nodes-comparison',
            tourSelection: { kind: 'two-nodes', nodeIds: [] },
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
            ],
            linkData: [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }],
        });
        app.vistorianHighlightNodeIds = [];

        app.handleNodeSelectionChange(['a', 'b']);

        expect(app.vistorianHighlightNodeIds).toEqual(['a', 'b']);
    });

    it('normalizes unknown node ids before committing a two-node selection', () => {
        const app = makeApp({
            selectedWalkthrough: 'two-nodes-comparison',
            tourSelection: { kind: 'two-nodes', nodeIds: ['a', 'b'] },
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
            ],
            linkData: [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }],
        });

        app.handleNodeSelectionChange(['missing', 'a', 'b', 'unknown']);

        expect(app.state.tourSelection).toEqual({ kind: 'two-nodes', nodeIds: ['a', 'b'] });
        expect(app.vistorianHighlightNodeIds).toEqual(['a', 'b']);
    });

    it('restores the last valid direct-renderer selection after a rejected directed path extension', () => {
        const setSelection = vi.fn();
        const app = makeApp({
            selectedWalkthrough: 'follow-a-path',
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            flowmapHighlightNodeIds: ['a', 'b'],
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
                { _nid: 2, id: 'c', name: 'C' },
            ],
            linkData: [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }],
            datasetCapabilities: { ...capabilitiesWithoutWeights, hasDirectedLinks: true },
        });
        app.directRenderer = { setSelection };
        app.vistorianHighlightNodeIds = ['a', 'b'];

        app.handleNodeSelectionChange(['a', 'c']);

        expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['a', 'b'] });
        expect(app.vistorianHighlightNodeIds).toEqual(['a', 'b']);
        expect(setSelection).toHaveBeenCalledWith(['a', 'b'], []);
    });

    it('only highlights a directed route when its links run in the selected order', async () => {
        const app = makeApp({
            isVistorian: true,
            walkthroughData: makeFollowPathWalkthrough([makeSlide('path-node-count')]),
            selectedWalkthroughTopics: ['statistics'],
            currentSectionIndex: 0,
            currentSlideIndex: 0,
            nodeData: [
                { _nid: 0, id: 'a', name: 'A' },
                { _nid: 1, id: 'b', name: 'B' },
            ],
            linkData: [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }],
            datasetCapabilities: { ...capabilitiesWithoutWeights, hasDirectedLinks: true },
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
        });
        app.vistorianHighlightNodeIds = ['a', 'b'];
        app.state.pathDraftNodeIds = ['a', 'b'];
        const { state } = await mountNetworkCanvas(app);
        app.applyVisualizationIfNeeded();
        expect(state.tourFocus.links).toEqual(state.network.links);
        expect(state.tourEmphasis.nodes).toEqual(state.network.nodes);

        app.state.tourSelection = { kind: 'path', nodeIds: ['b', 'a'] };
        app.vistorianHighlightNodeIds = ['b', 'a'];
        app.state.pathDraftNodeIds = ['b', 'a'];
        app.applyVisualizationIfNeeded();
        expect(state.tourFocusActive).toBe(false);
        expect(state.tourFocus.links).toEqual([]);
    });

    it('bookmarks the selected extension and toggles that extension only', () => {
        const base = makeSlide('base');
        const extension = makeSlide('extension');
        base.children = [extension];
        const app = makeApp({
            walkthroughData: makeFollowPathWalkthrough([base]),
            bookmarkWalkthroughData: makeFollowPathWalkthrough([]),
            currentSlideIndex: 0,
            currentExtensionIndex: 0,
        });

        app.handleStarButtonClick();
        expect(app.state.bookmarkWalkthroughData.children[0].children.map((slide: Slide) => slide.name)).toEqual([
            'extension',
        ]);

        app.handleStarButtonClick();
        expect(app.state.bookmarkWalkthroughData.children[0].children).toHaveLength(0);
    });

    it('carries a preselected node pair into Compare Two Nodes', async () => {
        const fetchTour = vi.fn().mockResolvedValue({
            json: async () => ({
                name: 'two-nodes-comparison',
                title: 'Compare Two Nodes',
                abstract: '',
                walkthrough: '',
                walkthroughType: '',
                children: [],
            }),
        });
        vi.stubGlobal('fetch', fetchTour);
        const app = makeApp({
            selectedWalkthrough: 'none',
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
            datasetStatus: 'ready',
            datasetCapabilities: { ...capabilitiesWithoutWeights, hasNodes: true, hasLinks: true },
        });
        app.showWalkthroughStart = vi.fn();

        app.handleNodeSelectionChange(['a', 'b']);
        app.handleSelectedWalkthroughChange('two-nodes-comparison');

        await vi.waitFor(() => expect(app.state.tourSelection).toEqual({ kind: 'two-nodes', nodeIds: ['a', 'b'] }));
    });

    it('uses the latest two subgraph selections when entering Subgraph Comparison', async () => {
        const fetchTour = vi.fn().mockResolvedValue({
            json: async () => ({
                name: 'two-subgraphs-comparison',
                title: 'Subgraph Comparison',
                abstract: '',
                walkthrough: '',
                walkthroughType: '',
                children: [],
            }),
        });
        vi.stubGlobal('fetch', fetchTour);
        const app = makeApp({
            selectedWalkthrough: 'none',
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
            linkData: [],
            datasetStatus: 'ready',
            datasetCapabilities: { ...capabilitiesWithoutWeights, hasNodes: true, hasLinks: true },
        });
        app.showWalkthroughStart = vi.fn();

        app.handleNodeSelectionChange(['a', 'b']);
        app.handleNodeSelectionChange(['c', 'd']);
        app.handleSelectedWalkthroughChange('two-subgraphs-comparison');

        await vi.waitFor(() =>
            expect(app.state.tourSelection).toEqual({
                kind: 'two-subgraphs',
                groups: { a: ['a', 'b'], b: ['c', 'd'] },
            }),
        );
    });

    it.each([
        [true, false],
        [false, false],
        [true, true],
        [false, true],
    ])('omits subgraph editing controls (geographic=%s, comparison=%s)', (withGeography, comparison) => {
        const app = makeStartedSubgraphApp();
        app.state = {
            ...app.state,
            withGeography,
            isVistorian: !withGeography,
            selectedWalkthrough: comparison ? 'two-subgraphs-comparison' : 'none',
            tourSelection: comparison ? app.state.tourSelection : { kind: 'none', nodeIds: [] },
        };
        app.handleNodeSelectionChange(['a', 'b'], 'click');
        const utility = renderedElements(app.render()).find(
            (element) => element.props.id === 'canvas-utility-controls',
        );
        const markup = utility ? renderToStaticMarkup(utility) : '';
        expect(markup).not.toMatch(/Subgraph comparison controls|subgraph-controls-button|Save as [AB]|Clear [AB]/);
    });

    it('automatically advances from subgraph A to B when drawing comparison regions', () => {
        const app = makeStartedSubgraphApp();
        app.state.nodeData.push({ id: 'e', name: 'e', _nid: 4 });
        app.handleResetButtonClick();
        app.handleNodeSelectionChange(['a', 'b'], 'lasso');
        expect(app.state.tourSelection.groups).toEqual({ a: ['a', 'b'], b: [] });
        expect(app.state.selectionPhase).toBe('group-b');
        expect(app.getTourAvailability('two-subgraphs-comparison').enabled).toBe(false);

        app.handleNodeSelectionChange(['c', 'e'], 'lasso');
        expect(app.state.tourSelection.groups).toEqual({ a: ['a', 'b'], b: ['c', 'e'] });
        expect(app.state.selectionSnapshot.recentSubgraphs).toEqual([
            ['a', 'b'],
            ['c', 'e'],
        ]);
        expect(app.getTourAvailability('two-subgraphs-comparison').enabled).toBe(true);
    });

    it.each([
        [
            { a: ['a', 'b'], b: ['c', 'd'] },
            [
                ['a', 'e'],
                ['a', 'f'],
            ],
            true,
        ],
        [
            { a: ['a', 'b'], b: ['b', 'c'] },
            [
                ['a', 'b'],
                ['c', 'd'],
            ],
            false,
        ],
        [
            { a: [], b: ['c', 'd'] },
            [
                ['a', 'b'],
                ['c', 'd'],
            ],
            false,
        ],
    ])('checks the actual comparison groups instead of older selections: %j', (groups, history, enabled) => {
        const app = makeApp({
            selectedWalkthrough: 'two-subgraphs-comparison',
            tourSelection: { kind: 'two-subgraphs', groups },
            nodeData: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })),
            selectionSnapshot: {
                latestNodeIds: ['c', 'd'],
                latestSelectionSource: 'lasso',
                recentSubgraphs: history,
                pathDraftNodeIds: [],
                recentSelections: [],
            },
        });

        expect(app.getTourAvailability('two-subgraphs-comparison').enabled).toBe(enabled);
    });

    it.each(['empty-region', 'overlap'])(
        'shows a selection prompt without calculating the active slide after %s',
        (change) => {
            const app = makeStartedSubgraphApp();
            const active = resolveDefinition(app.getCurrentSlideName())!;
            const evaluate = vi.spyOn(active, 'evaluate');
            if (change === 'overlap') {
                app.handleNodeSelectionChange(['a', 'c'], 'lasso');
            } else {
                app.handleNodeSelectionChange([], 'lasso');
            }

            app.componentDidUpdate();
            const elements = renderedElements(app.render());
            const caption = elements.find((element) => element.props['aria-label'] === 'Slide caption');
            const navigation = elements.filter((element) =>
                [
                    app.handlePreviousSlideButtonClick,
                    app.handleNextSlideButtonClick,
                    app.handlePreviousSectionButtonClick,
                    app.handleNextSectionButtonClick,
                ].includes(element.props.onClick),
            );

            expect(renderedText(caption)).toContain('requires two non-overlapping subgraph selections');
            expect(evaluate).not.toHaveBeenCalled();
            expect(navigation).toHaveLength(6);
            expect(navigation.every((button) => button.props.disabled === true)).toBe(true);
        },
    );

    it.each([
        'handlePreviousSlideButtonClick',
        'handleNextSlideButtonClick',
        'handlePreviousSectionButtonClick',
        'handleNextSectionButtonClick',
    ])('keeps the current slide in place when %s is invoked with an empty group', (handler) => {
        const app = makeStartedSubgraphApp();
        app.handleNodeSelectionChange([], 'lasso');
        // Timing/logging is a browser boundary; navigation state remains real.

        app[handler]();

        expect(app.state.currentSectionIndex).toBe(0);
        expect(app.state.currentSlideIndex).toBe(1);
        expect(app.state.currentExtensionIndex).toBe(-1);
        expect(app.state.currentSlidePosition).toBe(2);
        expect(app.state.captionNotice).toContain('requires two non-overlapping subgraph selections');
    });

    it('resumes the existing slide after redrawing an empty comparison region', () => {
        const app = makeStartedSubgraphApp();
        app.handleNodeSelectionChange([], 'lasso');
        app.handleNextSlideButtonClick();
        app.handleNodeSelectionChange(['c', 'd'], 'lasso');

        const elements = renderedElements(app.render());
        const caption = elements.find((element) => element.props['aria-label'] === 'Slide caption');
        const next = elements.find((element) => element.props.onClick === app.handleNextSlideButtonClick);

        expect(renderedText(caption)).toContain('Both subgraphs contain 2 nodes');
        expect(renderedText(caption)).not.toContain('undefined');
        expect(next?.props.disabled).toBe(false);
        expect(app.state.currentSectionIndex).toBe(0);
        expect(app.state.currentSlideIndex).toBe(1);
    });

    it('keeps a started two-node tour intact when a later selection is incomplete', () => {
        const app = makeApp({
            selectedWalkthrough: 'two-nodes-comparison',
            currentSlideIndex: 0,
            tourSelection: { kind: 'two-nodes', nodeIds: ['a', 'b'] },
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
        });

        app.handleNodeSelectionChange(['a']);

        expect(app.state.tourSelection).toEqual({ kind: 'two-nodes', nodeIds: ['a', 'b'] });
        expect(app.getCanvasFocus('direct-connection')).toEqual({
            slideName: 'pair-selection',
            selection: { kind: 'two-nodes', nodeIds: ['a'] },
        });
    });

    it('previews the pair before Start and uses the latest two clicked endpoints in order', () => {
        const app = makeApp({
            selectedWalkthrough: 'possible-paths-between-two-nodes',
            tourSelection: { kind: 'two-nodes', nodeIds: ['b', 'a'] },
            nodeData: ['a', 'b', 'c'].map((id) => ({ id })),
            linkData: [],
        });
        expect(app.getCanvasFocus('')).toEqual({
            slideName: 'pair-selection',
            selection: { kind: 'two-nodes', nodeIds: ['b', 'a'] },
        });
        app.directRenderer = { setSelection: vi.fn() };
        app.handleNodeSelectionChange(['b', 'a', 'c'], 'click');
        expect(app.state.selectionSnapshot.latestNodeIds).toEqual(['a', 'c']);
        expect(app.directRenderer.setSelection).toHaveBeenCalledWith(['a', 'c'], []);
    });

    it('uses the visible event links for a route caption, focus and build candidates', async () => {
        const event = (id: string, type: string, ms: number) => ({
            id,
            origin: 'a',
            dest: id,
            type,
            time: new Date(ms),
            weight: 1,
        });
        const links = [event('b', 'letter', 10), event('c', 'visit', 10), event('d', 'letter', 30)];
        const app = makeApp({
            selectedWalkthrough: 'two-nodes-comparison',
            isVistorian: true,
            tourSelection: { kind: 'two-nodes', nodeIds: ['a', 'b'] },
            vistorianLinkTypeFilter: ['letter'],
            linkData: links,
            nodeData: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
            pathModeActive: true,
            pathDraftNodeIds: ['a'],
            walkthroughData: makeFollowPathWalkthrough([makeSlide('direct-connection')]),
            currentSectionIndex: 0,
            currentSlideIndex: 0,
            selectedWalkthroughTopics: ['statistics'],
        });
        const { state } = await mountNetworkCanvas(app);
        app.networkIds = { ...app.networkIds, fullRange: [10, 30] };
        app.vistorianTimeRange = [0, 20];
        app.vistorianHighlightNodeIds = ['a'];
        expect(app.getSlideLinks()).toEqual([links[0]]);
        app.applyVisualizationIfNeeded();
        expect(state.time).toEqual([0, 20]);
        expect(state.tourFocus.nodes).toEqual(state.network.nodes.slice(0, 2));
        expect(state.tourEmphasis.nodes).toEqual([state.network.nodes[0]]);
        expect(state.tourFocus.links).toEqual([state.network.links[0]]);
    });

    it('blocks starting a selected tour when its live selection no longer qualifies', () => {
        const app = makeApp({
            selectedWalkthrough: 'two-nodes-comparison',
            currentSlideIndex: -1,
            currentSectionIndex: -1,
            tourSelection: { kind: 'two-nodes', nodeIds: ['a', 'b'] },
            datasetStatus: 'ready',
            selectionSnapshot: {
                latestNodeIds: ['a'],
                latestSelectionSource: 'lasso',
                recentSubgraphs: [['a']],
                pathDraftNodeIds: [],
                recentSelections: [],
            },
            nodeData: [{ id: 'a' }, { id: 'b' }],
            linkData: [{ origin: 'a', dest: 'b', weight: 1 }],
        });

        app.handleWalkthroughStartButtonClick();

        expect(app.state.currentSlideIndex).toBe(-1);
        expect(app.state.captionNotice).toContain('requires exactly 2 nodes');
    });

    it('keeps click selections out of recent subgraph history', () => {
        const app = makeApp({
            selectedWalkthrough: 'none',
            nodeData: [{ id: 'a' }, { id: 'b' }],
            selectionSnapshot: {
                latestNodeIds: [],
                latestSelectionSource: 'click',
                recentSubgraphs: [],
                pathDraftNodeIds: [],
                recentSelections: [],
            },
        });

        app.handleNodeSelectionChange(['a'], 'click');
        expect(app.state.selectionSnapshot.latestSelectionSource).toBe('click');
        expect(app.state.selectionSnapshot.recentSubgraphs).toEqual([]);

        app.handleNodeSelectionChange(['a', 'b'], 'lasso');
        expect(app.state.selectionSnapshot.latestSelectionSource).toBe('lasso');
        expect(app.state.selectionSnapshot.recentSubgraphs).toEqual([['a', 'b']]);
    });

    it('records the latest click and lasso selections for the canvas history', () => {
        const app = makeApp({
            selectedWalkthrough: 'none',
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            selectionSnapshot: {
                latestNodeIds: [],
                latestSelectionSource: 'click',
                recentSubgraphs: [],
                pathDraftNodeIds: [],
                recentSelections: [],
            },
        });

        app.handleNodeSelectionChange(['a'], 'click');
        app.handleNodeSelectionChange(['b', 'c'], 'lasso');

        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'click', nodeIds: ['a'] },
            { source: 'lasso', nodeIds: ['b', 'c'] },
        ]);

        app.handleNodeSelectionChange([], 'click');
        app.handleNodeSelectionChange(['unknown'], 'lasso');
        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'click', nodeIds: ['a'] },
            { source: 'lasso', nodeIds: ['b', 'c'] },
        ]);
    });

    it('records each accepted path extension and does not lose it when the selection is reset', () => {
        const app = makeApp({
            selectedWalkthrough: 'none',
            pathModeActive: true,
            pathDraftNodeIds: [],
            tourSelection: { kind: 'none', nodeIds: [] },
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            linkData: [
                { origin: 'a', dest: 'b', weight: 1 },
                { origin: 'b', dest: 'c', weight: 1 },
            ],
            selectionSnapshot: {
                latestNodeIds: [],
                latestSelectionSource: 'click',
                recentSubgraphs: [],
                pathDraftNodeIds: [],
                recentSelections: [],
            },
        });

        app.handlePathNodeSelect('a');
        app.handlePathNodeSelect('b');

        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'path', nodeIds: ['a'] },
            { source: 'path', nodeIds: ['a', 'b'] },
        ]);

        app.handlePathNodeSelect('a');

        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'path', nodeIds: ['a'] },
            { source: 'path', nodeIds: ['a', 'b'] },
        ]);

        app.handleResetButtonClick();

        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'path', nodeIds: ['a'] },
            { source: 'path', nodeIds: ['a', 'b'] },
        ]);
    });

    it('does not append rejected, undo, or clear path changes to history', () => {
        const app = makeApp({
            selectedWalkthrough: 'none',
            pathModeActive: true,
            pathDraftNodeIds: ['a', 'b'],
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            nodeData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            linkData: [
                { origin: 'a', dest: 'b', weight: 1 },
                { origin: 'b', dest: 'c', weight: 1 },
            ],
            selectionSnapshot: {
                latestNodeIds: ['a', 'b'],
                latestSelectionSource: 'path',
                recentSubgraphs: [],
                pathDraftNodeIds: ['a', 'b'],
                recentSelections: [
                    { source: 'path', nodeIds: ['a'] },
                    { source: 'path', nodeIds: ['a', 'b'] },
                ],
            },
        });
        app.directRenderer = { setSelection: vi.fn() };

        app.handleNodeSelectionChange(['a', 'c']);
        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'path', nodeIds: ['a'] },
            { source: 'path', nodeIds: ['a', 'b'] },
        ]);

        app.handleSelectionClear('undo');
        app.handleSelectionClear('path');
        expect(app.state.selectionSnapshot.recentSelections).toEqual([
            { source: 'path', nodeIds: ['a'] },
            { source: 'path', nodeIds: ['a', 'b'] },
        ]);
    });
});

it('reuses the node index across clicks without forcing a link index and drops it for replacement data', () => {
    let reads = 0;
    const nodes = ['a', 'b', 'c'].map((id, _nid) => ({
        _nid,
        name: id,
        get id() {
            reads++;
            return id;
        },
    }));
    const app = makeApp({
        selectedWalkthrough: 'none',
        nodeData: nodes,
        linkData: [],
        isVistorian: true,
        tourSelection: { kind: 'none', nodeIds: [] },
    });
    app.handleNodeSelectionChange(['a'], 'click');
    const first = reads;
    app.handleNodeSelectionChange(['b', 'missing'], 'click');
    expect(app.state.selectionSnapshot.latestNodeIds).toEqual(['b']);
    expect(reads).toBe(first);
    app.state.nodeData = [{ id: 'other', _nid: 0, name: 'Other' }];
    app.handleNodeSelectionChange(['a', 'other'], 'click');
    expect(app.state.selectionSnapshot.latestNodeIds).toEqual(['other']);
});
