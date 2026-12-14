import { describe, expect, it, vi } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { getWalkthroughSlidePositions, getWalkthroughTopics } from '../src/walkthrough-util';
import { tourCatalog } from '../src/tour-catalog';
import { elements } from './helpers/elements';
import { marieApp } from './helpers/marie-app';

const firstDay = Date.UTC(1660, 11, 13);

async function overview(name = 'network-overview', slide = 'most-connected-node') {
    const { app, load } = marieApp();
    const source = tourCatalog.find((t) => t.name === name)!;
    const viewer = await load(source);
    const tour = app.state.walkthroughData as typeof source;
    const section = tour.children.findIndex((s) => s.children.some((p) => p.name === slide));
    Object.assign(app.state, {
        selectedWalkthrough: source.name,
        selectedWalkthroughTopics: getWalkthroughTopics(tour),
        currentSectionIndex: section,
        currentSlideIndex: tour.children[section].children.findIndex((p) => p.name === slide),
    });
    function read(range?: [number, number], types: string[] = []) {
        app.vistorianTimeRange = range;
        app.handleVistorianLinkTypeFilterChange(types);
        const caption = elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption');
        if (!caption) throw new Error('Missing slide caption region');
        const text = elements(caption)
            .map((el) => el.props.children)
            .filter((value) => typeof value === 'string')
            .join('');
        app.applyVisualizationIfNeeded();
        // Legacy slides use selectedNodes. Migrated slides must keep emphasis independent.
        const { tourFocusActive, tourEmphasis, selectedNodes } = viewer.state;
        const highlighted = (tourFocusActive ? tourEmphasis : selectedNodes).nodes.map((n) => n.id);
        return { text, highlighted };
    }
    return { app, read, viewer };
}

it('pauses a period caption for the visible path draft and restores its time, focus and caption on exit', async () => {
    const { app, viewer } = await overview('temporal-network-exploration', 'temporal-most-connected-node-second');
    const display = () => {
        const tree = elements(app.render());
        app.applyVisualizationIfNeeded();
        const caption = tree.find((el) => el.props['aria-label'] === 'Slide caption')!.props.children.props.children;
        const { time, tourFocus, tourEmphasis, temporalInactiveNodes } = viewer.state;
        const bookmark = tree.some((el) => el.props.className === 'canvas-bookmark-button');
        return { caption, time, tourFocus, tourEmphasis, temporalInactiveNodes, bookmark };
    };
    const before = display();
    expect(before.bookmark).toBe(true);
    expect(before.caption).toMatch(/Hubert Antheaume.*period 2.*45/);
    expect(before.tourFocus.links).toHaveLength(45);
    app.handlePathModeChange(true);
    expect(display()).toMatchObject({
        caption: expect.stringMatching(/start.*node/i),
        time: app.networkIds.fullRange,
        bookmark: false,
    });
    app.handleNodeSelectionChange(['2'], 'click');
    expect(display().caption).toMatch(/Marie Boucher.*next/i);
    app.handleNodeSelectionChange(['2', '0'], 'click');
    expect(display().caption).toContain('Marie Boucher → Hubert Antheaume');
    app.handleSelectionClear('undo');
    expect(display().caption).not.toContain('Marie Boucher → Hubert Antheaume');
    app.handlePathModeChange(false);
    expect(display()).toEqual(before);
});

describe('More about uses the visible events in network-only Vistorian', () => {
    it('removes unranked details and section suggestions from both the controls and the outline', async () => {
        const { app } = await overview('network-overview', 'node-most-incoming-link');
        const outline = () => elements(app.render()).find((el) => el.props.expandableSlides)?.props.expandableSlides;
        const candidates = () => app.getMoreAboutCandidates().slide.map((item: { name: string }) => item.name);
        expect(candidates()).toContain('node-least-incoming-link');
        expect(outline().has('node-most-incoming-link')).toBe(true);
        app.vistorianTimeRange = [firstDay, firstDay];
        app.handleVistorianLinkTypeFilterChange(['Commerce']);
        expect(app.getVisibleTourLinks()).toHaveLength(0);
        expect(app.getMoreAboutCandidates()).toEqual({
            slide: [],
            section: [expect.objectContaining({ name: 'average-degree-centrality' })],
        });
        expect(outline().has('node-most-incoming-link')).toBe(false);
        const disabled = (kind: string) =>
            elements(app.render()).find((el) => el.props.id === `btn-${kind}-extension`)?.props.disabled;
        expect(disabled('slide')).toBe(true);
        expect(disabled('section')).toBe(false);
        app.handleSelectedSlideChange('node-cluster');
        expect(app.getMoreAboutCandidates().section).toEqual([]);
        expect(disabled('section')).toBe(true);
        app.handleVistorianLinkTypeFilterChange([]);
        app.vistorianTimeRange = undefined;
        expect(app.getMoreAboutCandidates().section.map((item: { name: string }) => item.name)).toEqual(
            expect.arrayContaining(['largest-cluster', 'smallest-cluster']),
        );
    });

    it('prunes an open detail when the time window changes and offers it again after clearing the brush', async () => {
        const { app } = await overview('network-overview', 'node-most-incoming-link');
        app.handleVistorianLinkTypeFilterChange(['Commerce']);
        app.handleSlideExtensionButtonClick();
        app.handleSelectedSlideChange('node-least-incoming-link');
        expect(app.getCurrentSlideName()).toBe('node-least-incoming-link');
        app.vistorianTimeRange = [firstDay, firstDay];
        app.componentDidUpdate();
        expect(app.getCurrentSlideName()).toBe('node-most-incoming-link');
        expect(app.getMoreAboutCandidates().slide).toEqual([]);
        app.vistorianTimeRange = undefined;
        expect(app.getMoreAboutCandidates().slide).toContainEqual(
            expect.objectContaining({ name: 'node-least-incoming-link' }),
        );
    });

    it('keeps zero-valued main pages and removes an expanded section page after a type change', async () => {
        const { app } = await overview('centrality-exploration', 'average-degree-centrality');
        const names = () => getWalkthroughSlidePositions(app.getCurrentWalkthrough()).map(({ slide }) => slide.name);
        const original = names();
        app.vistorianTimeRange = [firstDay, firstDay];
        app.handleSectionExtensionButtonClick();
        app.handleSelectedSlideChange('node-degree-outlier-top');
        expect(app.getCurrentSlideName()).toBe('node-degree-outlier-top');
        app.handleVistorianLinkTypeFilterChange(['Commerce']);
        const caption = elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption');
        expect(caption?.props.children.props.children).not.toMatch(/no links/i);
        app.componentDidUpdate();
        expect(names()).toEqual(original);
        expect(app.getCurrentSlideName()).toBe('average-degree-centrality');
        expect(app.selectCurrentPage()).toMatchObject({ kind: 'ready', caption: expect.stringContaining('0.00') });
        expect(app.getMoreAboutCandidates().section).toEqual([]);
        app.handleVistorianLinkTypeFilterChange([]);
        expect(app.getMoreAboutCandidates().section).toContainEqual(
            expect.objectContaining({ name: 'node-degree-outlier-top' }),
        );
    });
});

describe('ordinary pages across Marie Boucher filter changes', () => {
    it('restores the full graph after the first day and does not write an unchanged frame twice', async () => {
        const { read, viewer } = await overview();
        const full = read();
        expect(full.text).toMatch(/Hubert Antheaume.*99 links/);
        expect(full.highlighted).toEqual(['marie-node-0']);
        const writes = viewer.setParam.mock.calls.length;
        expect(read()).toEqual(full);
        expect(viewer.setParam).toHaveBeenCalledTimes(writes);
        expect(read([firstDay, firstDay]).highlighted).toEqual(['marie-node-2']);
        expect(read()).toEqual(full);
    });

    it('keeps the selected person independent of the featured leader', async () => {
        const { read, viewer } = await overview();
        viewer.renderer.setSelection(['marie-node-4']);
        read();
        expect({
            selected: viewer.state.selectedNodes.nodes.map((n) => n.id),
            emphasized: viewer.state.tourEmphasis.nodes.map((n) => n.id),
        }).toEqual({ selected: ['marie-node-4'], emphasized: ['marie-node-0'] });
    });

    it('uses the only visible event in the first-day caption', async () => {
        const { read } = await overview();
        expect(read([firstDay, firstDay]).text).toMatch(/Marie Boucher.*\b1 link\b/);
    });

    it('uses the same relationship type in the caption and the emphasized node', async () => {
        const { read } = await overview();
        expect(read(undefined, ['Commerce'])).toEqual({
            text: expect.stringMatching(/Marie Boucher.*31 links/),
            highlighted: ['marie-node-2'],
        });
    });

    it('clears the old leader when the time and type intersection contains no events', async () => {
        const { read } = await overview();
        read();
        expect(read([firstDay, firstDay], ['Commerce']).highlighted).toEqual([]);
    });
});

// The chain has a unique middle node. Moving across the map should change
// hover feedback without recalculating the ranking or moving the camera.
it('keeps both incident events in view without reranking on 30 hovers', () => {
    const locations = ['a', 'b', 'c'].map((id, _nid) => ({ id, _nid, name: id, lat: 52, lon: 4 + _nid }));
    const flows = [
        { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
        { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
    ];
    const map = new GeoFlow({
        locations,
        flows,
        directed: true,
        activeTourSlide: true,
        selectedLocationIds: [],
        slideName: 'highest-betweenness-centrality',
        mapDrawingControlVisible: false,
        onNodeSelectionChange() {},
    }) as any;
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const rank = vi.spyOn(require('ngraph.centrality'), 'betweenness');
    const subject = () => map.getCurrentScene().focus.links.map((e: { id: string }) => e.id);
    expect(subject()).toEqual(['ab', 'bc']);
    for (let i = 0; i < 30; i++) {
        map.state = { ...map.state, highlight: { type: 'location', locationId: locations[i % 3].id } };
        expect(subject()).toEqual(['ab', 'bc']);
    }
    expect(rank).toHaveBeenCalledOnce();
});

it('projects Marie community colors by renderer ID, clears them on exit and never modifies the original dataset', async () => {
    const { app, load } = marieApp();
    const tour = tourCatalog.find((t) => t.name === 'community-exploration')!;
    const viewer = await load(tour);
    app.state.selectedWalkthrough = tour.name;
    app.state.selectedWalkthroughTopics = getWalkthroughTopics(app.state.walkthroughData);
    const selection = vi.spyOn(viewer.renderer, 'setSelection');
    let slide = 'node-cluster';
    app.getCurrentSlideName = () => slide;
    const before = structuredClone(app.state.nodeData);
    app.applyVisualizationIfNeeded();
    const first = app.selectCurrentPage();
    expect(first.scene.clusterByNode.size).toBeGreaterThan(1);
    expect(first.scene.clusterByNode.get('0')).toBe('3');
    expect(viewer.state.nodeClusterColors['marie-node-0']).toBe('#1f77b4');
    const thirdColor = viewer.state.nodeClusterColors['marie-node-34'];
    expect(Object.keys(viewer.state.nodeClusterColors).length).toBe(first.scene.clusterByNode.size);
    for (const [id, cluster] of first.scene.clusterByNode) {
        expect(viewer.state.nodeClusterColors['marie-node-' + id]).toMatch(/^#[a-f\d]{6}$/i);
        expect(first.scene.clusterOrder).toContain(cluster);
    }
    slide = 'most-connected-outside-cluster-3';
    app.applyVisualizationIfNeeded();
    expect(viewer.state.tourFocus.links).toHaveLength(40);
    expect(new Set(Object.values(viewer.state.nodeClusterColors))).toEqual(new Set([thirdColor]));
    slide = 'highest-betweenness-centrality';
    app.applyVisualizationIfNeeded();
    expect(viewer.state.nodeClusterColors).toEqual({});
    expect(viewer.state.tourEmphasis.nodes).toHaveLength(1);
    expect(selection).not.toHaveBeenCalled();
    expect(app.state.nodeData).toEqual(before);
});

it('shares the outline and extension checks within a render, then invalidates them when topics or filters change', async () => {
    const { app } = await overview('network-overview', 'node-most-incoming-link');
    const before = app.getCurrentWalkthrough();
    expect(app.getCurrentWalkthrough()).toBe(before);
    const request = vi.spyOn(app, 'currentPageRequest');
    const expandable = () => elements(app.render()).find((el) => el.props.expandableSlides)?.props.expandableSlides;
    expect(expandable().has('node-most-incoming-link')).toBe(true);
    expect(request.mock.calls.filter(([id]) => id === 'node-least-incoming-link')).toHaveLength(1);
    app.vistorianTimeRange = [firstDay, firstDay];
    app.handleVistorianLinkTypeFilterChange(['Commerce']);
    expect(expandable().has('node-most-incoming-link')).toBe(false);
    app.handleWalkthroughTopicChange([]);
    expect(app.getCurrentWalkthrough()).not.toBe(before);
    expect(app.getCurrentWalkthrough().children).toEqual([]);
});
