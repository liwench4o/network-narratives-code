import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HighlightType, LinkItem, NodeItem } from '../src/interfaces';
import GeoFlow, { GeoFlowProps } from '../src/components/GeoFlow';

const nodes: NodeItem[] = [
    { _nid: 0, id: 'a', name: 'A', lon: 6.5, lat: 53.1 },
    { _nid: 1, id: 'b', name: 'B', lon: 6.6, lat: 53.2 },
    { _nid: 2, id: 'c', name: 'C', lon: 4.9, lat: 52.3 },
    { _nid: 3, id: 'd', name: 'D', lon: 3.6, lat: 50.9 },
];
const links: LinkItem[] = [
    { _lid: 0, origin: 'a', dest: 'b', weight: 5 },
    { _lid: 1, origin: 'c', dest: 'd', weight: 2 },
];
const manualView = { longitude: 2, latitude: 48, zoom: 5, bearing: 0, pitch: 0 };

let mapElement: { clientWidth: number; clientHeight: number };
let observers: TestResizeObserver[];
let mountedViews: GeoFlow[];
let frames: Map<number, FrameRequestCallback>;
let frameSequence: number;
let frameTime: number;

function advanceFrame(milliseconds = 0) {
    frameTime += milliseconds;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(frameTime));
}

function finishAnimation() {
    advanceFrame();
    advanceFrame(600);
}

class TestResizeObserver {
    readonly observe = vi.fn();
    readonly disconnect = vi.fn();

    constructor(private readonly callback: ResizeObserverCallback) {
        observers.push(this);
    }

    resize(width: number, height: number) {
        mapElement.clientWidth = width;
        mapElement.clientHeight = height;
        this.callback(
            [{ target: mapElement, contentRect: { width, height } } as unknown as ResizeObserverEntry],
            this as unknown as ResizeObserver,
        );
    }
}

function camera(view: GeoFlow) {
    const state = view.state.viewState!;
    return [state.longitude, state.latitude, state.zoom, state.bearing ?? 0, state.pitch ?? 0];
}

function makeView(overrides: Partial<GeoFlowProps> = {}) {
    const view = new GeoFlow({
        locations: nodes,
        flows: links,
        selectedLocationIds: ['a', 'b'],
        tourSelection: { kind: 'subgraph', nodeIds: ['a', 'b'] },
        selectionMode: 'subgraph',
        mapDrawingControlVisible: true,
        slideName: 'node-number-regional',
        activeTourSlide: true,
        cameraRevision: 'subgraph-overview/0',
        onNodeSelectionChange() {},
        ...overrides,
    });
    view.setState = ((update: any, callback?: () => void) => {
        const patch = typeof update === 'function' ? update(view.state, view.props) : update;
        view.state = { ...view.state, ...patch };
        callback?.();
    }) as any;
    view.componentDidMount();
    mountedViews.push(view);
    return view;
}

function updateProps(view: GeoFlow, patch: Partial<GeoFlowProps>) {
    const previousProps = view.props;
    const previousState = view.state;
    Object.assign(view, { props: { ...view.props, ...patch } });
    view.componentDidUpdate(previousProps, previousState);
}

function updateState(view: GeoFlow, action: () => void) {
    const previousState = view.state;
    action();
    view.componentDidUpdate(view.props, previousState);
}

describe('tour map camera lifecycle', () => {
    beforeEach(() => {
        mapElement = { clientWidth: 1000, clientHeight: 600 };
        observers = [];
        mountedViews = [];
        frames = new Map();
        frameSequence = 0;
        frameTime = 0;
        vi.stubGlobal(
            'requestAnimationFrame',
            vi.fn((callback: FrameRequestCallback) => {
                frames.set(++frameSequence, callback);
                return frameSequence;
            }),
        );
        vi.stubGlobal(
            'cancelAnimationFrame',
            vi.fn((handle: number) => frames.delete(handle)),
        );
        vi.stubGlobal('document', {
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            getElementById: vi.fn((id: string) => (id === 'map' ? mapElement : null)),
        });
        vi.stubGlobal('window', {
            matchMedia: vi.fn(() => ({ matches: false })),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
        vi.stubGlobal('ResizeObserver', TestResizeObserver);
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
    });

    afterEach(() => {
        mountedViews.forEach((view) => view.componentWillUnmount());
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('reframes the next slide after panning even when both slides have identical bounds', () => {
        const view = makeView();
        const initialFocus = camera(view);
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);

        updateProps(view, { slideName: 'link-number-regional', cameraRevision: 'subgraph-overview/1' });
        finishAnimation();

        expect(camera(view)).toEqual(initialFocus);
    });

    it('also reframes identical slide names when the tour navigation revision changes', () => {
        const view = makeView();
        const initialFocus = camera(view);
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));

        updateProps(view, { cameraRevision: 'bookmarked/0' });
        finishAnimation();

        expect(camera(view)).toEqual(initialFocus);
    });

    it('animates a navigation change and honors reduced motion', () => {
        const view = makeView();
        const target = camera(view);
        expect(view.state.viewState.transitionDuration).toBe(0);
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));

        updateProps(view, { cameraRevision: 'subgraph-overview/1' });

        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);
        advanceFrame();
        advanceFrame(300);
        expect(view.state.viewState.zoom).toBeGreaterThan(manualView.zoom);
        expect(view.state.viewState.zoom).toBeLessThan(target[2]);
        advanceFrame(300);
        expect(camera(view)).toEqual(target);
        expect(frames.size).toBe(0);
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);

        updateProps(view, { cameraRevision: 'subgraph-overview/2' });

        expect(view.state.viewState.transitionDuration).toBe(0);
        expect(camera(view)).toEqual(target);
        expect(frames.size).toBe(0);
    });

    it('keeps manual panning through hover and ordinary rerenders', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        updateState(view, () => view.highlight({ type: HighlightType.LOCATION, locationId: 'a' }));
        updateProps(view, {
            selectedLocationIds: ['a', 'b'],
            tourSelection: { kind: 'subgraph', nodeIds: ['a', 'b'] },
        });

        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);
    });

    it.each(['unknown-slide', 'temporal-node-link-first'])('uses the initial overview for %s', (slideName) => {
        const overview = makeView({ activeTourSlide: false, slideName: '', cameraRevision: '' });
        const view = makeView();
        expect(camera(view)).not.toEqual(camera(overview));

        updateProps(view, { slideName, cameraRevision: slideName });
        finishAnimation();

        expect(camera(view)).toEqual(camera(overview));
    });

    it('reframes a replacement dataset during free exploration', () => {
        const view = makeView({ activeTourSlide: false, slideName: '', cameraRevision: '' });
        const originalOverview = camera(view);
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        const replacement = nodes.map((node) => ({ ...node, lon: Number(node.lon) + 20 }));

        updateProps(view, { locations: replacement, flows: [...links] });

        expect(view.state.viewState!.longitude).toBeCloseTo(originalOverview[0] + 20, 5);
        expect(view.state.viewState!.zoom).toBeCloseTo(originalOverview[2], 5);
    });

    it('keeps the camera still while constructing a path and fits after finishing', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));

        updateProps(view, {
            pathModeActive: true,
            slideName: 'path-node-count',
            selectionMode: 'path',
            selectedLocationIds: ['a'],
            tourSelection: { kind: 'path', nodeIds: ['a'] },
        });
        updateProps(view, {
            selectedLocationIds: ['a', 'b'],
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
        });
        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);

        updateProps(view, { pathModeActive: false });
        finishAnimation();

        expect(camera(view)).not.toEqual([2, 48, 5, 0, 0]);
        expect(view.state.viewState!.latitude).toBeGreaterThan(53);
    });

    it('pauses during polygon drawing and refits when drawing ends', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        updateState(view, () => view.handleNodeSelectionButtonClick());
        updateProps(view, {
            selectedLocationIds: ['c', 'd'],
            tourSelection: { kind: 'subgraph', nodeIds: ['c', 'd'] },
        });
        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);

        updateState(view, () => view.handleCancelSelectionButtonClick());
        finishAnimation();

        expect(camera(view)).not.toEqual([2, 48, 5, 0, 0]);
        expect(view.state.viewState!.latitude).toBeLessThan(53);
    });

    it.each(['path', 'polygon', 'pair', 'subgraph'])(
        'freezes an intermediate animation frame when %s editing begins',
        (editing) => {
            const view = makeView();
            updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
            updateProps(view, { cameraRevision: 'subgraph-overview/1' });
            advanceFrame();
            advanceFrame(200);
            const intermediate = camera(view);
            const staleFrame = [...frames.values()][0];
            expect(intermediate).not.toEqual([2, 48, 5, 0, 0]);

            if (editing === 'polygon') updateState(view, () => view.handleNodeSelectionButtonClick());
            else if (editing === 'path') updateProps(view, { pathModeActive: true });
            else updateProps(view, { slideName: `${editing}-selection` });

            expect(frames.size).toBe(0);
            staleFrame(frameTime + 600);
            advanceFrame(600);
            expect(camera(view)).toEqual(intermediate);
        },
    );

    it('lets a manual pan stop an automatic animation at any intermediate frame', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        updateProps(view, { cameraRevision: 'subgraph-overview/1' });
        advanceFrame();
        advanceFrame(250);

        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        advanceFrame(600);

        expect(frames.size).toBe(0);
        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);
    });

    it('ignores leftover inertia frames during slide navigation but preserves a new manual zoom', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        updateProps(view, { cameraRevision: 'subgraph-overview/1' });
        advanceFrame();
        advanceFrame(200);
        const intermediate = camera(view);

        updateState(view, () =>
            view.handleViewStateChange({
                viewState: manualView,
                interactionState: { inTransition: true },
            }),
        );
        expect(camera(view)).toEqual(intermediate);
        expect(frames.size).toBe(1);

        const manualZoom = { ...manualView, zoom: 6, transitionDuration: 250 };
        updateState(view, () =>
            view.handleViewStateChange({
                viewState: manualZoom,
                interactionState: { inTransition: true },
            }),
        );
        advanceFrame(600);
        expect(view.state.viewState).toEqual(manualZoom);
        expect(frames.size).toBe(0);
    });

    it('takes the short longitude route after panning across multiple world copies', () => {
        const view = makeView();
        const target = camera(view);
        updateState(view, () =>
            view.handleViewStateChange({
                viewState: { ...manualView, longitude: target[0] + 720 },
            }),
        );

        updateProps(view, { cameraRevision: 'subgraph-overview/1' });
        advanceFrame();
        advanceFrame(300);

        expect(view.state.viewState.longitude).toBeCloseTo(target[0] + 720, 8);
        advanceFrame(300);
        expect(camera(view)).toEqual(target);
    });

    it('replaces an in-flight target with the next slide starting at the current camera', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        updateProps(view, { cameraRevision: 'subgraph-overview/1' });
        advanceFrame();
        advanceFrame(200);
        const intermediate = camera(view);
        const staleFrame = [...frames.values()][0];

        updateProps(view, {
            cameraRevision: 'subgraph-overview/2',
            selectedLocationIds: ['c', 'd'],
            tourSelection: { kind: 'subgraph', nodeIds: ['c', 'd'] },
        });
        staleFrame(frameTime + 600);
        expect(camera(view)).toEqual(intermediate);
        finishAnimation();

        const nextSlide = makeView({
            selectedLocationIds: ['c', 'd'],
            tourSelection: { kind: 'subgraph', nodeIds: ['c', 'd'] },
        });
        expect(camera(view)).toEqual(camera(nextSlide));
        expect(frames.size).toBe(0);
    });

    it('cancels an in-flight animation when the map unmounts', () => {
        const view = makeView();
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));
        updateProps(view, { cameraRevision: 'subgraph-overview/1' });
        advanceFrame();
        advanceFrame(200);
        const intermediate = camera(view);
        const staleFrame = [...frames.values()][0];

        view.componentWillUnmount();
        mountedViews = mountedViews.filter((mounted) => mounted !== view);
        staleFrame(frameTime + 600);
        advanceFrame(600);

        expect(camera(view)).toEqual(intermediate);
        expect(frames.size).toBe(0);
    });

    it('refits an active slide after resize and disconnects its observer on unmount', () => {
        const view = makeView();
        const original = camera(view);
        const observer = observers[0];
        expect(observer.observe).toHaveBeenCalledWith(mapElement);

        observer.resize(700, 360);

        expect(camera(view)).not.toEqual(original);
        expect(view.state.viewState!.zoom).toBeLessThan(original[2]);
        view.componentWillUnmount();
        mountedViews = mountedViews.filter((mounted) => mounted !== view);
        expect(observer.disconnect).toHaveBeenCalledOnce();
    });

    it('preserves free exploration when the container is resized', () => {
        const view = makeView({ activeTourSlide: false, slideName: '', cameraRevision: '' });
        updateState(view, () => view.handleViewStateChange({ viewState: manualView }));

        observers[0].resize(700, 360);

        expect(camera(view)).toEqual([2, 48, 5, 0, 0]);
    });

    it('keeps a finite view while the map container is temporarily hidden', () => {
        const view = makeView();
        const original = camera(view);

        observers[0].resize(0, 0);

        expect(camera(view)).toEqual(original);
        expect(camera(view).every(Number.isFinite)).toBe(true);
    });
});
