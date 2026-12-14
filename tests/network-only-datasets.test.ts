import { message, notification } from 'antd';
import { expect, it, vi } from 'vitest';
import PathControls from '../src/components/PathControls';
import { tourCatalog } from '../src/tour-catalog';
import { elements } from './helpers/elements';
import { marieApp } from './helpers/marie-app';

const egoTour = tourCatalog.find((tour) => tour.name === 'ego-network-analysis')!;

it('keeps region-only suggestions out of Related tours on a Marie neighborhood page', async () => {
    const { app, load } = marieApp();
    await load(egoTour);
    app.state.selectedWalkthrough = 'ego-network-analysis';
    app.handleNodeSelectionChange(['2'], 'click');
    app.handleSelectedSlideChange('neighboring-node-node');
    expect(app.selectCurrentPage().caption).toContain('58 direct neighbors');
    const button = elements(app.render()).find((el) => el.props.id === 'btn-related-walkthrough')!;
    expect(button.props.disabled).toBe(true);
    const info = vi.spyOn(notification, 'info').mockImplementation(() => undefined);
    app.showRelatedWalkthrough();
    expect(info).not.toHaveBeenCalled();
});

it('acknowledges the final Ego page even though there is no other one-node tour', async () => {
    const { app, load } = marieApp();
    await load(egoTour);
    app.state.selectedWalkthrough = 'ego-network-analysis';
    app.handleNodeSelectionChange(['2'], 'click');
    app.handleSelectedSlideChange('neighboring-node-proportion-neighbor');
    const complete = vi.spyOn(notification, 'success').mockImplementation(() => undefined);
    app.handleNextSlideButtonClick();
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ key: 'walkthrough-end' }));
});

it('shows only viable directed starts in the path editor, including after a time filter', async () => {
    const { app, load } = marieApp();
    const { state } = await load();
    app.handlePathModeChange(true);
    app.applyVisualizationIfNeeded();
    const starts = () => state.tourFocus.nodes.map((n) => n.id);
    expect(starts()).toHaveLength(85);
    expect(starts()).toContain('marie-node-2');
    expect(starts()).not.toContain('marie-node-1');
    const firstDay = Date.UTC(1660, 11, 13);
    app.vistorianTimeRange = [firstDay, firstDay];
    app.applyVisualizationIfNeeded();
    expect(starts()).toHaveLength(1);
    app.handleVistorianLinkTypeFilterChange(['Commerce']);
    app.applyVisualizationIfNeeded();
    expect(starts()).toEqual([]);
    const caption = elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption')!;
    expect(caption.props.children.props.children).toMatch(/no .*link|no .*path/i);
});

it('shows the current ordered path by name and stops reporting a cleared selection as current', async () => {
    const { app, load } = marieApp();
    await load();
    const tree = () => elements(app.render());
    const counts = () => tree().filter((el) => el.props.className === 'selection-history-count');
    app.handlePathModeChange(true);
    app.handleNodeSelectionChange(['2'], 'click');
    app.handleNodeSelectionChange(['2', '0'], 'click');
    app.handleNodeSelectionChange(['2', '0', '1'], 'click');
    app.handleSelectionClear('undo');
    app.handlePathModeChange(false);
    const controls = tree().find((el) => el.type === PathControls)!;
    expect(controls.props.nodeLabels).toEqual(['Marie Boucher', 'Hubert Antheaume']);
    expect(controls.props.directed).toBe(true);
    const caption = tree().find((el) => el.props['aria-label'] === 'Slide caption')!;
    expect(caption.props.children.props.children).toMatch(/Marie Boucher → Hubert Antheaume.*Follow a Path/);
    expect(counts()[0].props.children).toContain(2);
    expect(app.getTourAvailability('follow-a-path').enabled).toBe(true);
    app.handleResetButtonClick();
    expect(counts()).toEqual([]);
    expect(app.getTourAvailability('follow-a-path').enabled).toBe(false);
});

it('distinguishes single and pair picks from an ordered route in the network caption', async () => {
    const { app, load } = marieApp();
    await load();
    const caption = () =>
        elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption')!.props.children.props.children;
    app.handleNodeSelectionChange(['2'], 'click');
    expect(caption()).toMatch(/Marie Boucher.*Ego-network Analysis/);
    app.handleNodeSelectionChange(['2', '0'], 'click');
    expect(caption()).toMatch(/Marie Boucher.*Hubert Antheaume.*Possible Paths/);
    expect(app.getTourAvailability('follow-a-path').enabled).toBe(false);
});

it('keeps the node count and Tour choices in sync with the viewer on returning to None', async () => {
    const { app, load } = marieApp();
    const { state } = await load();
    app.state.selectedWalkthrough = 'ego-network-analysis';
    app.handleNodeSelectionChange(['2'], 'click');
    app.handleSelectedWalkthroughChange('none');
    expect(state.selectedNodes.nodes).toHaveLength(0);
    expect(app.getTourAvailability('ego-network-analysis').enabled).toBe(false);
    expect(elements(app.render()).some((el) => el.props.id === 'selection-history')).toBe(false);
});

it('offers only Marie Boucher in the network-only group of the dataset picker', () => {
    const { app } = marieApp();
    app.setState({ datasetModalVisible: true });
    const picker = elements(app.render()).find((el) => el.props.id === 'select-data');
    const group = elements(picker).find((el) => el.key === 'network-only');
    const options = elements(group).filter((el) => el.props.value !== undefined);
    expect(options.map((el) => el.props.value)).toEqual(['marie-boucher']);
});

it('explains map-only tours in the picker even with a valid selection history', async () => {
    const { app, load } = marieApp();
    await load();
    vi.spyOn(message, 'info').mockImplementation(() => undefined as never);
    app.handleNodeSelectionChange(['0', '2'], 'click');
    const reasons = app.getTourAvailabilityMap();
    expect(reasons['two-nodes-comparison'].enabled).toBe(true);
    for (const name of ['subgraph-overview', 'two-subgraphs-comparison']) {
        expect(reasons[name]).toMatchObject({
            enabled: false,
            reason: 'unsupported-dataset',
            message: expect.stringMatching(/network-only/i),
        });
    }
    Object.assign(app.state.selectionSnapshot, {
        latestSelectionSource: 'lasso',
        recentSubgraphs: [
            ['1', '3'],
            ['0', '2'],
        ],
    });
    for (const name of ['subgraph-overview', 'two-subgraphs-comparison']) {
        expect(app.handleSelectedWalkthroughChange(name)).toBe(false);
        expect(app.state.captionNotice).toBe(reasons[name].message);
        expect(app.state.selectedWalkthrough).toBe('none');
    }
});

it.each(['subgraph-overview', 'two-subgraphs-comparison'])(
    'leaves %s and its outline behind when switching from a map to a network',
    async (name) => {
        const { app, load } = marieApp();
        const source = tourCatalog.find((tour) => tour.name === name)!;
        Object.assign(app.state, {
            isVistorian: false,
            withGeography: true,
            selectedWalkthrough: name,
            walkthroughSourceData: source,
            walkthroughData: source,
            selectedSlideName: source.children[0].children[0].name,
        });
        const { state } = await load();
        expect(app.state.selectedWalkthrough).toBe('none');
        expect(app.state.selectedSlideName).toBe('none');
        expect(app.state.walkthroughData.children).toEqual([]);
        expect(app.state.walkthroughSourceData.children).toEqual([]);
        expect(app.getTourAvailability(name).reason).toBe('unsupported-dataset');
        app.handleNodeSelectionChange(['2'], 'click');
        expect(app.getTourAvailability('ego-network-analysis').enabled).toBe(true);
        expect(state.tourFocusActive).toBe(false);
    },
);
