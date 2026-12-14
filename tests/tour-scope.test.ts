import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import App from '../src/components/App';
import { tourCatalog } from '../src/tour-catalog';
import { mountTourViewer } from './helpers/tour-viewer';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));

afterEach(() => {
    vi.restoreAllMocks();
});

const second = 'temporal-most-connected-node-second';

async function temporalTour(unixTime = [6, 1, 3, 2, 5, 4], observed = [[1, 3], [0], [0, 1], [0], [2], [1]]) {
    const app = new App({}) as any;
    const tour = tourCatalog.find((item) => item.name === 'temporal-network-exploration')!;
    const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id.toUpperCase() }));
    const links = [
        ['a', 'b', 'letter'],
        ['b', 'c', 'trade'],
        ['b', 'c', 'trade'],
        ['d', 'a', 'meeting'],
    ].map(([origin, dest, type], _lid) => ({ id: String(_lid), _lid, origin, dest, type, weight: 1 }));
    // Event 0 persists for three dates, and event 2 parallels event 1. Only
    // the presence index can tell them apart. No row has an individual date.
    let presenceReads = 0;
    app.vistorianGraph = {
        timeArrays: {
            unixTime,
            get links() {
                presenceReads++;
                return observed;
            },
        },
        nodeArrays: { id: nodes.map((node) => node.id) },
        linkArrays: {
            id: links.map((link) => link.id),
            source: links.map((link) => link.origin),
            target: links.map((link) => link.dest),
        },
        time: (index: number) => ({ index }),
        nodes: () => ({ get: (index: number) => nodes[index] }),
        links: () => ({ get: (index: number) => links[index] }),
    };
    Object.assign(app.state, {
        nodeData: nodes,
        linkData: links,
        isVistorian: true,
        datasetStatus: 'ready',
        withGeography: false,
        withTimeInfo: true,
        selectedWalkthrough: tour.name,
        walkthroughData: tour,
        walkthroughSourceData: tour,
        datasetCapabilities: {
            ...app.state.datasetCapabilities,
            hasNodes: true,
            hasLinks: true,
            hasTime: true,
            hasLinkTypes: true,
            canComputeDegree: true,
        },
    });
    app.setState = (update: object, callback?: () => void) => {
        Object.assign(app.state, update);
        callback?.();
    };
    const { state, setParam, nodeIds, linkIds, renderer } = await mountTourViewer(app, nodes, links, false);
    onTestFinished(() => renderer.dispose());
    state.selectedNodes = { nodes: [state.network.nodes[3]], links: [] };
    function show(slide: string) {
        app.getCurrentSlideName = () => slide;
        app.applyVisualizationIfNeeded();
        return {
            range: state.time,
            centers: state.tourEmphasis.nodes.map((n) => nodeIds.externalToInternal.get(String(n.id))),
            links: state.tourFocus.links.map((e) => linkIds.externalToInternal.get(String(e.id))),
            inactive: Object.keys(state.temporalInactiveNodes).map((id) => nodeIds.externalToInternal.get(id)),
        };
    }
    const pages = () => app.pagesForSelection(tour, app.state.tourSelection);
    const timeWrites = () => setParam.mock.calls.filter(([name]) => name === 'time');
    return { app, show, pages, presenceReads: () => presenceReads, timeWrites, state };
}

it('uses one presence history across eligibility, a detail, its full-history detour and later periods', async () => {
    const { show, pages, presenceReads, timeWrites, state } = await temporalTour();
    expect(pages().eligible('temporal-initial-link-number')).toBe(true);
    expect(show('temporal-initial-link-number').range).toEqual([1, 1]);
    expect(show('average-degree-centrality').range).toEqual([1, 6]);
    expect(show(second)).toEqual({ range: [3, 4], centers: ['b'], links: ['0', '1'], inactive: ['d'] });
    expect(show('temporal-most-connected-node-third')).toEqual({
        range: [5, 6],
        centers: ['b', 'c'],
        links: ['1', '2'],
        inactive: [],
    });
    show('temporal-most-connected-node-third');
    expect(pages().eligible(second)).toBe(true);
    expect(presenceReads()).toBe(1);
    expect(timeWrites()).toEqual([
        ['time', [1, 1], false],
        ['time', [1, 6], false],
        ['time', [3, 4], false],
        ['time', [5, 6], false],
    ]);
    expect(state.selectedNodes.nodes).toEqual([state.network.nodes[3]]);
});

it('restores the timeline and clears focus, gray context and inactive nodes on exit', async () => {
    const { app, show, state, timeWrites } = await temporalTour();
    show(second);
    expect(state.tourFocusActive).toBe(true);
    expect(state.tourLinkContext.ids).toEqual({ 'event-0': true, 'event-1': true });
    app.handleSelectedWalkthroughChange('none');
    expect(app.state.selectedWalkthrough).toBe('none');
    expect(show('')).toEqual({ range: [1, 6], centers: [], links: [], inactive: [] });
    expect(timeWrites()).toEqual([
        ['time', [3, 4], false],
        ['time', [1, 6], false],
    ]);
    expect(state.tourFocusActive).toBe(false);
    expect(state.tourLinkContext).toEqual({});
});

it('does not carry a user brush into the full-history ranking', async () => {
    const { app, show } = await temporalTour();
    show(second);
    app.forceUpdate = () => {};
    app.directRenderer.options.onTimeRange([1, 1]);
    expect(app.vistorianTimeRange).toEqual([1, 1]);
    expect(show('temporal-most-connected-node-top-three')).toEqual({
        range: [1, 6],
        centers: ['a', 'b', 'c'],
        links: ['0', '1', '2', '3'],
        inactive: [],
    });
});

it('keeps one observed date as a single window with no invented period pages', async () => {
    const { pages, show } = await temporalTour([6], [[3]]);
    expect(pages().eligible(second)).toBe(false);
    expect(show('temporal-most-connected-node-top-three')).toEqual({
        range: [6, 6],
        centers: ['a', 'd'],
        links: ['3'],
        inactive: [],
    });
});

// Split the observed dates after filtering the relationship type.
it('repartitions observed dates when changing relationship type on the same page', async () => {
    const { app, show } = await temporalTour();
    show(second);
    const frames = [['letter'], ['trade'], []].map((types) => {
        app.handleVistorianLinkTypeFilterChange(types);
        return show(second);
    });
    expect(frames).toEqual([
        { range: [2, 2], centers: ['a', 'b'], links: ['0'], inactive: ['c', 'd'] },
        { range: [4, 4], centers: ['b', 'c'], links: ['1'], inactive: ['a', 'd'] },
        { range: [3, 4], centers: ['b'], links: ['0', '1'], inactive: ['d'] },
    ]);
});

it('removes period pages when a relationship filter leaves one observed date', async () => {
    const { app, pages } = await temporalTour();
    pages();
    app.handleVistorianLinkTypeFilterChange(['meeting']);
    expect(pages().eligible(second)).toBe(false);
});

it('offers no dates when the selected relationship has no recorded presence', async () => {
    const { app, pages } = await temporalTour([1, 2], [[0], [1]]);
    pages();
    app.handleVistorianLinkTypeFilterChange(['meeting']);
    expect(pages()?.eligible('temporal-time-span')).toBeFalsy();
});

it('keeps viewer commands out of the user brush and uses observed events in a filtered detour', async () => {
    const { app, show, pages, timeWrites, state } = await temporalTour();
    app.forceUpdate = () => {};
    app.directRenderer.options.onTimeRange([3, 3]);
    show(second);
    expect(app.vistorianTimeRange).toEqual([3, 3]);
    app.handleVistorianLinkTypeFilterChange(['letter']);
    const prior = pages();
    expect(show('average-degree-centrality')).toEqual({ range: [1, 3], centers: [], links: [], inactive: [] });
    expect(app.selectCurrentPage('average-degree-centrality').caption).toContain('0.50 across all 4 nodes');
    expect(state.tourLinkContext).toEqual({});
    app.handleVistorianLinkTypeFilterChange(['letter', 'letter']);
    expect(pages()).toBe(prior);
    show('average-degree-centrality');
    expect(timeWrites()).toHaveLength(2);
    expect(app.vistorianTimeRange).toEqual([3, 3]);
});

it('clears a previous period and never invents a timestamp after an empty type filter', async () => {
    const { app, show, state } = await temporalTour([1, 2, 3], [[0], [1], [2]]);
    show(second);
    app.handleVistorianLinkTypeFilterChange(['meeting']);
    const frame = show(second);
    expect(frame.centers).toEqual([]);
    expect(frame.inactive).toEqual([]);
    expect(frame.links).toEqual([]);
    expect(state.tourLinkContext).toEqual({});
    expect(state.tourFocusActive).toBe(false);
    const page = app.selectCurrentPage('temporal-time-span');
    expect(page.kind).toBe('unavailable');
    expect(page.caption).not.toMatch(/1970|20\d\d|NaN/);
    expect(page.scene.time).toBeUndefined();
    expect(state.selectedNodes.nodes).toEqual([state.network.nodes[3]]);
});

it('never sends time or focus from a temporal page into another App', async () => {
    const first = await temporalTour();
    const secondApp = await temporalTour();
    expect(first.show(second).range).toEqual([3, 4]);
    expect(secondApp.timeWrites()).toEqual([]);
    expect(secondApp.state.tourFocusActive).toBe(false);
    first.app.handleSelectedWalkthroughChange('none');
    expect(secondApp.timeWrites()).toEqual([]);
});

it('restores a custom tour brush when leaving a period and clears the old inactive set', async () => {
    const { app, show, state } = await temporalTour();
    app.state.selectedWalkthrough = 'custom';
    app.vistorianTimeRange = [1, 2];
    expect(show(second).range).toEqual([3, 4]);
    expect(show('')).toEqual({ range: [1, 2], centers: [], links: [], inactive: [] });
    expect(state.tourLinkContext).toEqual({});
});

it('recovers the outline and caption after the last observed type is hidden and restored', async () => {
    const { app, show } = await temporalTour([1, 2, 3], [[0], [1], [2]]);
    expect(show(second).range).toEqual([2, 2]);
    app.handleVistorianLinkTypeFilterChange(['meeting']);
    expect(app.refreshTourPages()).toBe(true);
    expect(app.state.walkthroughData.children).toHaveLength(0);
    expect(show('').range).toEqual([1, 3]);
    const unavailable = app.getTourAvailability(app.state.selectedWalkthrough);
    expect(unavailable.enabled).toBe(false);
    expect(unavailable.message).toMatch(/observations/i);
    app.ensureCurrentTourReady();
    app.handleVistorianLinkTypeFilterChange([]);
    expect(app.refreshTourPages()).toBe(true);
    expect(app.state.walkthroughData.children.length).toBeGreaterThan(0);
    expect(app.state.captionNotice).toBe('');
    expect(show(second).range).toEqual([2, 2]);
});
