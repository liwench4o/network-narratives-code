import { readFileSync } from 'node:fs';
import { notification } from 'antd';
import { afterEach, onTestFinished, vi } from 'vitest';
import App from '../../src/components/App';
import type { Walkthrough } from '../../src/interfaces';
import { DirectRenderer } from '../../src/vistorian/direct-renderer';
import { attachViewer } from './tour-viewer';

vi.mock('../../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../../src/components/PanelEditor', () => ({ default: () => null }));
vi.mock('vistorian-core/lib/vistorian-core.js', () => import('./legacy-core'));

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const csv = readFileSync(new URL('../../assets/data/marie-boucher/marieboucher.csv', import.meta.url), 'utf8');

// Exercise the picker and import path. Only transport, React scheduling and the DOM paint are replaced.
export function marieApp() {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(notification, 'close').mockImplementation(() => undefined);
    vi.stubGlobal('document', { querySelector: () => null, addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('fetch', async (url: string) => {
        if (!url.endsWith('/marie-boucher/marieboucher.csv')) throw new Error('Unexpected fixture URL ' + url);
        return new Response(csv);
    });
    const app = new App({}) as any;
    onTestFinished(() => app.directRenderer?.dispose());
    app.setState = (update: object, callback?: () => void) => {
        Object.assign(app.state, typeof update === 'function' ? update(app.state) : update);
        callback?.();
    };
    const mount = vi.spyOn(DirectRenderer.prototype, 'mount').mockResolvedValue(undefined);
    async function load(tour?: Walkthrough) {
        const count = mount.mock.calls.length;
        app.loadExampleDataset({ value: 'marie-boucher', label: 'Marie Boucher' });
        await vi.waitFor(
            () => {
                if (mount.mock.calls.length <= count) throw new Error(app.state.captionNotice || 'Waiting for viewer');
            },
            { interval: 5 },
        );
        const renderer = mount.mock.instances[count] as DirectRenderer;
        const viewer = attachViewer(renderer, mount.mock.calls[count][0]);
        if (tour) app.handleWalkthroughDataChange(tour);
        return { renderer, ...viewer };
    }
    return { app, mount, load };
}
