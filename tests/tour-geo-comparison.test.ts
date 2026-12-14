import { expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { HighlightType, type LinkItem } from '../src/interfaces';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { resolveDefinition } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id, lat: 51, lon: _nid }));
const flows: LinkItem[] = [
    { origin: 'a', dest: 'b', type: 'hidden', weight: 1 },
    { origin: 'a', dest: 'b', type: 'visible', weight: 3 },
    { origin: 'b', dest: 'c', type: 'visible', weight: 8 },
    { origin: 'c', dest: 'd', type: 'visible', weight: 4 },
];
const view = createTourSession(nodes, flows, true).view({ kind: 'visible', types: ['visible'] });
const slideName = 'shortest-path-minimum-weight';
const page = resolveDefinition(slideName)!.evaluate(view, { ids: ['a', 'c'] });
const scene = page.scene;

it.each(['interactive', 'static'] as const)('uses source IDs after filtering for every %s pair layer', (mode) => {
    const plan = projectGeo(scene, view, mode);
    expect(plan.layers.find((layer) => layer.id.endsWith('two-node-focus-layer'))?.flows).toEqual(flows.slice(1, 3));
    expect(plan.layers.find((layer) => layer.id.endsWith('two-node-minimum-weight-layer'))?.flows[0]).toBe(flows[1]);
    expect(plan.focus).toEqual({ nodeIds: ['a', 'b'], links: [flows[1]] });
    expect(plan.layers[0].flows).toEqual(flows.slice(1, 3));
    expect(plan.layers.filter((layer) => layer.pickable).map((layer) => layer.flows)).toEqual([flows.slice(1)]);
});

it('keeps the supplied view pickable while switching from preview to playback and hovering', () => {
    const map = new GeoFlow({
        locations: nodes,
        flows,
        slideName,
        selectedLocationIds: ['a', 'c'],
        mapDrawingControlVisible: false,
        activeTourSlide: false,
        resolvedPage: page,
        onNodeSelectionChange() {},
    });
    const preview = map['getCurrentScene']();
    expect(preview.layers[0]?.props.flows).toEqual(flows.slice(1));
    Object.assign(map, { props: { ...map.props, activeTourSlide: true } });
    const playback = map['getCurrentScene']();
    expect(playback.layers[0].props.flows).toEqual(flows.slice(1, 3));
    map.state = { ...map.state, highlight: { type: HighlightType.FLOW, flow: flows[3] } };
    const hovered = map['getCurrentScene']();
    expect(hovered.focus).toBe(playback.focus);
    expect(hovered.layers[0].props.flows).toBe(playback.layers[0].props.flows);
    expect(hovered.layers.at(-1)?.props.highlightedFlow).toBe(flows[3]);
    expect(hovered.layers.at(-1)?.props.onClick).toBe(map.handleFlowMapClick);
});

it('keeps an unplottable bridge out of the camera, marks and picking without losing other group members', () => {
    const groups = { a: ['a', 'b'], b: ['c', 'd'] };
    const id = 'inter-subgraph-strongest-link';
    const locations = nodes.map((node) => (node.id === 'c' ? { ...node, lat: NaN } : node));
    const scope = createTourSession(locations, flows, false).view({ kind: 'visible', types: ['visible'] });
    const groupsPage = resolveDefinition(id)!.evaluate(scope, { ids: [], groups });
    const plan = projectGeo(groupsPage.scene, scope, 'interactive');
    expect(plan.focus?.links ?? []).toEqual([]);
    expect(plan.focus?.nodeIds ?? []).not.toContain('c');
    expect(plan.layers.find((layer) => layer.id.endsWith('subgraph-b-layer'))?.locations).toEqual([nodes[3]]);
    expect(plan.layers[0].flows).toEqual([flows[1]]);
    expect(plan.layers.at(-1)?.flows).toEqual([flows[1]]);
    for (const layer of plan.layers) {
        expect(layer.locations).not.toContain(locations[2]);
        expect(layer.selectedLocationIds ?? []).not.toContain('c');
        expect(layer.flows).not.toContain(flows[2]);
    }
});

it('preserves raw selection previews and the undirected default for standalone maps', () => {
    const map = new GeoFlow({
        locations: nodes,
        flows,
        slideName: '',
        selectedLocationIds: [],
        mapDrawingControlVisible: false,
        onNodeSelectionChange() {},
    });
    const partial = map.getSlideLayers('subgraph-selection', nodes, flows, ['b', 'a']);
    expect(partial.find((layer) => layer.props.id.endsWith('subgraph-a-layer'))?.props.locations).toEqual(
        nodes.slice(0, 2),
    );
    expect(partial.at(-1)?.props.flows).toEqual(flows);
    const reverse = map.getSlideScene('direct-connection', nodes, flows, ['c', 'b']);
    expect(reverse.focus?.links).toEqual([flows[2]]);
    const directed = map.getSlideScene('direct-connection', nodes, flows, ['c', 'b'], undefined, true);
    expect(directed.focus?.links).toEqual([]);
});
