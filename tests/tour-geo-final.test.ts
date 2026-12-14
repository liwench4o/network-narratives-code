import { expect, it } from 'vitest';
import library from '../assets/walkthroughs/library.json';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { resolveDefinition } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';
import { staticMapLayers, tourMap } from './helpers/tour-map';

const nodes = ['a', 'b', 'c', 'isolated'].map((id, _nid) => ({ id, _nid, name: id, lat: 52, lon: _nid }));
const edges = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 6 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 9 },
];
const show = tourMap(nodes, edges);

it('keeps all temporal slides as unweighted map overviews without requiring a time index', () => {
    const slides = library.children[0].children.filter(({ name }) => name.startsWith('temporal-'));
    expect(slides).toHaveLength(14);
    for (const { name } of slides) {
        const live = show(name);
        const snapshot = staticMapLayers(name, nodes, edges, []);
        expect(live.focus, name).toBeUndefined();
        for (const layers of [live.layers, snapshot]) {
            expect(layers, name).toHaveLength(2);
            expect(layers[0].props).toMatchObject({ id: 'geo-flow-background-layer', pickable: false, opacity: 0.02 });
            expect(layers[1].props).toMatchObject({ id: 'geo-flow-basic-layer', pickable: true, opacity: 1 });
            for (const { props } of layers) {
                expect(props.locations).toEqual(nodes);
                expect(props.flows).toEqual(edges);
                expect(props.getFlowMagnitude!(edges[1])).toBe(1);
            }
        }
        expect(live.layers[1].props.onHover).toBeTypeOf('function');
        expect(snapshot[1].props.onHover).toBeFalsy();
    }
});

it('keeps a resolved temporal leader on the network and displays all drawable history on the map', () => {
    const graph = {
        timeArrays: { unixTime: [1, 2], links: [[0], [1]] },
        nodeArrays: { id: nodes.map((node) => node.id) },
        linkArrays: { source: ['a', 'b'], target: ['b', 'c'] },
    };
    const locations = nodes.map((node) => (node.id === 'a' ? { ...node, lon: undefined } : node));
    const view = createTourSession(locations, edges, false, undefined, graph).view({ kind: 'history', types: [] });
    const { scene } = resolveDefinition('temporal-most-connected-node-first')!.evaluate(view);
    expect(scene.emphasis.nodes).toEqual(['a', 'b']);
    for (const mode of ['static', 'interactive'] as const) {
        const plan = projectGeo(scene, view, mode);
        expect(plan.focus).toBeUndefined();
        expect(plan.missingNodeIds).toEqual(['a']);
        expect(plan.layers).toHaveLength(2);
        for (const layer of plan.layers) {
            expect(layer.locations).toEqual(nodes.slice(1));
            expect(layer.flows).toEqual([edges[1]]);
            expect(layer.highlightedLocationId).toBeUndefined();
        }
    }
});

it('leaves unknown slides and unavailable ranks with no tour layers', () => {
    for (const id of ['temporal-unknown', 'highest-closeness-centrality-3']) {
        expect(tourMap(nodes, [])(id).layers).toEqual([]);
        expect(staticMapLayers(id, nodes, [], [])).toEqual([]);
    }
});
