import { describe, expect, it } from 'vitest';
import FlowSelectors from '@flowmap.gl/core/dist/Selectors';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import { LinkItem, NodeItem, TourSelection } from '../src/interfaces';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd'].map((id, _nid) => ({
    _nid,
    id,
    name: id.toUpperCase(),
    lon: _nid,
    lat: _nid,
}));

const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
    { id: 'ac', origin: 'a', dest: 'c', weight: 9 },
    { id: 'ad', origin: 'a', dest: 'd', weight: 1 },
    { id: 'dc', origin: 'd', dest: 'c', weight: 1 },
    { id: 'ca', origin: 'c', dest: 'a', weight: 1 },
];

const geoView = (activeTourSlide = false) =>
    new GeoFlow({
        locations: nodes,
        flows: links,
        selectedLocationIds: [],
        mapDrawingControlVisible: false,
        slideName: 'number-of-nodes-a',
        activeTourSlide,
        onNodeSelectionChange: () => undefined,
    });

const ids = (items: Array<{ id?: string }>) => items.map((item) => item.id);

describe('map layers for pair, subgraph and path selections', () => {
    it('renders a network overview slide added to a path tour using its own marks', () => {
        const layers = geoView(true).getSlideLayers('node-number', nodes, links, ['a', 'b'], {
            kind: 'path',
            nodeIds: ['a', 'b'],
        });
        expect(layers).toHaveLength(1);
        expect(layers[0].props.locations).toEqual(nodes);
        expect(layers[0].props.flows).toEqual([]);
    });

    it('keeps background and picking edges in the flow renderer after its selection filter runs', () => {
        const layers = geoView().getSlideLayers(
            'direct-connection',
            nodes,
            links,
            [],
            {
                kind: 'two-nodes',
                nodeIds: ['a', 'c'],
            },
            true,
        );
        for (const id of ['geo-flow-semantic-background-layer', 'geo-flow-two-node-pick-layer']) {
            const layer = layers.find((entry) => entry.props.id === id)!;
            const selectors = new FlowSelectors(layer.props);
            expect(new Set(selectors.getSortedNonSelfFlows(layer.props))).toEqual(new Set(links));
        }
    });

    it('keeps comparison roles visible while non-focus nodes remain grey', () => {
        const layers = geoView().getSlideLayers('shortest-path-summary', nodes, links, [], {
            kind: 'two-nodes',
            nodeIds: ['a', 'c'],
        });
        const a = layers.find((layer) => layer.props.id === 'geo-flow-two-node-a-layer');
        const b = layers.find((layer) => layer.props.id === 'geo-flow-two-node-b-layer');
        const pick = layers.find((layer) => layer.props.id === 'geo-flow-two-node-pick-layer');
        expect(a?.props.colors.locationCircles?.inner).toBe('#316da2');
        expect(b?.props.colors.locationCircles?.inner).toBe('#8f486c');
        expect(pick?.props.locations).toEqual(nodes);
        expect(pick?.props.flows).toEqual(links);
        expect(pick?.props.opacity).toBe(0);
    });

    it('uses an edge-only cross layer and strengthens only involved group endpoints', () => {
        const layers = geoView().getSlideLayers('inter-subgraph-involved-nodes', nodes, links, [], {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        });
        const cross = layers.find((layer) => layer.props.id === 'geo-flow-cross-subgraph-layer');
        expect(cross?.props.flows.map((link: LinkItem) => link.id)).toEqual(['bc', 'ac', 'ad', 'ca']);
        expect(cross?.props.maxLocationCircleSize).toBe(0);
        // Both groups keep their full class color (cluster-style); only the
        // endpoints of the cross links are enlarged.
        const a = layers.find((layer) => layer.props.id === 'geo-flow-subgraph-a-layer');
        const involved = layers.find((layer) => layer.props.id === 'geo-flow-subgraph-a-involved-layer');
        expect(a?.props.opacity).toBe(1);
        expect(involved?.props.locations.map((node: NodeItem) => node.id)).toEqual(['a', 'b']);
        expect(a?.props.maxLocationCircleSize).toBeLessThan(involved?.props.maxLocationCircleSize);
    });

    it('highlights the current dynamic path node and exact next link', () => {
        const layers = geoView().getSlideLayers('path-node-0-next-link', nodes, links, [], {
            kind: 'path',
            nodeIds: ['a', 'b', 'c'],
        });
        const current = layers.find((layer) => layer.props.id === 'geo-flow-path-current-layer');
        const next = layers.find((layer) => layer.props.id === 'geo-flow-path-next-link-layer');
        expect(current?.props.locations.map((node: NodeItem) => node.id)).toEqual(['a']);
        expect(next?.props.flows.map((link: LinkItem) => link.id)).toEqual(['ab']);
        expect(next?.props.flows).not.toContainEqual(links[2]);
    });

    it('treats path-node-b as the second node and leaves its next edge exact', () => {
        const layers = geoView().getSlideLayers('path-node-b-next-link', nodes, links, [], {
            kind: 'path',
            nodeIds: ['a', 'b', 'c'],
        });
        const current = layers.find((layer) => layer.props.id === 'geo-flow-path-current-layer');
        const next = layers.find((layer) => layer.props.id === 'geo-flow-path-next-link-layer');
        expect(current?.props.locations.map((node: NodeItem) => node.id)).toEqual(['b']);
        expect(next?.props.flows.map((link: LinkItem) => link.id)).toEqual(['bc']);
    });

    it('renders subgraph A and B layers from their node subsets with circle colors', () => {
        const selection: TourSelection = {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        };
        const layers = geoView().getSlideLayers('number-of-nodes-a', nodes, links, [], selection);
        const aLayer = layers.find((layer) => layer.props.id === 'geo-flow-subgraph-a-layer');
        const bLayer = layers.find((layer) => layer.props.id === 'geo-flow-subgraph-b-layer');

        expect(ids(aLayer?.props.locations ?? [])).toEqual(['a', 'b']);
        expect(ids(aLayer?.props.flows ?? [])).toEqual([]);
        expect(aLayer?.props.colors.locationCircles).toBeDefined();
        expect(aLayer?.props.colors.locationAreas).toBeUndefined();
        expect(ids(bLayer?.props.locations ?? [])).toEqual(['c', 'd']);
        expect(ids(bLayer?.props.flows ?? [])).toEqual([]);
        expect(bLayer?.props.colors.locationCircles).toBeDefined();
    });

    it('adds a metric focus for the selected subgraph strongest and most-connected slides', () => {
        const selection: TourSelection = {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b', 'c'], b: ['d'] },
        };
        const layers = geoView().getSlideLayers('link-weight-outlier-top-a', nodes, links, [], selection);
        const strongest = layers.find((layer) => layer.props.id === 'geo-flow-subgraph-a-metric-layer');
        expect(ids(strongest?.props.locations ?? [])).toEqual(['a', 'c']);
        expect(ids(strongest?.props.flows ?? [])).toEqual(['ac']);

        const connectedLayers = geoView().getSlideLayers('most-connected-node-a', nodes, links, [], selection);
        const mostConnected = connectedLayers.find((layer) => layer.props.id === 'geo-flow-subgraph-a-metric-layer');
        expect(ids(mostConnected?.props.locations ?? [])).toEqual(['a', 'b', 'c']);
        expect(ids(mostConnected?.props.flows ?? [])).toEqual(['ab', 'ac', 'ca']);

        const crossLayers = geoView().getSlideLayers('inter-subgraph-strongest-link', nodes, links, [], {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        });
        const cross = crossLayers.find((layer) => layer.props.id === 'geo-flow-cross-subgraph-layer');
        expect(ids(cross?.props.flows ?? [])).toEqual(['ac']);
    });

    it('keeps the full network pickable before either subgraph is selected', () => {
        const layers = geoView().getSlideLayers('number-of-nodes-a', nodes, links, [], {
            kind: 'two-subgraphs',
            groups: { a: [], b: [] },
        });
        const interactive = layers.find((layer) => layer.props.id === 'geo-flow-subgraph-selection-layer');
        expect(interactive?.props.pickable).toBe(true);
        expect(interactive?.props.locations).toEqual(nodes);
        expect(interactive?.props.flows).toEqual(links);
    });

    it('renders an exact directed shortest path focus instead of all locations and links', () => {
        const selection: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'c'] };
        const pathLinks = links.filter((link) => link.id !== 'ac');
        const layers = geoView().getSlideLayers('shortest-path-summary', nodes, pathLinks, [], selection, true);
        const focus = layers.find((layer) => layer.props.id === 'geo-flow-two-node-focus-layer');

        expect(ids(focus?.props.locations ?? [])).toEqual(['a', 'b', 'c']);
        expect(ids(focus?.props.flows ?? [])).toEqual(['ab', 'bc']);
    });

    it('adds a minimum-weight edge focus on the shortest path metric slide', () => {
        const pathLinks = links.filter((link) => link.id !== 'ac');
        const layers = geoView().getSlideLayers(
            'shortest-path-minimum-weight',
            nodes,
            pathLinks,
            [],
            { kind: 'two-nodes', nodeIds: ['a', 'c'] },
            true,
        );
        const minimum = layers.find((layer) => layer.props.id === 'geo-flow-two-node-minimum-weight-layer');
        expect(ids(minimum?.props.flows ?? [])).toEqual(['ab']);
    });

    it('does not traverse reverse links when directed focus is enabled', () => {
        const reverseLinks: LinkItem[] = [
            { id: 'ba', origin: 'b', dest: 'a', weight: 1 },
            { id: 'cb', origin: 'c', dest: 'b', weight: 1 },
        ];
        const selection: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'c'] };
        const layers = geoView().getSlideLayers('shortest-path-summary', nodes, reverseLinks, [], selection, true);
        const focus = layers.find((layer) => layer.props.id === 'geo-flow-two-node-focus-layer');

        expect(ids(focus?.props.locations ?? [])).toEqual(['a', 'c']);
        expect(ids(focus?.props.flows ?? [])).toEqual([]);
    });

    it('includes common neighbors in a two-node comparison focus', () => {
        const selection: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'b'] };
        const layers = geoView().getSlideLayers('common-neighbors', nodes, links, [], selection, true);
        const focus = layers.find((layer) => layer.props.id === 'geo-flow-two-node-focus-layer');

        expect(ids(focus?.props.locations ?? [])).toEqual(['a', 'b', 'c']);
        expect(ids(focus?.props.flows ?? [])).toEqual(['bc', 'ac', 'ca']);
    });

    it('keeps the full network pickable before two nodes are selected', () => {
        const layers = geoView().getSlideLayers('shortest-path-summary', nodes, links, [], {
            kind: 'two-nodes',
            nodeIds: [] as unknown as [string, string],
        });
        const interactive = layers.find((layer) => layer.props.id === 'geo-flow-two-node-layer');
        expect(interactive?.props.pickable).toBe(true);
        expect(interactive?.props.locations).toEqual(nodes);
        expect(interactive?.props.flows).toEqual(links);
    });

    it('keeps an empty follow-path layer pickable while exposing exact path focus', () => {
        const emptyFlows = links;
        const emptyLayers = geoView().getSlideLayers(
            'path-node-count',
            nodes,
            emptyFlows,
            [],
            { kind: 'path', nodeIds: [] },
            true,
        );
        const emptyInteractive = emptyLayers.find((layer) => layer.props.id === 'geo-flow-path-layer');
        expect(emptyInteractive?.props.pickable).toBe(true);
        expect(emptyInteractive?.props.flows).toEqual(emptyFlows);

        const selectedLayers = geoView().getSlideLayers(
            'path-node-count',
            nodes,
            links,
            ['a', 'b', 'c'],
            { kind: 'path', nodeIds: ['a', 'b', 'c'] },
            true,
        );
        const focus = selectedLayers.find((layer) => layer.props.id === 'geo-flow-path-focus-layer');
        expect(ids(focus?.props.locations ?? [])).toEqual(['a', 'b', 'c']);
        expect(ids(focus?.props.flows ?? [])).toEqual(['ab', 'bc']);
    });

    it('applies the same subset semantics to static subgraph and path layers', () => {
        const subgraphSelection: TourSelection = {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        };
        const subgraphLayers = staticMapLayers('number-of-nodes-a', nodes, links, [], subgraphSelection);
        const aLayer = subgraphLayers.find((layer) => layer.props.id === 'geo-static-subgraph-a-layer');
        expect(ids(aLayer?.props.locations ?? [])).toEqual(['a', 'b']);
        expect(ids(aLayer?.props.flows ?? [])).toEqual([]);
        expect(aLayer?.props.colors.locationCircles).toBeDefined();

        const pathLayers = staticMapLayers(
            'shortest-path-summary',
            nodes,
            links.filter((link) => link.id !== 'ac'),
            [],
            { kind: 'two-nodes', nodeIds: ['a', 'c'] },
            true,
        );
        const pathFocus = pathLayers.find((layer) => layer.props.id === 'geo-static-two-node-focus-layer');
        expect(ids(pathFocus?.props.locations ?? [])).toEqual(['a', 'b', 'c']);
        expect(ids(pathFocus?.props.flows ?? [])).toEqual(['ab', 'bc']);

        const minimumLayers = staticMapLayers(
            'shortest-path-minimum-weight',
            nodes,
            links.filter((link) => link.id !== 'ac'),
            [],
            { kind: 'two-nodes', nodeIds: ['a', 'c'] },
            true,
        );
        const minimum = minimumLayers.find((layer) => layer.props.id === 'geo-static-two-node-minimum-weight-layer');
        expect(ids(minimum?.props.flows ?? [])).toEqual(['ab']);

        const pathMetricLayers = staticMapLayers(
            'path-strongest-link',
            nodes,
            links,
            [],
            { kind: 'path', nodeIds: ['a', 'b', 'c'] },
            true,
        );
        const strongestPath = pathMetricLayers.find((layer) => layer.props.id === 'geo-static-path-metric-layer');
        expect(ids(strongestPath?.props.flows ?? [])).toEqual(['ab']);
    });
});
