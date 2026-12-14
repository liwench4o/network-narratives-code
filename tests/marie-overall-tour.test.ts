import { expect, it } from 'vitest';
import { tourCatalog } from '../src/tour-catalog';
import { getWalkthroughSlidePositions } from '../src/walkthrough-util';
import { marieApp } from './helpers/marie-app';

it('describes the actual highlighted share and discloses ties at the cutoff', async () => {
    const { show, state } = await overall();
    for (const side of ['top', 'bottom']) {
        const { caption } = show('node-degree-outlier-' + side);
        expect(state.tourEmphasis.nodes).toHaveLength(19);
        expect(caption).toContain('10.1%');
        expect(caption).toMatch(/tie/i);
    }
});

async function overall(name = 'network-overview') {
    const { app, load } = marieApp();
    const { state } = await load(tourCatalog.find((tour) => tour.name === name)!);
    app.state.selectedWalkthrough = name;
    const show = (id: string) => {
        app.handleSelectedSlideChange(id);
        const { slide } = getWalkthroughSlidePositions(app.getCurrentWalkthrough())[app.getCurrentPageIndex()];
        expect(slide.name).toBe(id);
        app.applyVisualizationIfNeeded();
        return { slide, caption: app.selectCurrentPage().caption as string };
    };
    return { app, show, state };
}

it.each(['network-overview', 'centrality-exploration'])(
    '%s distinguishes repeated events per 100 pairs from simple graph density',
    async (name) => {
        const { show, app } = await overall(name);
        const events = show('link-number');
        expect(events.caption).toMatch(/487 recorded events/);
        expect(events.slide.title).toMatch(/events/i);
        const rate = show('network-density');
        expect(rate.slide.title).toMatch(/events per 100 node pairs/i);
        expect(rate.caption).toContain('2.77 events per 100 node pairs');
        expect(rate.caption).not.toMatch(/density|%/i);
        app.handleVistorianLinkTypeFilterChange(['Commerce']);
        // 98 visible events, still using all 188 nodes for the whole-network rate.
        expect(show('network-density').caption).toMatch(/0\.56 events per 100 node pairs.*188 nodes/);
    },
);

it.each([
    ['incoming', 'Hubert Antheaume', 36, 13],
    ['outgoing', 'Marie Boucher', 81, 28],
] as const)(
    'ranks %s events by count in the outline, caption and highlight',
    async (direction, person, n, filtered) => {
        const { app, show, state } = await overall();
        const id = 'node-most-' + direction + '-link';
        const { slide, caption } = show(id);
        expect(slide.title.toLowerCase()).toContain(direction + ' events');
        expect(slide.topic).not.toContain('weight');
        expect(caption).toContain(person);
        expect(caption).toContain(`${n} ${direction} events`);
        expect(state.tourFocus.links).toHaveLength(n);
        app.handleWalkthroughTopicChange(['connectivity']);
        app.handleSlideExtensionButtonClick();
        const next = show(id + '-2');
        expect(next.slide.title).not.toMatch(/weight/i);
        expect(next.caption).not.toMatch(/weight/i);
        app.handleVistorianLinkTypeFilterChange(['Commerce']);
        expect(show(id).caption).toContain(`${filtered} ${direction} events`);
        expect(state.tourFocus.links).toHaveLength(filtered);
    },
);
