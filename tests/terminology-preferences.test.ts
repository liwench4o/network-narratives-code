import { afterEach, it, expect, vi } from 'vitest';
import { notification } from 'antd';
import App from '../src/components/App';
import { exampleDatasets } from '../src/data/examples';
import { defaultTerminology, normalizeTerminology, termText } from '../src/tour/terminology';
import { TerminologyPreferences } from '../src/tour/terminology-preferences';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function store() {
    const data = new Map<string, string>();
    vi.stubGlobal('window', {
        localStorage: {
            getItem: (key: string) => data.get(key) ?? null,
            setItem: (key: string, value: string) => data.set(key, value),
            removeItem: (key: string) => data.delete(key),
        },
    });
    return data;
}

const terms = { ...defaultTerminology, node: 'city', plurals: { node: 'towns' } };

it('restores only the active dataset across switches and fresh app instances including Lite', async () => {
    const data = store();
    vi.spyOn(notification, 'close').mockImplementation(() => undefined);
    vi.stubGlobal(
        'fetch',
        async (url: string) =>
            new Response(
                url.includes('locations-') ? 'id,name,lat,lon\n1,A,51,0\n2,B,52,1' : 'origin,dest,weight\n1,2,4',
            ),
    );
    const create = () => {
        const app = new App({});
        vi.spyOn(app, 'setState').mockImplementation((update) => Object.assign(app.state, update));
        return app;
    };
    const bike = { value: 'bike', label: 'London Bike Sharing' };
    const commuters = { value: 'commuters', label: 'Netherlands Commuters' };
    const app = create();
    await app.loadExampleDataset(commuters);
    expect(app.state.terminology).toEqual(defaultTerminology);
    app.handleCustomizationModalConfirm(terms);
    expect(data.size).toBe(1);
    await app.loadExampleDataset(bike);
    expect(app.state.terminology).toEqual(defaultTerminology);
    app.handleCustomizationModalConfirm({ ...defaultTerminology, node: 'station' });
    await app.loadExampleDataset(commuters);
    expect(app.state.terminology).toEqual(terms);
    const reopened = create();
    reopened.setState({ isLiteVersion: true });
    await reopened.loadExampleDataset(commuters);
    reopened.handleDatasetModalConfirm();
    expect(reopened.state.customizationModalVisible).toBe(false);
    expect(reopened.state.terminology).toEqual(terms);
    reopened.handleCustomizationModalConfirm(defaultTerminology);
    expect(new TerminologyPreferences().load('commuters')).toEqual(defaultTerminology);
    expect(new TerminologyPreferences().load('bike').node).toBe('station');
});

it('isolates invalid storage and falls back to in-memory preferences when storage is blocked', () => {
    const data = store();
    new TerminologyPreferences().save('bike', terms);
    const [key] = data.keys();
    data.set(key, 'not JSON');
    expect(new TerminologyPreferences().load('bike')).toEqual(defaultTerminology);
    data.set(key, '{"node":" city ","link":17,"plurals":{"node":false},"unknown":4}');
    expect(new TerminologyPreferences().load('bike')).toEqual({ ...defaultTerminology, node: 'city' });
    vi.stubGlobal('window', {
        get localStorage() {
            throw new Error('disabled');
        },
    });
    const session = new TerminologyPreferences();
    expect(session.load('bike')).toEqual(defaultTerminology);
    session.save('bike', terms);
    expect(session.load('bike')).toEqual(terms);
    expect(session.load('commuters')).toEqual(defaultTerminology);
});

it('offers dataset-appropriate opt-in presets for each example', () => {
    const plurals = Object.fromEntries(
        exampleDatasets.map((example) => [example.id, termText(normalizeTerminology(example.terminology), 'node', 2)]),
    );
    expect(plurals).toEqual({
        commuters: 'municipalities',
        relocation: 'cantons',
        migration: 'districts',
        bike: 'stations',
        'marie-boucher': 'people',
    });
});
