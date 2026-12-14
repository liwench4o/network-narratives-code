import { notification } from 'antd';
import { expect, it, vi } from 'vitest';
import type { ExampleSource } from '../src/data/examples';
import { tourCatalog } from '../src/tour-catalog';
import { elements } from './helpers/elements';
import { marieApp } from './helpers/marie-app';

// Supply one more source without adding a demo dataset to the application.
vi.mock('../src/data/examples', async (importOriginal) => {
    const examples = await importOriginal<typeof import('../src/data/examples')>();
    const messages: ExampleSource = {
        id: 'messages',
        label: 'Messages',
        title: 'Messages by day',
        format: 'event-list',
        linkFileName: 'history.csv',
        dateFormat: '%Y-%m-%d',
        columns: { source: ['From'], target: ['To'], date: ['Day'] },
    };
    return { ...examples, exampleDatasets: [...examples.exampleDatasets, messages] };
});

it('offers a newly configured event list and loads its own file, fields and dates through the picker', async () => {
    const { app } = marieApp();
    app.setState({ datasetModalVisible: true });
    vi.stubGlobal('fetch', async (url: string) => {
        if (!url.endsWith('/messages/history.csv')) throw new Error('Unexpected file ' + url);
        return new Response('From,To,Day\nA,B,2022-02-16\nA,B,2022-04-17');
    });
    const picker = elements(app.render()).find((el) => el.props.id === 'select-data')!;
    const group = elements(picker).find((el) => el.key === 'network-only');
    const option = elements(group).find((el) => el.props.value === 'messages');
    expect(option?.props.children).toBe('Messages');
    await picker.props.onChange({ value: option!.props.value, label: option!.props.children });
    expect(app.state).toMatchObject({
        datasetStatus: 'ready',
        isVistorian: true,
        withGeography: false,
        withTimeInfo: true,
        nodeFileName: '',
        linkFileName: 'history.csv',
        totalNodeNumber: 2,
        totalLinkNumber: 2,
    });
    expect(app.state.linkData[1].time.toISOString()).toBe('2022-04-17T00:00:00.000Z');
    expect(app.directNetwork.id).toBe('messages');
    expect(app.networkIds.edges.internalToExternal.get('1')).toBe('messages-link-1');
});

it('reports a mismatched event list instead of opening an empty network', async () => {
    const { app } = marieApp();
    vi.spyOn(notification, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', async () => new Response('From,To,Day\nA,B,16/02/2022'));
    await app.loadExampleDataset({ value: 'messages', label: 'Messages' });
    expect(app.state.datasetStatus).toBe('error');
    expect(app.state.captionNotice).toMatch(/messages.*no valid events/i);
    expect(app.directRenderer).toBeUndefined();
});

it.each(['resolve', 'reject'] as const)(
    'ignores an older event list request after switching to flows (%s)',
    async (outcome) => {
        const { app } = marieApp();
        const pending = Promise.withResolvers<Response>();
        vi.stubGlobal('fetch', async (url: string) => {
            if (url.endsWith('/messages/history.csv')) return pending.promise;
            if (url.endsWith('/bike/locations-bike.csv')) return new Response('id,name,lat,lon\n1,A,51,0\n2,B,52,1');
            if (url.endsWith('/bike/flows-bike.csv')) return new Response('origin,dest,weight\n1,2,4\n1,2,5');
            throw new Error('Unexpected file ' + url);
        });
        const previous = app.loadExampleDataset({ value: 'messages', label: 'Messages' });
        await app.loadExampleDataset({ value: 'bike', label: 'London Bike Sharing' });
        if (outcome === 'resolve') pending.resolve(new Response('From,To,Day\nA,B,2022-02-16'));
        else pending.reject(new Error('Previous dataset failed'));
        await previous;
        expect(app.state).toMatchObject({
            datasetStatus: 'ready',
            selectedExampleDataset: { value: 'bike' },
            isVistorian: false,
            withGeography: true,
            withTimeInfo: false,
            linkData: [{ origin: '1', dest: '2', weight: 9 }],
        });
        expect(app.directRenderer).toBeUndefined();
    },
);

it('drops a compatible map tour on Marie Boucher and ignores a pending template from the old dataset', async () => {
    const { app, load } = marieApp();
    const overview = tourCatalog.find((tour) => tour.name === 'network-overview')!;
    Object.assign(app.state, {
        selectedExampleDataset: { value: 'commuters', label: 'Netherlands Commuters' },
        isVistorian: false,
        datasetStatus: 'ready',
        selectedWalkthrough: overview.name,
        walkthroughData: overview,
        walkthroughSourceData: overview,
        selectedSlideName: 'strongest-link',
        visitedSlides: ['strongest-link'],
        editorVisible: true,
    });
    let finishRequest!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
        finishRequest = resolve;
    });
    const fetchData = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string) => (url.endsWith('.json') ? pending : fetchData(url)));
    expect(app.handleSelectedWalkthroughChange('network-overview')).toBe(true);
    await load();
    finishRequest(new Response(JSON.stringify(overview)));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(notification.close).toHaveBeenCalledWith('walkthrough-start');
    expect(app.state).toMatchObject({
        datasetStatus: 'ready',
        selectedWalkthrough: 'none',
        selectedSlideName: 'none',
        selectedWalkthroughTopics: [],
        walkthroughSourceData: { children: [] },
        walkthroughData: { children: [] },
        visitedSlides: [],
        currentSlidePosition: 0,
        totalSlideNumber: 0,
        editorVisible: false,
    });
});

it('releases the previous temporal graph and its session when switching to a map dataset', async () => {
    const { app, load } = marieApp();
    await load();
    const previous = app.getTourSession();
    const previousIds = app.networkIds.nodes;
    expect(previous.history([])?.totalLinkCount).toBe(487);
    vi.stubGlobal('fetch', async (url: string) => {
        if (url.endsWith('/bike/locations-bike.csv')) return new Response('id,name,lat,lon\n1,A,51,0\n2,B,52,1');
        if (url.endsWith('/bike/flows-bike.csv')) return new Response('origin,dest,weight\n1,2,4');
        throw new Error('Unexpected file ' + url);
    });
    await app.loadExampleDataset({ value: 'bike', label: 'London Bike Sharing' });
    expect(app.getTourSession()).not.toBe(previous);
    expect(app.getTourSession().history([])).toBeUndefined();
    expect(app.vistorianGraph).toBeUndefined();
    expect(app.networkIds).toBeUndefined();
    expect(previousIds.externalToInternal.get('marie-node-2')).toBe('2');
    expect(previousIds.internalToExternal.get('2')).toBe('marie-node-2');
});
