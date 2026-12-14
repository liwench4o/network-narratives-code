import { type FlowLayerPickingInfo, PickingType } from '@flowmap.gl/core';
import { afterEach, expect, it, vi } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { HighlightType, type LinkItem, type NodeItem } from '../src/interfaces';
import { resolveDefinition } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';
import { staticMapLayers } from './helpers/tour-map';

const first = 'highest-closeness-centrality';

function cycle() {
    const locations: NodeItem[] = ['2', '10', '30', 'isolated'].map((id, _nid) => ({
        id,
        _nid,
        name: id,
        lat: 51,
        lon: _nid,
    }));
    const flows: LinkItem[] = [
        { id: 'a', origin: '2', dest: '10', weight: 4 },
        { id: 'b', origin: '10', dest: '30', weight: 1 },
        { id: 'c', origin: '30', dest: '2', weight: 1 },
        { id: 'parallel', origin: '2', dest: '10', weight: 9 },
        { id: 'loop', origin: '10', dest: '10', weight: 2 },
    ];
    const map = new GeoFlow({
        locations,
        flows,
        directed: true,
        slideName: first,
        activeTourSlide: true,
        selectedLocationIds: [],
        mapDrawingControlVisible: false,
        onNodeSelectionChange() {},
    });
    return { map, locations, flows };
}

afterEach(() => vi.restoreAllMocks());

it('shares the deterministic ranking and every incident event across both standalone map entry points', () => {
    const rank = vi.spyOn(require('ngraph.centrality'), 'closeness');
    const { map, locations, flows } = cycle();
    for (const [suffix, winner, edgeIds] of [
        ['', '10', ['a', 'b', 'parallel', 'loop']],
        ['-2', '2', ['a', 'c', 'parallel']],
        ['-3', '30', ['b', 'c']],
    ] as const) {
        const id = first + suffix;
        const interactive = map.getSlideLayers(id, locations, flows, []);
        const snapshot = staticMapLayers(id, locations, flows, [], undefined, true);
        for (const [background, mark] of [interactive, snapshot]) {
            expect(background.props).toMatchObject({
                id: 'geo-flow-background-layer',
                pickable: false,
                opacity: 0.02,
                maxLocationCircleSize: 2,
                maxFlowThickness: 1,
                locations,
                flows,
            });
            expect(background.props.getFlowMagnitude!(flows[0])).toBe(1);
            expect(mark.props).toMatchObject({
                id: 'geo-flow-basic-layer',
                pickable: true,
                highlightedLocationId: winner,
            });
            expect((mark.props.locations as NodeItem[])[0].id).toBe(winner);
            expect(mark.props.flows.map((edge) => edge.id)).toEqual(edgeIds);
        }
        expect(snapshot[1].props.onHover).toBeFalsy();
    }
    expect(map.getHighestClosenessCentralityLayer(locations, flows).props.highlightedLocationId).toBe('10');
    expect(map.getHighestClosenessCentralityLayer(locations, flows, 1, true).props.highlightedLocationId).toBe('2');
    expect(rank).toHaveBeenCalledOnce();
});

it('reuses the background across positions and projects identical mark and camera edges once', () => {
    const { map, locations, flows } = cycle();
    const rank1 = map.getSlideScene(first, locations, flows, []);
    const rank2 = map.getSlideScene(first + '-2', locations, flows, []);
    expect(rank1.layers[0].props.locations).toBe(rank2.layers[0].props.locations);
    expect(rank1.layers[0].props.flows).toBe(rank2.layers[0].props.flows);
    expect(rank1.focus!.links).toBe(rank1.layers[1].props.flows);
    expect(rank2.focus!.links).toBe(rank2.layers[1].props.flows);
    expect(rank1.focus!.links).not.toBe(rank2.focus!.links);
});

it('reuses projected geometry while hover moves from location to flow and back to the ranked node', () => {
    const rank = vi.spyOn(require('ngraph.centrality'), 'closeness');
    const { map, locations, flows } = cycle();
    map.setState = ((patch) => Object.assign(map.state, patch)) as typeof map.setState;
    const current = () => map['getCurrentScene']();
    const original = current();
    const mark = original.layers[1].props;
    expect(mark.onClick).toBe(map.handleFlowMapClick);
    for (const [type, object, location, flow] of [
        [PickingType.LOCATION, locations[0], '2', undefined],
        [PickingType.FLOW, flows[0], undefined, flows[0]],
        [PickingType.LOCATION, undefined, '10', undefined],
    ] as const) {
        mark.onHover!({ type, object } as FlowLayerPickingInfo, { srcEvent: {} as MouseEvent });
        const next = current();
        expect(next.focus).toBe(original.focus);
        expect(next.layers[1].props.locations).toBe(mark.locations);
        expect(next.layers[1].props.flows).toBe(mark.flows);
        expect(next.layers[1].props.highlightedLocationId).toBe(location);
        expect(next.layers[1].props.highlightedFlow).toBe(flow);
    }
    expect(rank).toHaveBeenCalledOnce();
});

it('drops a previous page’s hover when the event is absent from the next rank', () => {
    const { map, flows } = cycle();
    map.state = { ...map.state, highlight: { type: HighlightType.FLOW, flow: flows[1] } };
    expect(map['getCurrentScene']().layers[1].props.highlightedFlow).toBe(flows[1]);
    Object.assign(map, { props: { ...map.props, slideName: first + '-2' } });
    const mark = map['getCurrentScene']().layers[1].props;
    expect(mark.highlightedFlow).toBeUndefined();
    expect(mark.highlightedLocationId).toBe('2');
});

it('uses the supplied page scope for all layers and frames just the subject including edge endpoints', () => {
    const { map, locations, flows } = cycle();
    const view = createTourSession(locations, flows.slice(0, 3), true).view({ kind: 'visible', types: [] });
    const page = resolveDefinition(first)!.evaluate(view);
    const scene = { ...page.scene, subject: { nodes: [], edges: ['a'] } };
    const rank = vi.spyOn(require('ngraph.centrality'), 'closeness');
    Object.assign(map, { props: { ...map.props, resolvedPage: { ...page, scene } } });
    const result = map['getCurrentScene']();
    expect(result.focus).toEqual({ nodeIds: ['2', '10'], links: [flows[0]] });
    expect(result.layers[0].props.flows).toEqual(flows.slice(0, 3));
    expect(result.layers[1].props.flows).toEqual([flows[0], flows[1]]);
    expect(rank).not.toHaveBeenCalled();
});

it('keeps a manual pan after selecting a node on the same page and refits on navigation', () => {
    const { map, locations, flows } = cycle();
    const view = createTourSession(locations, flows, true).view({ kind: 'visible', types: [] });
    const resolvedPage = resolveDefinition(first)!.evaluate(view);
    const props = { ...map.props, resolvedPage, cameraRevision: 'tour/1' };
    Object.assign(map, { props });
    map.setState = ((patch) => Object.assign(map.state, patch)) as typeof map.setState;
    const manual = { longitude: 10, latitude: 45, zoom: 5 };
    map.handleViewStateChange({ viewState: manual });
    const selected = {
        ...props,
        selectedLocationIds: ['30'],
        tourSelection: { kind: 'one-node', nodeIds: ['30'] } as const,
    };
    Object.assign(map, { props: selected });
    map.componentDidUpdate(props, map.state);
    expect(map.state.viewState).toEqual(manual);

    const previous = map.props;
    Object.assign(map, { props: { ...previous, cameraRevision: 'bookmarks/1' } });
    map.componentDidUpdate(previous, map.state);
    expect(map.state.viewState.longitude).toBeCloseTo(1);
});

it('omits unplottable endpoints without changing the winner or inventing coordinates', () => {
    const { map, locations, flows } = cycle();
    delete locations[0].lon;
    const result = map.getSlideScene(first, locations, flows, []);
    expect(result.focus).toEqual({ nodeIds: ['10', '30'], links: [flows[1], flows[4]] });
    expect(result.layers[1].props.highlightedLocationId).toBe('10');
    for (const layer of result.layers) {
        expect(layer.props.locations).not.toContain(locations[0]);
        expect(layer.props.flows).toEqual([flows[1], flows[4]]);
    }
});

it('clears the active emphasis and camera when a rank is unavailable', () => {
    const { map, locations, flows } = cycle();
    const unavailable = map.getSlideScene(first + '-3', locations, flows.slice(0, 1), []);
    expect(unavailable.focus).toBeUndefined();
    expect(unavailable.layers).toEqual([]);
    expect(staticMapLayers(first + '-3', locations, [])).toEqual([]);
});
