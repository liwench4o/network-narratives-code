import { notification } from 'antd';
import { describe, expect, it, vi } from 'vitest';
import { appUrl } from '../src/asset-url';
import { DirectRenderer } from '../src/vistorian/direct-renderer';
import { tourCatalog } from '../src/tour-catalog';
import { elements } from './helpers/elements';
import { marieApp } from './helpers/marie-app';

describe('network renderer lifecycle', () => {
    it('loads the in-memory graph directly even with the old iframe query parameter', async () => {
        const { app, load } = marieApp();
        const listen = vi.fn();
        const storage = { setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() };
        vi.stubGlobal('window', {
            location: { search: '?vistorianRenderer=legacy-iframe' },
            localStorage: storage,
            addEventListener: listen,
        });
        app.componentDidMount();
        const { renderer, state } = await load();
        const tree = elements(app.render());
        expect(renderer).toBeInstanceOf(DirectRenderer);
        expect(app.directRenderer).toBe(renderer);
        expect(tree.some((el) => el.props.id === 'network')).toBe(true);
        expect(tree.some((el) => el.type === 'iframe' || el.props.locations)).toBe(false);
        expect(state.network.nodes).toHaveLength(188);
        expect(state.network.links).toHaveLength(487);
        expect(app.vistorianGraph.links().get(176).id()).toBe(176);
        expect(listen.mock.calls.map(([name]) => name)).not.toContain('storage');
        // Only the selected dataset's vocabulary may be read. The graph stays in memory.
        expect(storage.getItem).toHaveBeenCalledExactlyOnceWith(
            'network-narratives:terminology:v1:' + appUrl('marie-boucher'),
        );
        expect(storage.setItem).toHaveBeenCalledExactlyOnceWith('disableLogging', 'true');
        expect(storage.removeItem).not.toHaveBeenCalled();
        expect(storage.clear).not.toHaveBeenCalled();
        app.componentWillUnmount();
    });

    it('ignores a stale mount failure and callbacks after reloading the same dataset', async () => {
        const { app, mount, load } = marieApp();
        const tour = tourCatalog.find((t) => t.name === 'centrality-exploration')!;
        const error = vi.spyOn(notification, 'error').mockImplementation(() => undefined);
        let rejectFirst!: (reason: Error) => void;
        mount.mockImplementationOnce(
            () =>
                new Promise<void>((_, reject) => {
                    rejectFirst = reject;
                }),
        );
        const old = await load();
        const dispose = vi.spyOn(old.renderer, 'dispose');
        const fresh = await load(tour);
        expect(dispose).toHaveBeenCalledOnce();
        expect(fresh.renderer).not.toBe(old.renderer);
        const prior = (old.renderer as any).options;
        prior.onSelection(['marie-node-2']);
        prior.onTimeRange([1, 2]);
        prior.onLinkTypeFilterChange(['Commerce']);
        rejectFirst(new Error('previous viewer failed late'));
        await mount.mock.results[0].value.catch(() => undefined);

        expect(error).not.toHaveBeenCalled();
        expect(app.directRenderer).toBe(fresh.renderer);
        expect(app.vistorianTimeRange).toBeUndefined();
        expect(app.state.vistorianLinkTypeFilter).toEqual([]);
        expect(app.state.selectionSnapshot.latestNodeIds).toEqual([]);
        expect(fresh.setParam).not.toHaveBeenCalled();
        app.state.selectedWalkthrough = tour.name;
        app.state.currentSectionIndex = tour.children.findIndex((s) => s.name === 'closeness-centrality');
        app.state.currentSlideIndex = 0;
        expect(app.getCurrentSlideName()).toBe('highest-closeness-centrality');
        app.applyVisualizationIfNeeded();
        expect(fresh.state.tourEmphasis.nodes[0]).toBe(fresh.state.network.nodes[103]);
        expect(fresh.state.tourEmphasis.nodes[0]).not.toBe(old.state.network.nodes[103]);
    });
});
