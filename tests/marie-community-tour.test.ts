import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { tourCatalog } from '../src/tour-catalog';
import { getWalkthroughSlidePositions } from '../src/walkthrough-util';
import { marieApp } from './helpers/marie-app';
import { elements } from './helpers/elements';

const ids = (rows: readonly { id: string | number }[]) => rows.map(({ id }) => String(id));

async function communityViewer(name = 'community-exploration') {
    const { app, load } = marieApp();
    const { state, renderer } = await load(tourCatalog.find((tour) => tour.name === name)!);
    app.state.selectedWalkthrough = name;
    const outline = () => getWalkthroughSlidePositions(app.getCurrentWalkthrough()).map(({ slide }) => slide.name);
    function show(id: string) {
        app.handleSelectedSlideChange(id);
        expect(app.getCurrentSlideName()).toBe(id);
        app.applyVisualizationIfNeeded();
        return app.selectCurrentPage().caption as string;
    }
    const suggestions = (kind: 'slide' | 'section') =>
        app.getMoreAboutCandidates()[kind].map((page: { name: string }) => page.name);
    return { app, state, renderer, outline, show, suggestions };
}

it('gives all 14 Marie communities distinct colors in the overview', async () => {
    const { show, state } = await communityViewer();
    expect(show('node-cluster')).toContain('14 clusters');
    expect(state.tourFocusActive).toBe(false);
    expect(new Set(Object.keys(state.nodeClusterColors))).toEqual(new Set(ids(state.network.nodes)));
    expect(new Set(Object.values(state.nodeClusterColors)).size).toBe(14);
});

it('uses the standard canvas and caption layout on cluster slides in both tours', async () => {
    for (const name of ['community-exploration', 'network-overview']) {
        const { app, show } = await communityViewer(name);
        for (const id of name === 'community-exploration'
            ? ['node-cluster', 'largest-cluster', 'link-number-clusters']
            : ['node-cluster']) {
            const caption = show(id);
            const content = elements(app.render()).find((el) => el.props.id === 'layout-content')!;
            const html = renderToStaticMarkup(content);
            expect(html).toContain('id="network"');
            expect(html).toContain(caption);
            expect(html).not.toMatch(/Cluster legend|Preview a cluster|Back to slide/);
        }
    }
});

it('keeps the seven community pages and all ten rank details aligned with the original events', async () => {
    const { app, show, outline, state, renderer, suggestions } = await communityViewer();
    const main = [
        'node-cluster',
        'largest-cluster',
        'smallest-cluster',
        'most-connected-node-cluster',
        'link-number-clusters',
        'most-connected-outside-cluster',
        'least-connected-outside-cluster',
    ];
    expect(outline()).toEqual(main);
    renderer.setSelection(['marie-node-4']);
    show('node-cluster');
    const colors: Record<string, string> = { ...state.nodeClusterColors };
    const members = () => ids(state.tourFocus.nodes);
    show('largest-cluster');
    const largest = members();
    show('smallest-cluster');
    const smallest = members();
    expect(show('link-number-clusters')).toContain('0 events');
    expect(new Set(members())).toEqual(new Set([...largest, ...smallest]));
    expect(new Set(Object.values(state.nodeClusterColors)).size).toBe(2);
    expect(state.tourFocus.links).toEqual([]);

    for (const base of main.filter((name) => name !== 'node-cluster' && name !== 'link-number-clusters')) {
        show(base);
        const details = [base + '-2', base + '-3'];
        expect(suggestions('slide')).toEqual(details);
        app.handleSlideExtensionButtonClick();
        const groups = new Set<string>();
        for (const [rank, id] of [base, ...details].entries()) {
            const caption = show(id);
            const focused = members();
            const group = new Set(focused);
            const color = colors[focused[0]];
            groups.add(color);
            expect(state.tourFocusActive, id).toBe(true);
            expect(state.nodeClusterColors, id).toEqual(Object.fromEntries(focused.map((node) => [node, color])));
            expect(group, id).toEqual(new Set(Object.keys(colors).filter((node) => colors[node] === color)));
            if (base === 'most-connected-node-cluster') {
                const leader = ['marie-node-0', 'marie-node-2', 'marie-node-34'][rank];
                const events = state.network.links.filter((e) => e.source === leader || e.target === leader);
                expect(ids(state.tourEmphasis.nodes)).toEqual([leader]);
                expect(group.has(leader)).toBe(true);
                expect(ids(state.tourFocus.links)).toEqual(ids(events));
                expect(caption).toContain(events.length + ' events');
            } else if (base.includes('outside')) {
                const crossing = state.network.links.filter((e) => group.has(e.source) !== group.has(e.target));
                expect(crossing).toHaveLength(base.startsWith('most') ? [66, 45, 40][rank] : 0);
                expect(ids(state.tourFocus.links)).toEqual(ids(crossing));
                expect(ids(state.tourEmphasis.links)).toEqual(ids(crossing));
                expect(caption).toContain(crossing.length + ' events');
            } else {
                expect(group.size).toBe(base === 'largest-cluster' ? [45, 42, 28][rank] : 2);
                expect(caption).toContain(((100 * group.size) / 188).toFixed(2) + '%');
            }
        }
        expect(groups.size).toBe(3);
    }
    expect(outline()).toHaveLength(17);
    expect(ids(state.selectedNodes.nodes)).toEqual(['marie-node-4']);
});

it('opens Community details from Network Overview and clears the palette on a non-cluster page', async () => {
    const { app, show, state, suggestions } = await communityViewer('network-overview');
    expect(show('node-cluster')).toContain('14 clusters');
    const full = { ...state.nodeClusterColors };
    expect(suggestions('section')).toEqual(['largest-cluster', 'smallest-cluster']);
    app.handleSectionExtensionButtonClick();
    show('largest-cluster');
    expect(state.tourFocus.nodes).toHaveLength(45);
    app.handleSlideExtensionButtonClick();
    show('largest-cluster-2');
    expect(state.tourFocus.nodes).toHaveLength(42);
    show('smallest-cluster');
    expect(state.tourFocus.nodes).toHaveLength(2);
    show('node-number');
    expect(state.nodeClusterColors).toEqual({});
    expect(state.tourFocusActive).toBe(false);
    show('node-cluster');
    expect(state.nodeClusterColors).toEqual(full);
});

it('partitions the 98 Commerce events using only the 66 participants and restores the full overview', async () => {
    const { app, show, state } = await communityViewer();
    show('node-cluster');
    const full = { ...state.nodeClusterColors };
    app.handleVistorianLinkTypeFilterChange(['Commerce']);
    const events = state.network.links.filter((event) => event.linkType === 'Commerce');
    const active = new Set(events.flatMap(({ source, target }) => [source, target]));
    expect(events).toHaveLength(98);
    expect(active.size).toBe(66);
    const overview = show('node-cluster');
    expect(overview).toContain('66 active nodes');
    expect(overview).toContain('11 clusters');
    expect(new Set(Object.keys(state.nodeClusterColors))).toEqual(active);
    const inactive = ids(state.network.nodes).filter((node) => !active.has(node));
    expect(inactive).toHaveLength(122);
    expect(new Set(Object.keys(state.temporalInactiveNodes))).toEqual(new Set(inactive));
    expect(show('largest-cluster')).toMatch(/15 .*22\.73%.*66 active.*2 clusters are tied/);
    expect(state.tourFocus.nodes).toHaveLength(15);
    expect(show('most-connected-node-cluster')).toMatch(/Marie Boucher.*31/);
    const marie = 'marie-node-2';
    expect(ids(state.tourEmphasis.nodes)).toEqual([marie]);
    expect(ids(state.tourFocus.links)).toEqual(
        ids(events.filter(({ source, target }) => source === marie || target === marie)),
    );
    app.handleVistorianLinkTypeFilterChange([]);
    expect(show('node-cluster')).toContain('14 clusters');
    expect(state.nodeClusterColors).toEqual(full);
    expect(state.temporalInactiveNodes).toEqual({});
    expect(state.tourFocusActive).toBe(false);
});

it('prunes missing ranks and clears colors when the first day has no matching events', async () => {
    const { app, show, state, outline, suggestions } = await communityViewer();
    show('largest-cluster');
    app.handleSlideExtensionButtonClick();
    show('largest-cluster-3');
    const first = Date.UTC(1660, 11, 13);
    app.vistorianTimeRange = [first, first];
    app.componentDidUpdate();
    expect(app.getCurrentSlideName()).toBe('largest-cluster');
    expect(outline()).not.toContain('largest-cluster-2');
    expect(suggestions('slide')).toEqual([]);
    expect(show('node-cluster')).toMatch(/\b1 cluster\b/);
    expect(Object.keys(state.nodeClusterColors).sort()).toEqual(['marie-node-2', 'marie-node-53']);
    expect(Object.keys(state.temporalInactiveNodes)).toHaveLength(186);
    expect(state.time).toEqual([first, first]);
    show('link-number-clusters');
    expect(app.selectCurrentPage().kind).toBe('unavailable');
    expect(state.tourFocusActive).toBe(false);
    expect(state.nodeClusterColors).toEqual({});
    show('most-connected-node-cluster');
    expect(suggestions('slide')).toEqual(['most-connected-node-cluster-2']);
    expect(state.tourFocus.links).toHaveLength(1);
    app.handleVistorianLinkTypeFilterChange(['Commerce']);
    app.componentDidUpdate();
    expect(app.selectCurrentPage().kind).toBe('unavailable');
    expect(state.nodeClusterColors).toEqual({});
    expect(state.tourFocusActive).toBe(false);
    expect(state.tourFocus.links).toEqual([]);
    expect(suggestions('slide')).toEqual([]);
    app.vistorianTimeRange = undefined;
    app.handleVistorianLinkTypeFilterChange([]);
    app.componentDidUpdate();
    expect(state.tourFocus.links).toHaveLength(99);
    show('largest-cluster');
    expect(suggestions('slide')).toEqual(['largest-cluster-2', 'largest-cluster-3']);
});

it('labels event counts in the built-in outline and expands external-event rankings with the same unit', async () => {
    const { app, show } = await communityViewer();
    const titles = () => getWalkthroughSlidePositions(app.getCurrentWalkthrough()).map(({ slide }) => slide.title);
    expect(titles().find((text) => /events between.*clusters/i.test(text))).toBeDefined();
    show('most-connected-outside-cluster');
    app.handleSlideExtensionButtonClick();
    expect(titles().filter((text) => /most external events/i.test(text))).toHaveLength(3);
    expect(titles().filter((text) => /fewest external events/i.test(text))).toHaveLength(1);
});
