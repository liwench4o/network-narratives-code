import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { message, notification, Upload, Tree } from 'antd';
import FileSaver from 'file-saver';
import App from '../src/components/App';
import PanelConfiguration from '../src/components/PanelConfiguration';
import { elements } from './helpers/elements';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { getWalkthroughSlidePositions } from '../src/walkthrough-util';
import { tourCatalog } from '../src/tour-catalog';
import type { Slide, Walkthrough } from '../src/interfaces';
import library from '../assets/walkthroughs/library.json';

vi.mock('file-saver', () => ({ default: { saveAs: vi.fn() } }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));
beforeEach(() => {
    vi.spyOn(notification, 'close').mockImplementation(() => undefined);
    vi.spyOn(message, 'info').mockImplementation(vi.fn());
    vi.spyOn(message, 'error').mockImplementation(vi.fn());
});
afterEach(() => vi.restoreAllMocks());

const source = (name: string) => structuredClone(tourCatalog.find((t) => t.name === name)!);
const slide = (id: string) => structuredClone(library.children[0].children.find((s) => s.name === id)!) as Slide;
const names = (tour: Walkthrough) => getWalkthroughSlidePositions(tour).map((p) => p.slide.name);
function custom(...ids: string[]): Walkthrough {
    const tour = source('network-overview');
    tour.children = [{ ...tour.children[0], children: ids.map(slide) }];
    return { ...tour, name: 'custom', walkthroughType: 'custom' };
}

function setup(map = false) {
    const app = new App({}) as any;
    app.showWalkthroughStart = vi.fn();
    app.setState = (update: any, callback?: () => void) => {
        Object.assign(app.state, typeof update === 'function' ? update(app.state) : update);
        callback?.();
    };
    const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({
        id,
        _nid,
        name: id.toUpperCase(),
        ...(map && { lat: 50, lon: _nid + 1 }),
    }));
    const edges = ['ab', 'bc', 'bd'].map(([origin, dest], i) => ({
        id: String(i),
        origin,
        dest,
        weight: map ? i + 1 : 1,
    }));
    Object.assign(app.state, {
        datasetStatus: 'ready',
        selectedWalkthrough: 'none',
        isVistorian: !map,
        withGeography: map,
        nodeData: nodes,
        linkData: edges,
        datasetCapabilities: analyzeDatasetCapabilities({ directed: map }, nodes, edges),
    });
    return app;
}

it('filters custom imports, nested details and reopen without changing the source', () => {
    const app = setup();
    const data = custom('node-number', 'geographic-position', 'node-a-in-out-balance');
    data.children[0].children[0].children = [slide('path-strongest-link')];
    const original = structuredClone(data);
    app.handleWalkthroughDataChange(data);
    expect(names(app.state.walkthroughData)).toEqual(['node-number']);
    expect(app.handleSelectedWalkthroughChange('custom')).toBe(true);
    expect(names(app.getCurrentWalkthrough())).toEqual(['node-number']);
    expect(app.state.totalSlideNumber).toBe(1);
    app.handleSelectedWalkthroughChange('none');
    const map = setup(true);
    Object.assign(app.state, {
        datasetCapabilities: map.state.datasetCapabilities,
        isVistorian: false,
        withGeography: true,
    });
    expect(app.handleSelectedWalkthroughChange('custom')).toBe(true);
    expect(names(app.getCurrentWalkthrough())).toEqual(names(data));
    expect(data).toEqual(original);
});

it('disables an empty imported tour while another tour is selected', () => {
    const app = setup();
    app.handleWalkthroughDataChange(custom('path-strongest-link', 'node-a-in-out-balance', 'geographic-position'));
    expect(app.getTourAvailability('custom')).toMatchObject({ enabled: false, reason: 'unsupported-dataset' });
    expect(app.handleSelectedWalkthroughChange('custom')).toBe(false);
    expect(app.getCurrentWalkthrough().children).toEqual([]);
});

it('reads the selected JSON locally and never submits the file to an upload endpoint', async () => {
    const app = setup();
    const props = elements(app.render()).find((el) => el.props.onWalkthroughDataChange)!.props;
    const panel = new PanelConfiguration(props);
    panel.setState = vi.fn();
    const input = elements(panel.render()).find((el) => el.type === Upload)!;
    expect(input.props.action).toBeUndefined();
    const raw = source('network-overview');
    expect(await input.props.beforeUpload(new Blob([JSON.stringify(raw)]))).toBe(false);
    expect(app.state.selectedWalkthrough).toBe('custom');
    expect(app.state.walkthroughSourceData.name).toBe('custom');
    expect(await input.props.beforeUpload(new Blob(['{"children":[3]}']))).toBe(false);
    expect(message.error).toHaveBeenCalled();
    expect(
        await input.props.beforeUpload(
            new Blob([
                '{"title":"Bad","children":[{"title":"Broken","name":"section","moreAbout":{"groups":[1]},"children":[]}]}',
            ]),
        ),
    ).toBe(false);
    expect(message.error).toHaveBeenCalledTimes(2);
    expect(app.state.walkthroughSourceData.title).toBe(raw.title);
});

it('keeps the saved custom tour when a file read finishes after switching datasets', async () => {
    const app = setup();
    const saved = custom('node-number');
    app.handleWalkthroughDataChange(saved, () => undefined);
    app.state.selectedExampleDataset = { value: 'marie-boucher', label: 'Marie Boucher' };
    const props = elements(app.render()).find((el) => el.props.onWalkthroughDataChange)!.props;
    expect(props.datasetId).toBe('marie-boucher');
    const panel = new PanelConfiguration(props);
    panel.setState = vi.fn();
    const file = new Blob([JSON.stringify(source('network-overview'))]);
    const importing = panel.handleWalkthroughImport(file);
    // Change datasets before the asynchronous file read resumes.
    panel.componentDidUpdate({ ...props, datasetId: 'commuters' });
    await importing;
    expect(app.state.selectedWalkthrough).toBe('none');
    expect(app.state.customWalkthroughData).toBe(saved);
    expect(app.showWalkthroughStart).not.toHaveBeenCalled();
});

it.each([true, false])('uses separate group, pair and path picks in a mixed custom tour (map %s)', (map) => {
    const app = setup(map);
    const groups = { a: ['a', 'b'], b: ['c', 'd'] };
    Object.assign(app.state.selectionSnapshot, {
        latestNodeIds: ['a', 'c'],
        pathDraftNodeIds: ['b', 'd'],
        recentSubgraphs: [groups.a, groups.b],
    });
    app.handleWalkthroughDataChange(custom('shortest-path-summary', 'number-of-nodes-a', 'path-node-count'));
    expect(app.handleSelectedWalkthroughChange('custom')).toBe(true);
    const page = (id: string) => app.selectCurrentPage(id);
    expect(page('number-of-nodes-a').scene.selection).toEqual({ kind: 'two-subgraphs', groups });
    expect(page('number-of-nodes-a').scene.legend.map((x: any) => x.label)).toContain('Subgraph A');
    expect(page('shortest-path-summary').scene.legend).toHaveLength(4);
    expect(page('path-node-count').scene.route.ids).toEqual(['b', 'd']);
    expect(page('path-node-count').scene.legend[0].label).toBe('Selected path');
    app.handleNodeSelectionChange(['c'], 'click');
    expect(page('number-of-nodes-a').scene.selection.groups).toEqual(groups);
    expect(page('path-node-count').scene.route.ids).toEqual(['b', 'd']);
    app.state.selectionSnapshot.recentSubgraphs = [groups.a, ['b', 'd']];
    expect(page('number-of-nodes-a').kind).toBe('unavailable');
});

it('round-trips a group requirement, never exporting the selected IDs', async () => {
    const app = setup(true);
    const data = source('two-subgraphs-comparison');
    app.state.selectionSnapshot.recentSubgraphs = [
        ['a', 'b'],
        ['c', 'd'],
    ];
    app.handleWalkthroughDataChange(data);
    const props = elements(app.render()).find((el) => el.props.onWalkthroughDataChange)!.props;
    const panel = new PanelConfiguration(props);
    panel.handleExportConfirm();
    const file = vi.mocked(FileSaver.saveAs).mock.calls.at(-1)![0] as Blob;
    const exported = JSON.parse(await file.text());
    expect(exported).toMatchObject({
        name: 'custom',
        walkthroughType: 'custom',
        selectionRequirement: 'two-subgraphs',
    });
    expect(exported).not.toHaveProperty('groups');
    app.handleWalkthroughDataChange(exported);
    expect(app.handleSelectedWalkthroughChange('custom')).toBe(true);
    expect(app.selectCurrentPage('number-of-nodes-a').scene.selection.groups).toEqual({ a: ['a', 'b'], b: ['c', 'd'] });
    const network = setup();
    network.handleWalkthroughDataChange(exported);
    expect(network.getTourAvailability('custom').reason).toBe('unsupported-dataset');
});

it('drops the old working outline when replacing an active custom with an unsupported template', () => {
    const app = setup();
    app.handleWalkthroughDataChange(custom('node-number'));
    app.handleSelectedWalkthroughChange('custom');
    app.handleWalkthroughDataChange(custom('geographic-position'), () => app.handleSelectedWalkthroughChange('custom'));
    expect(names(app.getCurrentWalkthrough())).toEqual([]);
    expect(app.state.totalSlideNumber).toBe(0);
    expect(app.getTourAvailability('custom').enabled).toBe(false);
});

function openPage(app: any, name: string, page: string) {
    const tour = source(name);
    app.handleWalkthroughDataChange(tour);
    app.state.selectedWalkthrough = name;
    app.handleSelectedSlideChange(page);
    expect(app.getCurrentSlideName()).toBe(page);
}

function bookmarks(app: any) {
    const panel = new PanelConfiguration(elements(app.render()).find((el) => el.props.onWalkthroughDataChange)!.props);
    const container = elements(panel.render()).find((el) => el.props.id === 'bookmark-svg')!;
    const tree = elements(container).find((el) => el.type === Tree)!;
    const keys = tree.props.treeData[0].children.map((n: any) => n.key);
    return { keys, open: (i = 0) => tree.props.onSelect([keys[i]], {}) };
}

it.each([true, false])(
    'restores a bookmark through the real tree with the right source and progress (map %s)',
    (map) => {
        const app = setup(map);
        openPage(app, 'network-overview', 'node-number');
        const index = app.state.currentSlidePosition;
        app.handleStarButtonClick();
        openPage(app, 'community-exploration', 'node-cluster');
        bookmarks(app).open();
        expect(app.state.selectedWalkthrough).toBe('network-overview');
        expect(app.getCurrentSlideName()).toBe('node-number');
        expect(app.state.currentSlidePosition).toBe(index);
        expect(app.selectCurrentPage().kind).toBe('ready');
        app.handleStarButtonClick();
        expect(bookmarks(app).keys).toEqual([]);
    },
);

it('distinguishes the same slide across custom and built-in pages, rejecting stale custom references', () => {
    const app = setup();
    openPage(app, 'network-overview', 'node-number');
    app.handleStarButtonClick();
    app.handleWalkthroughDataChange(custom('node-number'));
    app.handleSelectedWalkthroughChange('custom');
    app.handleSelectedSlideChange('node-number');
    app.handleStarButtonClick();
    const { keys } = bookmarks(app);
    expect(new Set(keys).size).toBe(2);
    app.handleWalkthroughDataChange(custom('link-number'));
    openPage(app, 'community-exploration', 'node-cluster');
    bookmarks(app).open(1);
    expect(message.info).toHaveBeenCalled();
    expect(app.getCurrentSlideName()).toBe('node-cluster');
    expect(app.state.captionNotice).toBe('');
    bookmarks(app).open(0);
    expect(app.getCurrentSlideName()).toBe('node-number');
});

it('reconstructs a saved More about child and refuses to reuse it after capabilities change', () => {
    const app = setup(true);
    openPage(app, 'network-overview', 'average-link-weight');
    app.handleSlideExtensionButtonClick();
    app.handleSelectedSlideChange('median-link-weight');
    expect(app.getCurrentSlideName()).toBe('median-link-weight');
    app.handleStarButtonClick();
    openPage(app, 'community-exploration', 'node-cluster');
    bookmarks(app).open();
    expect(app.getCurrentSlideName()).toBe('median-link-weight');
    expect(app.state.currentExtensionIndex).toBeGreaterThanOrEqual(0);
    openPage(app, 'community-exploration', 'node-cluster');
    app.state.datasetCapabilities = setup().state.datasetCapabilities;
    bookmarks(app).open();
    expect(app.getCurrentSlideName()).toBe('node-cluster');
    expect(message.info).toHaveBeenCalled();
});

it('withdraws an open first-ranked detail when a mixed custom selection becomes isolated', () => {
    const app = setup(true);
    app.state.linkData = app.state.linkData.filter((e: any) => e.dest !== 'd');
    const data = custom('node-name');
    data.children[0].children[0].moreAbout = ['largest-link-neighbor'];
    app.handleNodeSelectionChange(['b'], 'click');
    app.handleWalkthroughDataChange(data);
    app.handleSelectedWalkthroughChange('custom');
    app.handleSelectedSlideChange('node-name');
    app.handleSlideExtensionButtonClick();
    app.handleSelectedSlideChange('largest-link-neighbor');
    expect(app.getCurrentSlideName()).toBe('largest-link-neighbor');
    app.handleStarButtonClick();
    app.handleNodeSelectionChange(['d'], 'click');
    app.componentDidUpdate();
    expect(app.getCurrentSlideName()).toBe('node-name');
    expect(app.selectCurrentPage().caption).toContain('D');
    expect(app.getMoreAboutCandidates().slide).toEqual([]);
    bookmarks(app).open();
    expect(app.getCurrentSlideName()).toBe('node-name');
    app.handleNodeSelectionChange(['b'], 'click');
    expect(app.getMoreAboutCandidates().slide.map((s: Slide) => s.name)).toEqual(['largest-link-neighbor']);
    bookmarks(app).open();
    expect(app.getCurrentSlideName()).toBe('largest-link-neighbor');
});

it('does not let a saved or mixed page silently select the wrong node, pair, group or path', () => {
    const app = setup(true);
    app.handleWalkthroughDataChange(custom('node-name', 'node-a-degree', 'number-of-nodes-a', 'path-node-count'));
    app.handleSelectedWalkthroughChange('custom');
    app.handleNodeSelectionChange(['a', 'b', 'c'], 'click');
    for (const id of ['node-name', 'node-a-degree', 'number-of-nodes-a', 'path-node-count']) {
        const page = app.selectCurrentPage(id);
        expect(page, id).toMatchObject({ kind: 'unavailable', scene: { focus: 'neutral' } });
        expect(page.caption).toMatch(/select|choose|path|build/i);
    }
});

it('allows a genuine empty pair main result but declines the same empty detail', () => {
    const app = setup();
    app.handleNodeSelectionChange(['a', 'b'], 'click');
    app.handleWalkthroughDataChange(custom('common-neighbors'));
    app.handleSelectedWalkthroughChange('custom');
    expect(app.selectCurrentPage('common-neighbors')).toMatchObject({
        kind: 'ready',
        caption: expect.stringMatching(/no common/i),
    });
    expect(app.currentExtensionEligibility()('common-neighbors')).toBe(false);
    expect(app.currentExtensionEligibility()('unknown-detail')).toBe(false);
});

it('keeps a built-in comparison main page visible when the pair has no common neighbors', () => {
    const app = setup();
    app.handleNodeSelectionChange(['a', 'b'], 'click');
    app.state.tourSelection = { kind: 'two-nodes', nodeIds: ['a', 'b'] };
    openPage(app, 'two-nodes-comparison', 'common-neighbors');
    app.componentDidUpdate();
    const tree = elements(app.render());
    expect(tree.find((el) => el.props['aria-label'] === 'Slide caption')!.props.children.props.children).toMatch(
        /no common neighbors/i,
    );
    expect(app.currentExtensionEligibility()('common-neighbors')).toBe(false);
});

it('hides a stale group extension when the two regions no longer have any links between them', () => {
    const app = setup(true);
    const data = custom('number-of-nodes-a');
    data.children[0].children[0].moreAbout = ['inter-subgraph-strongest-link'];
    app.state.selectionSnapshot.recentSubgraphs = [['a'], ['b']];
    app.handleWalkthroughDataChange(data);
    app.handleSelectedWalkthroughChange('custom');
    app.handleSelectedSlideChange('number-of-nodes-a');
    app.handleSlideExtensionButtonClick();
    app.handleSelectedSlideChange('inter-subgraph-strongest-link');
    expect(app.getCurrentSlideName()).toBe('inter-subgraph-strongest-link');
    app.state.selectionSnapshot.recentSubgraphs = [['c'], ['d']];
    app.componentDidUpdate();
    expect(app.getCurrentSlideName()).toBe('number-of-nodes-a');
    expect(app.getMoreAboutCandidates().slide).toEqual([]);
});

it('removes path details after a valid draft is shortened to a single hop', () => {
    const app = setup(true);
    const data = custom('path-node-count');
    data.children[0].children[0].moreAbout = ['path-strongest-link'];
    app.state.selectionSnapshot.pathDraftNodeIds = ['a', 'b', 'c'];
    app.handleWalkthroughDataChange(data);
    app.handleSelectedWalkthroughChange('custom');
    app.handleSelectedSlideChange('path-node-count');
    app.handleSlideExtensionButtonClick();
    app.handleSelectedSlideChange('path-strongest-link');
    expect(app.getCurrentSlideName()).toBe('path-strongest-link');
    app.state.selectionSnapshot.pathDraftNodeIds = ['a', 'b'];
    app.componentDidUpdate();
    expect(app.getCurrentSlideName()).toBe('path-node-count');
    expect(app.getMoreAboutCandidates().slide).toEqual([]);
});
