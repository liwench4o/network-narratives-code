import type React from 'react';
import { Image, notification } from 'antd';
import { elements } from './helpers/elements';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

const { loadCore, createGraph } = vi.hoisted(() => ({ loadCore: vi.fn(), createGraph: vi.fn() }));
vi.mock('../src/vistorian/legacy-core', async () => {
    await loadCore();
    return { createVistorianGraph: createGraph };
});
vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));
vi.mock('../src/vistorian/direct-renderer', () => ({ DirectRenderer: class {} }));

import { assetUrl } from '../src/asset-url';
import App from '../src/components/App';
import ConfigurationResizable from '../src/components/ConfigurationResizable';
import TourApp from '../src/components/TourApp';

function makeApp(state: Record<string, unknown> = {}) {
    const app = new App({});
    app.state = { ...app.state, ...state };
    return app;
}

const lazyElements = (node: React.ReactNode) =>
    elements(node).filter((element) => (element.type as any)?.$$typeof === Symbol.for('react.lazy'));

describe('deferred expensive components', () => {
    it('loads Core only for events and ignores a late import after switching back to a map', async () => {
        const app = makeApp();
        const pending = Promise.withResolvers<void>();
        onTestFinished(() => {
            pending.resolve();
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        });
        loadCore.mockReturnValueOnce(pending.promise);
        vi.spyOn(notification, 'close').mockImplementation(() => undefined);
        vi.spyOn(app, 'setState').mockImplementation((update) => Object.assign(app.state, update));
        vi.stubGlobal('fetch', async (url: string) => {
            if (url.endsWith('/bike/locations-bike.csv')) return new Response('id,name,lat,lon\n1,A,51,0\n2,B,52,1');
            if (url.endsWith('/bike/flows-bike.csv')) return new Response('origin,dest,weight\n1,2,4');
            if (url.endsWith('/marie-boucher/marieboucher.csv'))
                return new Response('Sender,Receiver,Date\nA,B,16/02/2022');
            throw new Error('Unexpected file ' + url);
        });

        const bike = { value: 'bike', label: 'London Bike Sharing' };
        await app.loadExampleDataset(bike);
        expect(app.state.datasetStatus).toBe('ready');
        expect(loadCore).not.toHaveBeenCalled();
        const events = app.loadExampleDataset({ value: 'marie-boucher', label: 'Marie Boucher' });
        await vi.waitFor(() => expect(loadCore).toHaveBeenCalledOnce());
        expect(app.state.datasetStatus).toBe('loading');
        expect(app).toHaveProperty('directNetwork', undefined);
        await app.loadExampleDataset(bike);
        pending.resolve();
        await events;
        expect(createGraph).not.toHaveBeenCalled();
        expect(app).toHaveProperty('networkIds', undefined);
        expect(app.state).toMatchObject({
            datasetStatus: 'ready',
            isVistorian: false,
            withGeography: true,
            selectedExampleDataset: bike,
        });
        expect(lazyElements(app.render())[0].props.locations).toBe(app.state.nodeData);
    });

    it('mounts only the basemap on the empty canvas and opens the sidebar dataset picker', () => {
        const app = makeApp();
        const load = vi.spyOn(app, 'loadExampleDataset').mockImplementation(() => undefined);
        const view = app.render();
        const map = elements(view).find((element) => element.props.id === 'map');
        const deferred = lazyElements(view);
        expect(deferred).toHaveLength(1);
        expect(lazyElements(map)).toEqual(deferred);
        expect(deferred[0].props.locations).toBeUndefined();

        const canvas = elements(view).find((element) => element.props.id === 'content-canvas');
        const button = elements(canvas).find((element) => element.props.children === 'Select example dataset');
        const sidebar = elements(view).find((element) => element.type === ConfigurationResizable);
        expect(button).toBeDefined();
        expect(button!.props.onClick).toBe(sidebar?.props.onDatasetButtonClick);
        expect(load).not.toHaveBeenCalled();
        const setState = vi.spyOn(app, 'setState').mockImplementation(() => undefined);
        button!.props.onClick();
        expect(setState).toHaveBeenCalledWith({ datasetModalVisible: true });
        expect(load).toHaveBeenCalledExactlyOnceWith({ value: 'commuters', label: 'Netherlands Commuters' });
    });

    it.each(['loading', 'ready'] as const)('preserves a %s dataset when reopening the picker', (datasetStatus) => {
        const selectedExampleDataset = { value: 'relocation', label: 'Swiss Relocations' };
        const app = makeApp({ datasetStatus, selectedExampleDataset });
        const load = vi.spyOn(app, 'loadExampleDataset').mockImplementation(() => undefined);
        vi.spyOn(app, 'setState').mockImplementation((update) => Object.assign(app.state, update));

        app.handleDatasetButtonClick();

        const picker = elements(app.render()).find((element) => element.props.id === 'select-data');
        expect(picker?.props.value).toEqual(selectedExampleDataset);
        expect(load).not.toHaveBeenCalled();
    });

    it('does not mount the distribution chart in a hidden dataset dialog', () => {
        const app = makeApp({ withGeography: false, nodeData: [{ id: 'a' }], linkData: [{ _lid: 1, weight: 2 }] });
        const view = app.render();
        expect(lazyElements(view)).toHaveLength(0);
        expect(elements(view).some((element) => element.props.children === 'Select example dataset')).toBe(false);
    });

    it('mounts the chart on demand and retains the source link data', () => {
        const links = [
            { _lid: 2, weight: 5 },
            { _lid: 1, weight: 2 },
        ];
        const app = makeApp({ withGeography: false, datasetModalVisible: true, linkData: links });
        const chart = lazyElements(app.render()).find((element) => element.props.xField === '_lid');
        expect(chart?.props.data).toEqual([
            { _lid: '1', weight: 2 },
            { _lid: '2', weight: 5 },
        ]);
        expect(links).toEqual([
            { _lid: 2, weight: 5 },
            { _lid: 1, weight: 2 },
        ]);
    });

    it('mounts the geographic visualization after nodes are loaded', () => {
        const app = makeApp({ nodeData: [{ id: 'a', name: 'A', lat: 1, lon: 2 }] });
        const view = app.render();
        expect(lazyElements(view)).toHaveLength(1);
        expect(lazyElements(view)[0].props.locations).toEqual(app.state.nodeData);
        expect(elements(view).some((element) => element.props.children === 'Select example dataset')).toBe(false);
    });

    it('renders each of the five tour diagrams in its matching section', () => {
        const page = elements(new TourApp({}).render());
        const sections = [
            'network-overview',
            'subgraph-overview',
            'community-exploration',
            'centrality-exploration',
            'ego-network-exploration',
        ];
        for (const id of sections) {
            const section = page.find((element) => element.props.id === id);
            const images = elements(section).filter((element) => element.type === Image);
            expect(
                images.map((image) => image.props.src),
                id,
            ).toEqual([assetUrl(`assets/images/tour-${id}.png`)]);
        }
    });

    it('shows readable JSON before explicitly activating a persistent editor', () => {
        const app = new TourApp({});
        app.setState = ((update: any) => {
            app.state = { ...app.state, ...update };
        }) as any;
        expect(lazyElements(app.render())).toHaveLength(0);
        const preview = elements(app.render()).find((element) => element.type === 'pre');
        expect(JSON.parse(preview?.props.children).id).toBe('network-overview');
        const button = elements(app.render()).find((element) => element.props.children === 'Edit example');
        expect(button).toBeDefined();
        button?.props.onClick();
        const editor = lazyElements(app.render()).find((element) => element.props.language === 'json');
        expect(editor).toBeDefined();
        editor?.props.onChange('{"id":"edited"}');
        expect(lazyElements(app.render())[0].props.value).toBe('{"id":"edited"}');
    });
});

it('reuses the sorted distribution while the source rows stay unchanged and invalidates it on replacement', () => {
    const app = makeApp({ datasetModalVisible: true, linkData: [{ _lid: 1, weight: 5 }] });
    const data = () => lazyElements(app.render()).find((element) => element.props.xField === '_lid')?.props.data;
    const first = data();
    expect(first).toEqual([{ _lid: '1', weight: 5 }]);
    expect(data()).toBe(first);
    app.state = { ...app.state, linkData: [{ _lid: 1, weight: 0, origin: 'a', dest: 'b' }] };
    expect(data()).toEqual([expect.objectContaining({ _lid: '1', weight: 0 })]);
});
