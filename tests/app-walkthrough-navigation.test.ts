import type React from 'react';
import { elements } from './helpers/elements';
import { renderToStaticMarkup } from 'react-dom/server';
import FileSaver from 'file-saver';
vi.mock('file-saver', () => ({ default: { saveAs: vi.fn() } }));
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notification, message, Modal, Popconfirm, Tabs, Tree } from 'antd';
vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));
vi.mock('../src/vistorian/direct-renderer', () => ({ DirectRenderer: class {} }));
import App from '../src/components/App';
import PanelConfiguration from '../src/components/PanelConfiguration';
import { locations as nodes, flows as links } from './helpers/commuters';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { getVisibleWalkthroughForDataset, getWalkthroughTopics } from '../src/walkthrough-util';
import type { Slide, TourSelection, Walkthrough } from '../src/interfaces';
import tourList from '../assets/walkthroughs/walkthrough-list.json';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const capabilities = analyzeDatasetCapabilities({ directed: true }, nodes, links);
const tour = (name: string): Walkthrough =>
    getVisibleWalkthroughForDataset(
        JSON.parse(read(`../assets/walkthroughs/${name}.json`)),
        false,
        capabilities,
        false,
    );
const supportedNames = tourList.filter((item) => item.name !== 'temporal-network-exploration').map((item) => item.name);
const selectionFor = (name: string): TourSelection => {
    const requirement = tourList.find((item) => item.name === name)?.selectionRequirement;
    if (requirement === 'one-node') return { kind: 'one-node', nodeIds: [nodes[0].id] };
    if (requirement === 'two-nodes') return { kind: 'two-nodes', nodeIds: [nodes[0].id, nodes[1].id] };
    if (requirement === 'graph') return { kind: 'subgraph', nodeIds: [nodes[0].id, nodes[1].id] };
    if (requirement === 'two-subgraphs')
        return { kind: 'two-subgraphs', groups: { a: [nodes[0].id], b: [nodes[1].id] } };
    if (requirement === 'path') {
        const link = links.find((item) => item.origin !== item.dest)!;
        return { kind: 'path', nodeIds: [link.origin, link.dest] };
    }
    return { kind: 'none', nodeIds: [] };
};
function makeApp(name = 'network-overview', data = tour(name)): any {
    const app: any = new App({});
    const selection = selectionFor(name);
    const selectedIds =
        selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
    app.state = {
        ...app.state,
        datasetStatus: 'ready',
        datasetCapabilities: capabilities,
        nodeData: nodes,
        linkData: links,
        isVistorian: false,
        withGeography: true,
        withTimeInfo: false,
        selectedWalkthrough: name,
        walkthroughData: data,
        walkthroughSourceData: data,
        selectedWalkthroughTopics: getWalkthroughTopics(data),
        tourSelection: selection,
        totalSlideNumber: data.children.reduce((sum, section) => sum + section.children.length, 0),
        flowmapHighlightNodeIds: selectedIds,
        selectionSnapshot: {
            latestNodeIds: selectedIds,
            latestSelectionSource: selection.kind === 'subgraph' ? 'lasso' : 'click',
            recentSubgraphs: selection.kind === 'two-subgraphs' ? [selection.groups.a, selection.groups.b] : [],
            pathDraftNodeIds: selection.kind === 'path' ? selection.nodeIds : [],
            recentSelections: [],
        },
    };
    app.setState = (update: any, callback?: () => void) => {
        app.state = { ...app.state, ...(typeof update === 'function' ? update(app.state) : update) };
        callback?.();
    };
    app.showWalkthroughEnd = vi.fn();
    app.componentDidUpdate();
    return app;
}
function slide(name: string, topics = ['statistics'], children?: Slide[]): Slide {
    return {
        name,
        title: name,
        walkthrough: 'slide',
        scope: 'overall',
        linkType: 'both',
        weightType: 'both',
        topic: topics,
        text: '',
        extensible: Boolean(children),
        extension: null,
        ...(children ? { children } : {}),
    };
}
function extendedTour(): Walkthrough {
    return {
        name: 'network-overview',
        title: 'Navigation fixture',
        walkthrough: '',
        walkthroughType: 'overall',
        abstract: '',
        children: [
            {
                name: 'first',
                title: 'First',
                walkthrough: '',
                sectionType: 'statistics',
                children: [
                    slide(
                        'base-a',
                        ['statistics'],
                        [slide('extension-a1', ['weight']), slide('extension-a2', ['connectivity'])],
                    ),
                    slide('base-b', ['connectivity']),
                ],
            },
            {
                name: 'second',
                title: 'Second',
                walkthrough: '',
                sectionType: 'statistics',
                children: [slide('base-c', ['weight'], [slide('extension-c1', ['weight'])])],
            },
        ],
    };
}
function panelFor(app: any): PanelConfiguration {
    const panel = new PanelConfiguration({
        walkthroughData: app.state.walkthroughData,
        selectedTopics: app.state.selectedWalkthroughTopics,
        selectedSlide: app.state.selectedSlideName,
        selectedWalkthrough: app.state.selectedWalkthrough,
        visitedSlides: app.state.visitedSlides,
        onSectionIndexChange: app.handleSectionIndexChange,
        onSlideIndexChange: app.handleSlideIndexChange,
        onExtensionIndexChange: app.handleExtensionIndexChange,
        onCurrentSlidePositionChange: app.handleCurrentSlidePositionChange,
        onSelectedSlideChange: app.handleSelectedSlideChange,
        onVisitedSlidesChange: app.handleVisitedSlidesChange,
        onTopicChange: app.handleWalkthroughTopicChange,
        bookmarkWalkthroughData: app.state.bookmarkWalkthroughData,
    } as any);
    panel.setState = (update, callback) => {
        const changes = typeof update === 'function' ? update(panel.state, panel.props) : update;
        panel.state = { ...panel.state, ...changes };
        callback?.();
    };
    return panel;
}
function panelTabs(panel: PanelConfiguration) {
    return elements(panel.render()).find((el) => el.type === Tabs)!;
}
function expectCurrent(app: any, name: string, position: number, total: number) {
    expect(app.getCurrentSlideName()).toBe(name);
    expect(app.state.selectedSlideName).toBe(name);
    expect(app.state.currentSlidePosition).toBe(position);
    expect(app.state.totalSlideNumber).toBe(total);
}
function expectMoreButton(app: any, kind: 'slide' | 'section', disabled: boolean) {
    const button = elements(app.render()).find((element) => element.props.id === `btn-${kind}-extension`);
    expect(button?.props.disabled).toBe(disabled);
}
const slideNames = (slides: Slide[]) => slides.map((item) => item.name);

describe('Stats preview and JSON export', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date', 'performance'] });
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        vi.setSystemTime(new Date('2026-12-12T21:00:00Z'));
        vi.spyOn(notification, 'close').mockImplementation(() => undefined);
        vi.spyOn(notification, 'open').mockImplementation(() => undefined);
        vi.spyOn(notification, 'success').mockImplementation(() => undefined);
        vi.mocked(FileSaver.saveAs).mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    function session(name = 'network-overview', data = tour(name)) {
        const app = makeApp(name, data);
        app.state.selectedExampleDataset = { value: 'commuters', label: 'Netherlands Commuters' };
        app.showWalkthroughEnd = App.prototype.showWalkthroughEnd.bind(app);
        return app;
    }

    function openPreview(app: App) {
        const before = vi.mocked(FileSaver.saveAs).mock.calls.length;
        const button = elements(app.render()).find((el) => el.props.children === 'Stats')!;
        button.props.onClick();
        app.componentDidUpdate();
        expect(FileSaver.saveAs).toHaveBeenCalledTimes(before);
        const modal = elements(app.render()).find((el) => el.type === Modal && el.props.open)!;
        expect(modal.props.okText).toBe('Download JSON');
        const preview = elements(modal).find((el) => el.type === 'pre')!;
        expect(preview.props.tabIndex).toBe(0);
        return { modal, json: preview.props.children };
    }

    async function download(app: App) {
        const { modal, json } = openPreview(app);
        const files = vi.mocked(FileSaver.saveAs).mock.calls;
        const before = files.length;
        vi.advanceTimersByTime(1000);
        modal.props.onOk();
        expect(files.length).toBe(before + 1);
        const [blob, filename] = files[before];
        const snapshot = JSON.parse(json);
        expect(filename).toBe(`network-narratives-stats-${snapshot.exportedAt.replace(/:/g, '-')}.json`);
        expect((blob as Blob).type).toMatch(/^application\/json/);
        expect(await (blob as Blob).text()).toBe(json);
        modal.props.onCancel();
        app.componentDidUpdate();
        return snapshot;
    }

    it('pauses during preview and resumes the same visit after closing without downloading', async () => {
        const app = session();
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(1500);
        const { modal, json } = openPreview(app);
        expect(JSON.parse(json).summary.durationMs).toBe(1500);
        vi.advanceTimersByTime(10000);
        app.componentDidUpdate();
        modal.props.onCancel();
        app.componentDidUpdate();
        expect(FileSaver.saveAs).not.toHaveBeenCalled();
        expect(elements(app.render()).some((el) => el.type === Modal && el.props.open)).toBe(false);
        vi.advanceTimersByTime(500);
        expect((await download(app)).summary).toMatchObject({ durationMs: 2000, visitCount: 1 });
    });

    it('exports an isolated empty session with no invented visit or average', async () => {
        session().handleWalkthroughStartButtonClick();
        const empty = await download(session());
        expect(empty).toMatchObject({
            schemaVersion: 1,
            summary: {
                toursStarted: 0,
                toursCompleted: 0,
                visitCount: 0,
                uniqueSlides: 0,
                revisitCount: 0,
                durationMs: 0,
                averageVisitMs: null,
                medianVisitMs: null,
            },
            tours: [],
        });
    });

    it('snapshots a live first slide and never double counts exports, same-page jumps or genuine revisits', async () => {
        const app = session();
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(5000);
        const first = await download(app);
        expect(first.tours[0]).toMatchObject({
            dataset: 'commuters',
            tour: 'network-overview',
            run: 1,
            status: 'in_progress',
            openVisitOrder: 1,
            slides: [{ section: 'general-info-overall', slide: 'geographic-position', kind: 'main', durationMs: 5000 }],
        });
        app.handleNextSlideButtonClick();
        vi.advanceTimersByTime(3000);
        expect((await download(app)).tours[0].slides[1].durationMs).toBe(3000);
        app.handleSelectedSlideChange('node-number');
        vi.advanceTimersByTime(2000);
        expect((await download(app)).tours[0].slides[1].durationMs).toBe(5000);
        vi.advanceTimersByTime(2000);
        app.handlePreviousSlideButtonClick();
        vi.advanceTimersByTime(1000);
        const stats = await download(app);
        expect(stats.summary).toMatchObject({
            toursStarted: 1,
            toursCompleted: 0,
            visitCount: 3,
            uniqueSlides: 2,
            revisitCount: 1,
            durationMs: 13000,
            averageVisitMs: 4333.33,
            medianVisitMs: 5000,
        });
        expect(stats.tours[0].openVisitOrder).toBe(3);
        expect(stats.tours[0].slides[0]).toMatchObject({
            visitCount: 2,
            durationMs: 6000,
            averageVisitMs: 3000,
            visits: [
                { order: 1, durationMs: 5000 },
                { order: 3, durationMs: 1000 },
            ],
        });
        expect(stats.tours[0].slides[1].visits).toEqual([{ order: 2, durationMs: 7000 }]);
    });

    it('freezes the last page once and distinguishes finishing from viewing every page', async () => {
        const app = session('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(2000);
        app.handleSelectedSlideChange('extension-c1');
        vi.advanceTimersByTime(4000);
        expect((await download(app)).summary.toursCompleted).toBe(0);
        app.handleNextSlideButtonClick();
        vi.advanceTimersByTime(10000);
        app.handleNextSlideButtonClick();
        app.componentDidUpdate();
        vi.advanceTimersByTime(5000);
        const finished = await download(app);
        expect(finished.summary).toMatchObject({ toursCompleted: 1, medianVisitMs: 3000 });
        expect(finished.tours[0]).toMatchObject({
            status: 'completed',
            availableSlides: 6,
            uniqueSlides: 2,
            coveragePercent: 33.33,
            durationMs: 6000,
            visitCount: 2,
            openVisitOrder: null,
        });
        app.handlePreviousSlideButtonClick();
        vi.advanceTimersByTime(500);
        expect((await download(app)).summary).toMatchObject({ toursStarted: 1, toursCompleted: 1, durationMs: 6500 });
    });

    it('counts a new run on re-entry and pauses while selection requirements hide the slide', async () => {
        const app = session('ego-network-analysis');
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(1000);
        app.handleResetButtonClick();
        app.componentDidUpdate();
        vi.advanceTimersByTime(10000);
        app.handleNodeSelectionChange([nodes[0].id], 'click');
        app.componentDidUpdate();
        vi.advanceTimersByTime(500);
        app.handleSelectedWalkthroughChange('none');
        vi.stubGlobal('fetch', async () => ({ json: async () => tour('ego-network-analysis') }));
        app.handleSelectedWalkthroughChange('ego-network-analysis');
        await new Promise((resolve) => setTimeout(resolve, 0));
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(400);
        expect((await download(app)).tours).toMatchObject([
            { run: 1, tour: 'ego-network-analysis', visitCount: 1, durationMs: 1500, openVisitOrder: null },
            { run: 2, tour: 'ego-network-analysis', visitCount: 1, durationMs: 400, openVisitOrder: 1 },
        ]);
    });

    it('separates same-name pages across tours, waits for Start and stops at None', async () => {
        const app = session();
        app.handleSelectedSlideChange('node-number');
        vi.advanceTimersByTime(4000);
        vi.stubGlobal('fetch', async () => ({ json: async () => tour('centrality-exploration') }));
        app.handleSelectedWalkthroughChange('centrality-exploration');
        await new Promise((resolve) => setTimeout(resolve, 0));
        vi.advanceTimersByTime(10000);
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(3000);
        app.handleSelectedWalkthroughChange('none');
        vi.advanceTimersByTime(10000);
        const stats = await download(app);
        expect(stats.summary).toMatchObject({ uniqueSlides: 2, revisitCount: 0, durationMs: 7000 });
        expect(stats.tours).toMatchObject([
            {
                run: 1,
                tour: 'network-overview',
                status: 'interrupted',
                slides: [{ slide: 'node-number', durationMs: 4000 }],
            },
            {
                run: 2,
                tour: 'centrality-exploration',
                status: 'interrupted',
                slides: [{ slide: 'node-number', durationMs: 3000 }],
            },
        ]);
    });

    it('clears the active tour on a dataset switch and waits for a fresh choice before timing it again', async () => {
        const app = session();
        app.handleWalkthroughStartButtonClick();
        app.handleStarButtonClick();
        const saved = app.state.bookmarkWalkthroughData;
        expect(saved.children[0].children).toHaveLength(1);
        vi.advanceTimersByTime(5000);
        vi.stubGlobal('fetch', async (url: string) => new Response(read('../' + url.slice(url.indexOf('assets/')))));
        const loading = app.loadExampleDataset({ value: 'relocation', label: 'Swiss Relocations' });
        expect(app.state).toMatchObject({ datasetStatus: 'loading', selectedWalkthrough: 'none' });
        vi.advanceTimersByTime(7000);
        await loading;
        expect(app.state).toMatchObject({ datasetStatus: 'ready', selectedWalkthrough: 'none', visitedSlides: [] });
        expect(app.state.bookmarkWalkthroughData).toBe(saved);
        expect(app.handleSelectedWalkthroughChange('network-overview')).toBe(true);
        await vi.waitFor(() => expect(app.state.selectedWalkthrough).toBe('network-overview'));
        vi.advanceTimersByTime(3000);
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(800);
        expect((await download(app)).tours).toMatchObject([
            { dataset: 'commuters', durationMs: 5000 },
            { dataset: 'relocation', durationMs: 800 },
        ]);
    });

    it('ignores stale outline clicks while the replacement tour is loading', async () => {
        const app = session();
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(1500);
        const pending = Promise.withResolvers<Walkthrough>();
        vi.stubGlobal('fetch', async () => ({ json: () => pending.promise }));
        app.handleSelectedWalkthroughChange('centrality-exploration');
        app.handleSelectedSlideChange('node-number');
        vi.advanceTimersByTime(3000);
        pending.resolve(tour('centrality-exploration'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        vi.advanceTimersByTime(4000);
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(800);
        expect((await download(app)).tours).toMatchObject([
            { tour: 'network-overview', durationMs: 1500 },
            { tour: 'centrality-exploration', durationMs: 800 },
        ]);
    });

    it('only counts pages that became visible, even when a hidden tab changes slides', async () => {
        const app = session();
        const doc = Object.assign(new EventTarget(), { hidden: true });
        vi.stubGlobal('document', doc);
        vi.stubGlobal('window', { localStorage: { setItem() {} } });
        app.componentDidMount();
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(2000);
        app.handleNextSlideButtonClick();
        expect((await download(app)).tours).toEqual([]);
        doc.hidden = false;
        doc.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(4000);
        expect((await download(app)).tours[0]).toMatchObject({
            visitCount: 1,
            durationMs: 4000,
            slides: [{ slide: 'node-number' }],
        });
        app.componentWillUnmount();
    });

    it('excludes hidden time and blocking dataset dialogs without splitting a visit', async () => {
        const app = session();
        const doc = Object.assign(new EventTarget(), { hidden: false });
        vi.stubGlobal('document', doc);
        vi.stubGlobal('window', { localStorage: { setItem() {} } });
        app.componentDidMount();
        app.handleWalkthroughStartButtonClick();
        vi.advanceTimersByTime(2000);
        doc.hidden = true;
        doc.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(30000);
        expect((await download(app)).summary.durationMs).toBe(2000);
        app.setDatasetModalVisible(true);
        app.componentDidUpdate();
        doc.hidden = false;
        doc.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(10000);
        app.setDatasetModalVisible(false);
        app.componentDidUpdate();
        vi.advanceTimersByTime(500);
        app.componentWillUnmount();
        vi.advanceTimersByTime(5000);
        expect((await download(app)).summary).toMatchObject({ durationMs: 2500, visitCount: 1 });
    });

    it('tracks both kinds of additional pages and keeps coverage bounded after filtering', async () => {
        const app = session('possible-paths-between-two-nodes');
        app.handleNodeSelectionChange(['0363', '0014'], 'click');
        app.componentDidUpdate();
        app.handleWalkthroughStartButtonClick();
        app.handleSectionExtensionButtonClick();
        app.handleSelectedSlideChange('common-neighbors');
        app.handleSelectedSlideChange('alternative-path-1');
        app.handleSlideExtensionButtonClick();
        app.handleSelectedSlideChange('alternative-path-2');
        vi.advanceTimersByTime(1000);
        app.handleWalkthroughTopicChange([]);
        vi.advanceTimersByTime(5000);
        const run = (await download(app)).tours[0];
        expect(run).toMatchObject({ availableSlides: 9, uniqueSlides: 4, coveragePercent: 44.44, durationMs: 1000 });
        expect(run.slides).toMatchObject([
            { kind: 'main' },
            { slide: 'common-neighbors', kind: 'section-extension' },
            { kind: 'main' },
            { slide: 'alternative-path-2', kind: 'slide-extension' },
        ]);
    });
});

describe('Netherlands tour navigation', () => {
    beforeEach(() => {
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        vi.spyOn(notification, 'close').mockImplementation(() => undefined);
        vi.spyOn(message, 'info').mockImplementation(() => undefined as any);
    });
    afterEach(() => vi.restoreAllMocks());

    it.each(supportedNames)('traverses every page of %s forward and backward', (name) => {
        const data = tour(name);
        const app = makeApp(name, data);
        const pages: Walkthrough = app.state.walkthroughData;
        const expected = pages.children.flatMap((section) => section.children.map((item) => item.name));
        expect(expected.length).toBeGreaterThan(0);
        app.handleWalkthroughStartButtonClick();
        expected.forEach((slideName, index) => {
            expectCurrent(app, slideName, index + 1, expected.length);
            if (index < expected.length - 1) app.handleNextSlideButtonClick();
        });
        for (let index = expected.length - 2; index >= 0; index -= 1) {
            app.handlePreviousSlideButtonClick();
            expectCurrent(app, expected[index], index + 1, expected.length);
        }
    });

    it.each(supportedNames)('keeps %s progress within the first and final page', (name) => {
        const app = makeApp(name);
        app.handleWalkthroughStartButtonClick();
        app.handlePreviousSlideButtonClick();
        expect(app.state.currentSlidePosition).toBe(1);
        const total = app.state.totalSlideNumber;
        for (let index = 1; index < total; index += 1) app.handleNextSlideButtonClick();
        app.handleNextSlideButtonClick();
        app.handleNextSlideButtonClick();
        expect(app.state.currentSlidePosition).toBe(total);
    });

    it.each(supportedNames)('keeps section navigation aligned with the page order in %s', (name) => {
        const app = makeApp(name);
        const data: Walkthrough = app.state.walkthroughData;
        const starts: number[] = [];
        let count = 0;
        data.children.forEach((section) => {
            starts.push(count + 1);
            count += section.children.length;
        });
        app.handleWalkthroughStartButtonClick();
        data.children.forEach((section, index) => {
            expectCurrent(app, section.children[0].name, starts[index], count);
            if (index < data.children.length - 1) app.handleNextSectionButtonClick();
        });
        app.handleNextSectionButtonClick();
        expectCurrent(app, data.children[data.children.length - 1].children[0].name, starts[starts.length - 1], count);
        for (let index = data.children.length - 2; index >= 0; index -= 1) {
            app.handlePreviousSectionButtonClick();
            expectCurrent(app, data.children[index].children[0].name, starts[index], count);
        }
        app.handlePreviousSectionButtonClick();
        expectCurrent(app, data.children[0].children[0].name, 1, count);
    });

    it('updates section jumps and resets extension indices', () => {
        const app = makeApp('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        app.handleNextSlideButtonClick();
        app.handleNextSectionButtonClick();
        expectCurrent(app, 'base-c', 5, 6);
        expect(app.state.currentExtensionIndex).toBe(-1);
        app.handleNextSlideButtonClick();
        app.handlePreviousSectionButtonClick();
        expectCurrent(app, 'base-a', 1, 6);
        expect(app.state.currentExtensionIndex).toBe(-1);
    });

    it('visits every extension in both directions and enables returning from the first extension', () => {
        const app = makeApp('network-overview', extendedTour());
        const expected = ['base-a', 'extension-a1', 'extension-a2', 'base-b', 'base-c', 'extension-c1'];
        app.handleWalkthroughStartButtonClick();
        expected.forEach((name, index) => {
            expectCurrent(app, name, index + 1, 6);
            if (index < expected.length - 1) app.handleNextSlideButtonClick();
        });
        for (let index = 4; index >= 0; index -= 1) {
            app.handlePreviousSlideButtonClick();
            expectCurrent(app, expected[index], index + 1, 6);
        }
    });

    it('keeps Previous bounded and leaves the final Next action available for the completion notification', () => {
        const app = makeApp('network-overview', extendedTour());
        const isDisabled = (handler: () => void) =>
            elements(app.render())
                .filter((element) => element.props.onClick === handler)
                .every((element) => element.props.disabled);
        app.handleWalkthroughStartButtonClick();
        expect(isDisabled(app.handlePreviousSlideButtonClick)).toBe(true);
        expect(isDisabled(app.handlePreviousSectionButtonClick)).toBe(true);
        expect(isDisabled(app.handleNextSlideButtonClick)).toBe(false);
        app.handleNextSlideButtonClick();
        expect(isDisabled(app.handlePreviousSlideButtonClick)).toBe(false);
        app.handleSelectedSlideChange('extension-c1');
        expect(isDisabled(app.handleNextSlideButtonClick)).toBe(false);
        expect(isDisabled(app.handleNextSectionButtonClick)).toBe(true);
        expect(isDisabled(app.handlePreviousSectionButtonClick)).toBe(false);
        app.showWalkthroughEnd = App.prototype.showWalkthroughEnd.bind(app);
        const completion = vi.spyOn(notification, 'success').mockImplementation(() => undefined);
        app.handleNextSlideButtonClick();
        expect(completion).toHaveBeenCalledWith(expect.objectContaining({ key: 'walkthrough-end' }));
        expectCurrent(app, 'extension-c1', 6, 6);
        app.handlePreviousSlideButtonClick();
        expectCurrent(app, 'base-c', 5, 6);
    });

    it('jumps from the outline by slide identity and ignores empty outline selection', () => {
        const app = makeApp('network-overview', extendedTour());
        const panel = panelFor(app);
        panel.handleTreeSlideSelect(['extension-c1'], { node: { pos: '0-1-0-0' } });
        expectCurrent(app, 'extension-c1', 6, 6);
        panel.handleTreeSlideSelect([], { node: { pos: '0-1-0-0' } });
        expectCurrent(app, 'extension-c1', 6, 6);
    });

    it('blocks outline navigation while comparison scope is invalid', () => {
        const app = makeApp('two-subgraphs-comparison');
        const total = app.state.totalSlideNumber;
        app.handleWalkthroughStartButtonClick();
        app.handleNodeSelectionChange([], 'lasso');
        panelFor(app).handleTreeSlideSelect(['number-of-nodes-b'], { node: { pos: '0-1-0' } });
        expectCurrent(app, 'number-of-nodes-a', 1, total);
        expect(app.state.captionNotice).toContain('requires two non-overlapping');
    });

    it('recomputes filtered progress while keeping the current visible slide', () => {
        const app = makeApp('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('base-c');
        app.handleWalkthroughTopicChange(['weight']);
        expectCurrent(app, 'base-c', 3, 4);
        app.handlePreviousSlideButtonClick();
        expectCurrent(app, 'extension-a1', 2, 4);
    });

    it('moves to the first remaining slide when a topic filter removes the current one', () => {
        const app = makeApp('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('base-b');
        app.handleWalkthroughTopicChange(['weight']);
        expectCurrent(app, 'base-a', 1, 4);
    });

    it('clears progress for an empty topic filter and does not start a nonexistent slide', () => {
        const app = makeApp('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        app.handleWalkthroughTopicChange([]);
        app.handleWalkthroughStartButtonClick();
        app.handleNextSlideButtonClick();
        expect(app.state.currentSlidePosition).toBe(0);
        expect(app.state.totalSlideNumber).toBe(0);
        expect(app.state.currentSectionIndex).toBe(-1);
        expect(app.state.currentSlideIndex).toBe(-1);
        expect(app.state.selectedSlideName).toBe('none');
    });

    it('does not reset a running tour when the outline receives newly expanded content', () => {
        const app = makeApp('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        app.handleNextSectionButtonClick();
        const panel = panelFor(app);
        panel.componentDidUpdate({ ...panel.props, walkthroughData: { ...panel.props.walkthroughData } });
        expectCurrent(app, 'base-c', 5, 6);
    });

    it('expands the displayed slide after topic filtering without moving to another page', () => {
        const app = makeApp();
        app.handleWalkthroughTopicChange(['weight']);
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('average-link-weight');
        app.handleSlideExtensionButtonClick();
        expect(app.getCurrentSlideName()).toBe('average-link-weight');
        const sourceSlide = app.state.walkthroughData.children
            .flatMap((section: any) => section.children)
            .find((item: any) => item.name === 'average-link-weight');
        expect(sourceSlide.children.map((item: any) => item.name)).toContain('median-link-weight');
        app.handleNextSlideButtonClick();
        expect(app.getCurrentSlideName()).toBe('median-link-weight');
        expect(app.state.currentSlidePosition).toBeLessThanOrEqual(app.state.totalSlideNumber);
        app.handlePreviousSlideButtonClick();
        expect(app.getCurrentSlideName()).toBe('average-link-weight');
    });

    it('opens All bookmarked slides on each visit and allows collapsing it while browsing', () => {
        const app = makeApp('network-overview', extendedTour());
        app.handleWalkthroughStartButtonClick();
        app.handleStarButtonClick();
        const panel = panelFor(app);
        const bookmarkTree = () => {
            const content = elements(panelTabs(panel)).find((el) => el.props.id === 'bookmark-svg')!;
            return elements(content).find((el) => el.type === Tree)!;
        };
        panelTabs(panel).props.onChange('bookmark');
        expect(renderToStaticMarkup(bookmarkTree())).toContain('base-a');
        bookmarkTree().props.onExpand([]);
        expect(renderToStaticMarkup(bookmarkTree())).not.toContain('base-a');
        panelTabs(panel).props.onChange('default');
        panelTabs(panel).props.onChange('bookmark');
        expect(renderToStaticMarkup(bookmarkTree())).toContain('base-a');

        bookmarkTree().props.onExpand([]);
        const previousProps = panel.props;
        app.handleNextSlideButtonClick();
        app.handleStarButtonClick();
        Object.assign(panel, { props: panelFor(app).props });
        panel.componentDidUpdate(previousProps);
        expect(renderToStaticMarkup(bookmarkTree())).toContain(app.getCurrentSlideName());
    });

    it('bookmarks the visible More about child after filtering out an earlier section', () => {
        const app = makeApp();
        app.handleWalkthroughTopicChange(['weight']);
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('average-link-weight');
        app.handleSlideExtensionButtonClick();
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'median-link-weight', 3, 7);
        app.handleStarButtonClick();
        expect(slideNames(app.state.bookmarkWalkthroughData.children[0].children)).toEqual(['median-link-weight']);
        app.handleStarButtonClick();
        expect(app.state.bookmarkWalkthroughData.children[0].children).toEqual([]);
    });

    it('honors explicit More about order even when legacy expansion is off and stops after one insertion', () => {
        const data = tour('network-overview');
        const parent = data.children
            .flatMap((section) => section.children)
            .find((item) => item.name === 'strongest-link')!;
        parent.extensible = false;
        parent.moreAbout = ['strongest-link-3', 'strongest-link-2'];
        const app = makeApp(data.name, data);
        app.handleWalkthroughTopicChange(['weight']);
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange(parent.name);
        expectMoreButton(app, 'slide', false);
        expect(slideNames(app.getMoreAboutCandidates().slide)).toEqual(['strongest-link-3', 'strongest-link-2']);
        app.handleSlideExtensionButtonClick();
        expectCurrent(app, parent.name, 3, 8);
        expect(app.getMoreAboutCandidates().slide).toEqual([]);
        expectMoreButton(app, 'slide', true);
        app.handleSlideExtensionButtonClick();
        expectCurrent(app, parent.name, 3, 8);
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'strongest-link-3', 4, 8);
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'strongest-link-2', 5, 8);
        expect(parent.children).toBeUndefined();
    });

    it('disables both More about actions for explicit empty lists without falling back to legacy extensions', () => {
        const data = tour('network-overview');
        const section = data.children.find((item) => item.name === 'link-weight-info-overall')!;
        const parent = section.children.find((item) => item.name === 'average-link-weight')!;
        parent.moreAbout = [];
        section.moreAbout = { sources: [] };
        const app = makeApp(data.name, data);
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange(parent.name);
        expectMoreButton(app, 'slide', true);
        expectMoreButton(app, 'section', true);
        expect(app.getMoreAboutCandidates()).toEqual({ slide: [], section: [] });
        app.handleSlideExtensionButtonClick();
        app.handleSectionExtensionButtonClick();
        expectCurrent(app, parent.name, 6, 14);
    });

    it('keeps the weight filter and visible progress when expanding a second slide from the outline', () => {
        const app = makeApp();
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('average-link-weight');
        app.handleSlideExtensionButtonClick();
        expect(app.state.totalSlideNumber).toBe(15);
        app.handleWalkthroughTopicChange(['weight']);
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'median-link-weight', 3, 7);
        panelFor(app).handleTreeSlideSelect(['strongest-link'], { node: { pos: '0-0-2' } });
        app.handleSlideExtensionButtonClick();
        const panel = panelFor(app);
        panel.componentDidUpdate({ ...panel.props, walkthroughData: { ...panel.props.walkthroughData } });
        expect(app.state.selectedWalkthroughTopics).toEqual(['weight']);
        expectCurrent(app, 'strongest-link', 4, 9);
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'strongest-link-2', 5, 9);
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'strongest-link-3', 6, 9);
        app.handlePreviousSlideButtonClick();
        expectCurrent(app, 'strongest-link-2', 5, 9);
    });

    it('expands the displayed section after topic filtering and keeps its current page', () => {
        const app = makeApp();
        app.handleWalkthroughTopicChange(['overview']);
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('node-cluster');
        const targetName = app.state.walkthroughData.children.find((section: any) =>
            section.children.some((item: any) => item.name === 'node-cluster'),
        ).name;
        const before = app.state.walkthroughData.children.map((section: any) => ({
            name: section.name,
            count: section.children.length,
        }));
        const clusters = ['largest-cluster', 'smallest-cluster'];
        expect(slideNames(app.getMoreAboutCandidates().section).sort()).toEqual(clusters);
        app.handleSectionExtensionButtonClick();
        expectCurrent(app, 'node-cluster', 1, 3);
        expect(app.state.selectedWalkthroughTopics).toEqual(['overview']);
        const after = app.state.walkthroughData.children;
        const inserted = after.find((section: any) => section.name === targetName).children.slice(1);
        expect(slideNames(inserted).sort()).toEqual(clusters);
        before
            .filter((section: any) => section.name !== targetName)
            .forEach((section: any) => {
                expect(after.find((item: any) => item.name === section.name).children).toHaveLength(section.count);
            });
        expect(app.getMoreAboutCandidates().section).toEqual([]);
        app.handleSectionExtensionButtonClick();
        expectCurrent(app, 'node-cluster', 1, 3);
    });

    it('excludes a child in another section from both More about candidate lists', () => {
        const data = tour('network-overview');
        const largest = tour('community-exploration').children[0].children.find(
            (item) => item.name === 'largest-cluster',
        )!;
        const roots = data.children.flatMap((section) => section.children);
        roots.find((item) => item.name === 'most-connected-node')!.children = [largest];
        roots.find((item) => item.name === 'node-cluster')!.moreAbout = [largest.name];
        const app = makeApp(data.name, data);
        app.handleWalkthroughTopicChange(['overview']);
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('node-cluster');
        const candidates = app.getMoreAboutCandidates();
        expect(candidates.slide).toEqual([]);
        expect(slideNames(candidates.section)).toEqual(['smallest-cluster']);
        app.handleSlideExtensionButtonClick();
        app.handleSectionExtensionButtonClick();
        expectCurrent(app, 'node-cluster', 3, 4);
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'smallest-cluster', 4, 4);
    });

    it('limits Temporal Overview to the supported full-history average degree and respects topic changes', () => {
        const name = 'temporal-network-exploration';
        const events = links
            .slice(0, 6)
            .map((link, index) => ({ ...link, time: new Date(Date.UTC(2025, 0, index + 1)) }));
        const timed = analyzeDatasetCapabilities({ directed: true }, nodes, events);
        const data = getVisibleWalkthroughForDataset(
            JSON.parse(read(`../assets/walkthroughs/${name}.json`)),
            true,
            timed,
        );
        data.children[0].moreAbout = {
            sources: ['centrality-exploration/degree-centrality'],
            allow: ['average-degree-centrality'],
        };
        const app = makeApp(name, data);
        Object.assign(app.state, {
            datasetCapabilities: timed,
            isVistorian: true,
            withTimeInfo: true,
            linkData: events,
        });
        app.vistorianGraph = {
            timeArrays: { unixTime: events.map((link) => +link.time), links: events.map((_, index) => [index]) },
            nodeArrays: { id: nodes.map((node) => node.id) },
            linkArrays: { source: events.map((link) => link.origin), target: events.map((link) => link.dest) },
        };
        app.handleWalkthroughStartButtonClick();
        const candidates = () => slideNames(app.getMoreAboutCandidates().section);
        expect(candidates()).toEqual(['average-degree-centrality']);
        app.handleWalkthroughTopicChange(['temporal']);
        expect(candidates()).toEqual([]);
        app.handleWalkthroughTopicChange(['connectivity']);
        app.setState({ datasetCapabilities: { ...timed, canComputeDegree: false } });
        expect(candidates()).toEqual([]);
        app.setState({ datasetCapabilities: timed });
        expect(candidates()).toEqual(['average-degree-centrality']);
        app.handleSectionExtensionButtonClick();
        expect(candidates()).toEqual([]);
        app.handleNextSlideButtonClick();
        expect(app.getCurrentSlideName()).toBe('average-degree-centrality');
    });

    it('drops stale shortest-path counts after changing endpoints, including a conditional main page', () => {
        const app = makeApp('two-nodes-comparison');
        app.handleNodeSelectionChange(['0005', '0363'], 'click');
        app.componentDidUpdate();
        app.handleWalkthroughStartButtonClick();
        app.handleSectionExtensionButtonClick();
        app.handleSelectedSlideChange('shortest-path-count');
        expectCurrent(app, 'shortest-path-count', 3, 8);
        app.handleNodeSelectionChange(['0363', '0014'], 'click');
        app.componentDidUpdate();
        expectCurrent(app, 'direct-connection', 1, 6);
        expect(app.getMoreAboutCandidates().section).toEqual([]);
        const routes = makeApp('possible-paths-between-two-nodes');
        routes.handleNodeSelectionChange(['0005', '0363'], 'click');
        routes.componentDidUpdate();
        routes.handleWalkthroughStartButtonClick();
        routes.handleSelectedSlideChange('shortest-path-count');
        expectCurrent(routes, 'shortest-path-count', 4, 6);
        routes.handleNodeSelectionChange(['0363', '0014'], 'click');
        routes.componentDidUpdate();
        expectCurrent(routes, 'direct-connection', 3, 4);
    });

    it('keeps route expansions and topic filters when the new pair still has alternatives', () => {
        const app = makeApp('possible-paths-between-two-nodes');
        app.handleNodeSelectionChange(['0363', '0014'], 'click');
        app.componentDidUpdate();
        app.handleWalkthroughStartButtonClick();
        app.handleSectionExtensionButtonClick();
        app.handleSelectedSlideChange('alternative-path-1');
        expectCurrent(app, 'alternative-path-1', 7, 7);
        const caption = () =>
            JSON.stringify(
                elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption')?.props.children,
            );
        expect(caption()).toContain('Select More about to see two other paths.');
        app.handleSlideExtensionButtonClick();
        expect(caption()).not.toContain('More about');
        app.handleSelectedSlideChange('alternative-path-3');
        expectCurrent(app, 'alternative-path-3', 9, 9);
        app.handleWalkthroughTopicChange(['connectivity']);
        app.handleNodeSelectionChange(['0005', '0363'], 'click');
        app.componentDidUpdate();
        expect(app.state.selectedWalkthroughTopics).toEqual(['connectivity']);
        expect(app.getCurrentSlideName()).toBe('alternative-path-3');
        expect(app.getMoreAboutCandidates().slide).toEqual([]);
        app.handleWalkthroughTopicChange([]);
        app.handleNodeSelectionChange(['0363', '0014'], 'click');
        app.componentDidUpdate();
        expect(app.state.totalSlideNumber).toBe(0);
    });

    it('exports the expanded route in order and bookmarks only the selected alternative', async () => {
        const app = makeApp('possible-paths-between-two-nodes');
        app.handleNodeSelectionChange(['0363', '0014'], 'click');
        app.componentDidUpdate();
        app.handleWalkthroughStartButtonClick();
        app.handleSectionExtensionButtonClick();
        app.handleSelectedSlideChange('alternative-path-1');
        app.handleSlideExtensionButtonClick();
        app.handleSelectedSlideChange('alternative-path-2');
        app.handleStarButtonClick();
        const panel = panelFor(app);
        const readExport = async (container: React.ReactNode) => {
            const confirmation = elements(container).find((el) => el.type === Popconfirm)!;
            expect(confirmation.props.children.props.id).toBe('btn-export');
            confirmation.props.onConfirm();
            const file = vi.mocked(FileSaver.saveAs).mock.calls.at(-1)![0] as Blob;
            return JSON.parse(await file.text()) as Walkthrough;
        };
        const full = await readExport(panelTabs(panel).props.tabBarExtraContent);
        expect(full.name).toBe('custom');
        expect(slideNames(full.children[0].children)).toEqual([
            'node-a-summary',
            'node-b-summary',
            'node-a-in-out-balance',
            'node-b-in-out-balance',
            'common-neighbors',
        ]);
        expect(slideNames(full.children[2].children[0].children!)).toEqual([
            'alternative-path-2',
            'alternative-path-3',
        ]);
        panelTabs(panel).props.onChange('bookmark');
        const bookmarks = panelTabs(panel);
        expect(bookmarks.props.tabBarExtraContent).toBeFalsy();
        const saved = await readExport(elements(bookmarks).find((el) => el.props.id === 'bookmark-svg'));
        expect(vi.mocked(FileSaver.saveAs).mock.calls.at(-1)![1]).toBe('bookmarked.json');
        expect(slideNames(saved.children[0].children)).toEqual(['alternative-path-2']);
        panelTabs(panel).props.onChange('default');
        expect(elements(panelTabs(panel)).some((el) => el.props.id === 'btn-export')).toBe(false);
        expect(await readExport(panelTabs(panel).props.tabBarExtraContent)).toEqual(full);
        expect(app.state.walkthroughSourceData).toEqual(tour('possible-paths-between-two-nodes'));
    });

    it('revalidates route details when a Vistorian time window or link type removes the direct hop', () => {
        const app = makeApp('two-nodes-comparison');
        const endpoints = ['0363', '0014'];
        const edge = (origin: string, dest: string, type: string, weight: number) => ({
            origin,
            dest,
            type,
            weight,
            time: new Date(type === 'a' ? 1000 : 2000),
        });
        const events = [edge('0363', '0014', 'a', 1), edge('0363', '0005', 'b', 2), edge('0005', '0014', 'b', 3)];
        app.setState({ linkData: events, isVistorian: true });
        app.applyVisualizationIfNeeded = vi.fn();
        app.handleNodeSelectionChange(endpoints, 'click');
        app.componentDidUpdate();
        app.handleWalkthroughStartButtonClick();
        expectCurrent(app, 'direct-connection', 1, 6);
        app.vistorianTimeRange = [2000, 2000];
        app.componentDidUpdate();
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'shortest-path-summary', 2, 7);
        app.handleSlideExtensionButtonClick();
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'shortest-path-minimum-weight', 3, 8);
        app.vistorianTimeRange = undefined;
        app.handleVistorianLinkTypeFilterChange(['b']);
        app.componentDidUpdate();
        expectCurrent(app, 'shortest-path-minimum-weight', 3, 8);
        app.handleVistorianLinkTypeFilterChange(['a']);
        app.componentDidUpdate();
        expectCurrent(app, 'direct-connection', 1, 6);
    });

    it('never sends a stale third-ranked neighbor to the map after switching to a one-link ego', () => {
        const app = makeApp('ego-network-analysis');
        app.handleNodeSelectionChange(['0363'], 'click');
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('smallest-link-neighbor');
        const outline = () => elements(app.render()).find((el) => el.props.onTopicChange)?.props.expandableSlides;
        expect(outline()?.has('smallest-link-neighbor')).toBe(true);
        app.handleSlideExtensionButtonClick();
        expect(outline()?.has('smallest-link-neighbor')).toBe(false);
        app.handleSelectedSlideChange('smallest-link-neighbor-3');
        expect(app.getCurrentSlideName()).toBe('smallest-link-neighbor-3');
        app.handleNodeSelectionChange(['0088'], 'click');
        const map = elements(app.render()).find((el) => el.props.onPathModeChange);
        expect(map).toBeDefined();
        expect(map?.props.slideName).not.toBe('smallest-link-neighbor-3');
        app.componentDidUpdate();
        expect(app.getCurrentSlideName()).toBe('smallest-link-neighbor');
        expect(outline()?.has('smallest-link-neighbor')).toBe(false);
    });

    it('adds topics introduced only by an expansion on an unfiltered tour', () => {
        const data = tour('network-overview');
        data.children = [data.children[0]];
        data.children[0].children[0].moreAbout = ['median-link-weight'];
        const app = makeApp('network-overview', data);
        app.handleWalkthroughStartButtonClick();
        expect(app.state.selectedWalkthroughTopics).not.toContain('weight');
        app.handleSlideExtensionButtonClick();
        expect(app.state.selectedWalkthroughTopics).toContain('weight');
        app.handleNextSlideButtonClick();
        expectCurrent(app, 'median-link-weight', 2, 5);
    });

    it('expands an extension after that page without replacing its parent or existing extensions', () => {
        const app = makeApp();
        app.handleWalkthroughStartButtonClick();
        app.handleSelectedSlideChange('node-most-incoming-link');
        app.handleSlideExtensionButtonClick();
        app.handleSelectedSlideChange('node-least-incoming-link');
        const previousTotal = app.state.totalSlideNumber;
        app.handleSlideExtensionButtonClick();
        expect(app.getCurrentSlideName()).toBe('node-least-incoming-link');
        expect(app.state.totalSlideNumber).toBe(previousTotal + 2);
        app.handleNextSlideButtonClick();
        expect(app.getCurrentSlideName()).toBe('node-least-incoming-link-2');
        app.handleNextSlideButtonClick();
        expect(app.getCurrentSlideName()).toBe('node-least-incoming-link-3');
        app.handlePreviousSlideButtonClick();
        app.handlePreviousSlideButtonClick();
        expect(app.getCurrentSlideName()).toBe('node-least-incoming-link');
        app.handleSelectedSlideChange('node-most-incoming-link');
        app.handleSlideExtensionButtonClick();
        expect(app.state.totalSlideNumber).toBe(previousTotal + 2);
        const base = app.state.walkthroughData.children
            .flatMap((section: any) => section.children)
            .find((item: any) => item.name === 'node-most-incoming-link');
        expect(base.children.map((item: any) => item.name)).toEqual([
            'node-most-incoming-link-2',
            'node-most-incoming-link-3',
            'node-least-incoming-link',
            'node-least-incoming-link-2',
            'node-least-incoming-link-3',
        ]);
    });

    it.each(['network-overview', 'temporal-network-exploration'])(
        'explains the missing time field before and after selecting Temporal from %s',
        (currentTour) => {
            const app = makeApp(currentTour);
            const availability = app.getTourAvailability('temporal-network-exploration');
            expect(availability.enabled).toBe(false);
            expect(availability.message).toContain('time');
            expect(app.handleSelectedWalkthroughChange('temporal-network-exploration')).toBe(false);
            expect(app.state.captionNotice).toContain('time');
        },
    );

    it('keeps the unsupported temporal tour at zero pages on Netherlands data', () => {
        const app = makeApp('temporal-network-exploration');
        app.handleWalkthroughStartButtonClick();
        app.handleNextSlideButtonClick();
        expect(app.state.walkthroughData.children).toEqual([]);
        expect(app.state.currentSlidePosition).toBe(0);
        expect(app.state.totalSlideNumber).toBe(0);
        expect(app.state.currentSlideIndex).toBe(-1);
        expect(app.getTourAvailability('temporal-network-exploration').enabled).toBe(false);
    });
});
