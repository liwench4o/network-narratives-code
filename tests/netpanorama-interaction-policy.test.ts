import { View, parseZoomSpec } from './helpers/viewer-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function setup() {
    const onSelection = vi.fn();
    const onError = vi.fn();
    const view = new View(
        {
            parameters: [
                { name: 'hoveredNode', network: 'network' },
                { name: 'selectedNodes', network: 'network' },
            ],
        },
        { paramCallbacks: { selectedNodes: onSelection }, onError },
    );
    const nodes = [{ id: 'a' }, { id: 'b' }];
    view.state = {
        network: { nodes, links: [] },
        hoveredNode: { nodes: [], links: [] },
        selectedNodes: { nodes: [], links: [] },
    };
    const paints: string[][] = [];
    view.updateSceneGraphComplete = vi.fn(async () => undefined);
    view.setDisplay = vi.fn(async () => {
        paints.push(view.state.hoveredNode.nodes.map((n: { id: string }) => n.id));
    });
    const select = (name: string, node: string, action = 'replace') =>
        view.updateSelection2(
            new Map([[name, { nodes: [node], links: [] }]]),
            new Map([[name, { selection: name, action }]]),
        );
    return { view, select, paints, onSelection, onError };
}

function setupZoom(zoom: { min: number; max: number } = { min: 0.5, max: 4 }) {
    const view = new View({ zoom }, { onError: vi.fn() });
    view.vegaDiv = {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    };
    view.selectionSVG = { style: {} };
    view.updateSceneGraphComplete = vi.fn(async () => undefined);
    view.setDisplay = vi.fn(async () => undefined);
    return view;
}

async function wheel(view: InstanceType<typeof View>, deltaY: number, deltaMode = 0, ctrlKey = false): Promise<void> {
    const update = view.updateZoom({
        deltaY,
        deltaMode,
        ctrlKey,
        currentTarget: view.vegaDiv,
        clientX: 400,
        clientY: 300,
        preventDefault: vi.fn(),
    });
    await vi.advanceTimersByTimeAsync(16);
    await update;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('NetPanorama interaction updates', () => {
    it('keeps the configured zoom maximum instead of overwriting the minimum', () => {
        expect(parseZoomSpec(true)).toEqual({ min: 1e-3, max: 10 });
        expect(parseZoomSpec({ min: 0.5, max: 4 })).toEqual({ min: 0.5, max: 4 });
    });

    it('maps wheel, line, page, and trackpad pinch input to useful zoom factors', async () => {
        const wheelView = setupZoom();
        await wheel(wheelView, -100);
        expect(wheelView._transform.k).toBeCloseTo(2 ** 0.2, 8);

        const lineView = setupZoom();
        await wheel(lineView, -3, 1);
        expect(lineView._transform.k).toBeCloseTo(2 ** 0.15, 8);

        const pageView = setupZoom();
        await wheel(pageView, -1, 2);
        expect(pageView._transform.k).toBeCloseTo(2, 8);

        const pinchView = setupZoom();
        await wheel(pinchView, -3, 0, true);
        expect(pinchView._transform.k).toBeCloseTo(2 ** 0.06, 8);
    });

    it('clamps zoom to the configured range', async () => {
        const view = setupZoom({ min: 0.5, max: 2 });
        await wheel(view, -1000);
        expect(view._transform.k).toBe(2);
        await wheel(view, 1000);
        expect(view._transform.k).toBe(0.5);
    });

    it('paints the latest zoom while another zoom update is still building', async () => {
        const view = setupZoom();
        let finish!: () => void;
        view.updateSceneGraphComplete.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        const first = wheel(view, -10);
        await vi.advanceTimersByTimeAsync(16);
        const second = wheel(view, -10);
        finish();
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(16);
        await Promise.all([first, second]);
        expect(view.updateSceneGraphComplete).toHaveBeenCalledTimes(1);
        expect(view.setDisplay).toHaveBeenCalledTimes(1);
        expect(view._transform.k).toBeCloseTo((2 ** 0.02) ** 2, 8);
    });

    it('reuses the dependency graph created during initial render', async () => {
        const { view } = setup();
        const graph = new Map();
        view.dependencyGraph = graph;
        const build = vi.fn();
        const evaluate = vi.fn((_graph: unknown) => []);
        vi.stubGlobal('constructDependencyGraph', build);
        vi.stubGlobal('determineEvaluationOrder', evaluate);
        vi.stubGlobal('getBoundsFromSpec', () => ({}));
        await view.updateSceneGraph(view.spec, view.state, ['selectedNodes']);
        expect(build).not.toHaveBeenCalled();
        expect(evaluate.mock.calls[0][0]).toBe(graph);
    });

    it('draws only the latest hover once per frame without dropping clicks', async () => {
        const { view, select, paints, onSelection } = setup();
        for (let i = 0; i < 100; i++) select('hoveredNode', i % 2 ? 'b' : 'a');
        select('selectedNodes', 'a', 'toggle');
        select('selectedNodes', 'b', 'toggle');
        expect(view.setDisplay).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(16);
        expect(paints).toEqual([['b']]);
        expect(view.updateSceneGraphComplete).toHaveBeenCalledTimes(1);
        expect(new Set(view.updateSceneGraphComplete.mock.calls[0][0])).toEqual(
            new Set(['hoveredNode', 'selectedNodes']),
        );
        expect(view.state.selectedNodes.nodes.map((n: { id: string }) => n.id)).toEqual(['a', 'b']);
        expect(onSelection).toHaveBeenCalledTimes(2);
    });

    it('serializes updates and skips a stale paint while keeping all dirty dependencies', async () => {
        const { view, select, paints } = setup();
        let finish!: () => void;
        view.updateSceneGraphComplete.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        select('selectedNodes', 'a', 'toggle');
        await vi.advanceTimersByTimeAsync(16);
        select('hoveredNode', 'a');
        select('hoveredNode', 'b');
        await vi.advanceTimersByTimeAsync(32);
        expect(view.updateSceneGraphComplete).toHaveBeenCalledTimes(1);
        finish();
        await vi.advanceTimersByTimeAsync(0);
        expect(paints).toEqual([]);
        await vi.advanceTimersByTimeAsync(16);
        expect(paints).toEqual([['b']]);
        expect(new Set(view.updateSceneGraphComplete.mock.calls[1][0])).toEqual(
            new Set(['selectedNodes', 'hoveredNode']),
        );
    });

    it('returns a promise that settles after the batched paint', async () => {
        const { view } = setup();
        const complete = vi.fn();
        const first = view._queueInteractionUpdate(['time']);
        expect(first).toBeInstanceOf(Promise);
        const second = view._queueInteractionUpdate(['nodeClusterColors']);
        first.then(complete);
        await Promise.resolve();
        expect(complete).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(16);
        await Promise.all([first, second]);
        expect(view.setDisplay).toHaveBeenCalledTimes(1);
        expect(complete).toHaveBeenCalledTimes(1);
    });

    it('cancels pending and in-flight paints when a view is disposed', async () => {
        const { view, select } = setup();
        select('hoveredNode', 'a');
        expect(typeof view.stop).toBe('function');
        view.stop();
        await vi.runAllTimersAsync();
        expect(view.updateSceneGraphComplete).not.toHaveBeenCalled();

        const other = setup();
        let finish!: () => void;
        other.view.updateSceneGraphComplete.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        other.select('hoveredNode', 'a');
        await vi.advanceTimersByTimeAsync(16);
        other.view.stop();
        finish();
        await vi.runAllTimersAsync();
        expect(other.view.setDisplay).not.toHaveBeenCalled();
    });

    it('does not schedule or notify an unchanged selection', async () => {
        const { view, select, onSelection } = setup();
        select('selectedNodes', 'a');
        await vi.advanceTimersByTimeAsync(16);
        select('selectedNodes', 'a');
        await vi.advanceTimersByTimeAsync(16);
        expect(view.setDisplay).toHaveBeenCalledTimes(1);
        expect(onSelection).toHaveBeenCalledTimes(1);
    });
});
