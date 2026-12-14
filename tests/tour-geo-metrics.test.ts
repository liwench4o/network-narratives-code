import { expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { standaloneView } from '../src/tour/resolve-page';
import type { TourScene } from '../src/tour/scene';

function fixture() {
    const nodes: NodeItem[] = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id, lat: 52, lon: _nid }));
    const links: LinkItem[] = [
        { id: 'low', origin: 'a', dest: 'b', weight: 1 },
        { id: 'high', origin: 'b', dest: 'a', weight: 9 },
        { id: 'mid-a', origin: 'b', dest: 'c', weight: 3 },
        { id: 'mid-b', origin: 'b', dest: 'c', weight: 5 },
    ];
    const map = new GeoFlow({
        locations: nodes,
        flows: links,
        selectedLocationIds: [],
        slideName: 'median-link-weight',
        activeTourSlide: true,
        mapDrawingControlVisible: false,
        onNodeSelectionChange() {},
    });
    return { map, nodes, links };
}

it('renders both parallel median events with their actual weights in each map entry point', () => {
    const { map, nodes, links } = fixture();
    const live = map.getSlideScene('median-link-weight', nodes, links, []);
    const snapshot = staticMapLayers('median-link-weight', nodes, links, []);
    expect(live.focus?.links).toEqual(links.slice(2));
    for (const mark of [live.layers[1], snapshot[1]]) {
        expect(mark.props.flows).toEqual(links.slice(2));
        expect(mark.props.locations).toEqual(nodes.slice(1, 3));
        expect(mark.props.getFlowMagnitude!(links[2])).toBe(3);
    }
});

it('uses the supplied selection and clears marks and camera after an ego reset', () => {
    const { map, nodes, links } = fixture();
    const selection: TourSelection = { kind: 'one-node', nodeIds: ['c'] };
    const id = 'link-weight-sum-node';
    expect(map.getSlideScene(id, nodes, links, [], selection).focus?.links).toEqual(links.slice(2));
    expect(staticMapLayers(id, nodes, links, [], selection).at(-1)?.props.flows).toEqual(links.slice(2));
    for (const ids of [[], ['unknown']]) {
        const scene = map.getSlideScene(id, nodes, links, ids);
        expect(scene.focus).toBeUndefined();
        expect(scene.layers).toEqual([]);
        expect(staticMapLayers(id, nodes, links, ids)).toEqual([]);
    }
});

it('omits an unplottable middle event without choosing another edge for the median', () => {
    const { map, nodes, links } = fixture();
    delete nodes[0].lon;
    links[2].origin = 'a';
    const live = map.getSlideScene('median-link-weight', nodes, links, []);
    expect(live.focus?.links).toEqual([links[3]]);
    for (const layer of [...live.layers, ...staticMapLayers('median-link-weight', nodes, links, [])]) {
        expect(layer.props.locations).not.toContain(nodes[0]);
        expect(layer.props.flows).toEqual([links[3]]);
    }
});

it('distinguishes an omitted direction from explicit undirected data on legacy flow rankings', () => {
    const { map, nodes, links } = fixture();
    const id = 'node-most-outgoing-link';
    expect(map.getSlideScene(id, nodes, links, []).focus?.nodeIds[0]).toBe('b');
    expect(staticMapLayers(id, nodes, links, []).at(-1)?.props.flows).toEqual(links.slice(1));
    expect(map.getSlideScene(id, nodes, links, [], undefined, false).layers).toEqual([]);
    expect(staticMapLayers(id, nodes, links, [], undefined, false)).toEqual([]);
});

it('colors a ranked community using partition order even when earlier groups are hidden', () => {
    const { nodes, links } = fixture();
    const view = standaloneView(nodes, links, true);
    const subject = { nodes: ['c', 'd'], edges: [] };
    for (const [key, expectedId] of [
        ['cluster', 'flow-map-layer-cluster-10'],
        ['regional-cluster', 'flow-map-subgraph-layer-cluster-10'],
    ] as const) {
        const scene: TourScene = {
            clusterOrder: ['30', '10', '1'],
            background: 'unit',
            marks: [{ key, group: '10', role: 'metric', style: 'nodes', ...subject }],
            focus: subject,
            emphasis: { nodes: [], edges: [] },
            subject,
            picking: 'marks',
        };
        for (const mode of ['interactive', 'static'] as const) {
            const plan = projectGeo(scene, view, mode);
            expect(plan.layers[1]).toMatchObject({
                id: expectedId,
                colors: { locationCircles: { inner: '#ff7f0e', incoming: '#ff7f0e', outgoing: '#ff7f0e' } },
                locations: [nodes[2], nodes[3]],
                flows: [],
            });
        }
    }
});

it('uses legacy directed betweenness by default and honors explicit undirected data in both maps', () => {
    const { map, nodes } = fixture();
    const links = ['ab', 'cb', 'dc'].map((id) => ({ id, origin: id[0], dest: id[1], weight: 1 }));
    const slide = 'highest-betweenness-centrality';
    for (const [directed, winner] of [
        [undefined, 'c'],
        [false, 'b'],
    ] as const) {
        for (const layers of [
            map.getSlideLayers(slide, nodes, links, [], undefined, directed),
            staticMapLayers(slide, nodes, links, [], undefined, directed),
        ]) {
            expect(layers[1].props.highlightedLocationId).toBe(winner);
            expect(layers[1].props.flows).toEqual(links.filter((link) => link.id.includes(winner)));
        }
    }
});
