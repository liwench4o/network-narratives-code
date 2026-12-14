import { describe, expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { TOUR_PALETTE } from '../src/tour-palette';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, _nid) => ({
    id,
    _nid,
    name: id.toUpperCase(),
    lon: _nid,
    lat: _nid % 2,
}));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 2 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 6 },
    { id: 'de', origin: 'd', dest: 'e', weight: 4 },
    { id: 'ea', origin: 'e', dest: 'a', weight: 5 },
    { id: 'af', origin: 'a', dest: 'f', weight: 3 },
    { id: 'ce', origin: 'c', dest: 'e', weight: 1 },
];
const groups: TourSelection = { kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c', 'd', 'e'] } };
const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'c'] };
const path: TourSelection = { kind: 'path', nodeIds: ['a', 'b', 'c', 'd'] };

function selectedIds(selection: TourSelection): string[] {
    return selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
}

function renderers(slide: string, selection: TourSelection) {
    const ids = selectedIds(selection);
    const view = new GeoFlow({
        locations: nodes,
        flows: links,
        selectedLocationIds: ids,
        mapDrawingControlVisible: false,
        slideName: slide,
        tourSelection: selection,
        directed: true,
        onNodeSelectionChange: () => undefined,
    });
    return [
        ['interactive', view.getSlideLayers(slide, nodes, links, ids, selection, true)],
        ['static', staticMapLayers(slide, nodes, links, ids, selection, true)],
    ] as const;
}

const ids = (layer: any) => layer.props.locations.map((node: NodeItem) => node.id);
const linkIds = (layer: any) => layer.props.flows.map((link: LinkItem) => link.id);

describe('the selected-node style carries into every slide of the newer tours', () => {
    it.each(['node-a-in-out-balance', 'node-b-in-out-balance'])(
        '%s leaves the same gap around neighbors and both selection halos in each direction',
        (slide) => {
            const selected: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'b'] };
            for (const [kind, layers] of renderers(slide, selected)) {
                const firstDisc = layers.findIndex((layer) => layer.props.id.endsWith('-halo-layer'));
                for (const role of ['semantic-background', 'two-node-incoming', 'two-node-outgoing']) {
                    const layer = layers.find((entry) => entry.props.id.endsWith(`-${role}-layer`))!;
                    const lines = layer.getSubLayerProps({ id: layer.props.id + ':::FLOWS' }) as {
                        getEndpointOffsets: (link: LinkItem) => number[];
                    };
                    expect(lines.getEndpointOffsets, kind).toBeTypeOf('function');
                    for (const link of layer.props.flows as LinkItem[]) {
                        // Two selected nodes have a 9 px halo. Other neighbors have a 4 px disc.
                        const expected = [link.origin, link.dest].map((id) => (['a', 'b'].includes(id) ? 10 : 5));
                        expect(lines.getEndpointOffsets(link), kind).toEqual(expected);
                    }
                    expect(layer.props.maxLocationCircleSize).toBe(0);
                    expect(layers.indexOf(layer)).toBeLessThan(firstDisc);
                }
                expect(layers.at(-1)?.props.pickable).toBe(true);
            }
        },
    );

    it.each([
        ['average-node-degree-comparison', groups, ['a', 'b'], ['c', 'd', 'e']],
        ['inter-subgraph-strongest-link', groups, ['a', 'b'], ['c', 'd', 'e']],
        ['node-b-degree', pair, ['a'], ['c']],
        ['shortest-path-summary', pair, ['a'], ['c']],
        ['path-node-count', path, ['a', 'b', 'c', 'd'], []],
        ['path-node-b-next-link', path, ['a', 'b', 'c', 'd'], []],
    ] as const)('%s sets the picks on halos of their role color', (slide, selection, a, b) => {
        for (const [kind, layers] of renderers(slide, selection)) {
            const halos = layers.filter((layer) => layer.props.id.endsWith('-halo-layer'));
            expect(halos.map(ids), kind).toEqual(b.length ? [a, b] : [a]);
            expect(halos[0].props.colors.locationCircles.inner).toBe(TOUR_PALETTE.primaryTint);
            if (b.length) expect(halos[1].props.colors.locationCircles.inner).toBe(TOUR_PALETTE.secondaryTint);
            for (const halo of halos) {
                // Opaque: FlowMapLayer stacks three circles per location, so a
                // translucent layer would compound into a solid ring.
                expect(halo.props.opacity).toBe(1);
                expect(halo.props.flows).toEqual([]);
                expect(halo.props.pickable).toBe(false);
            }
            // Under the slide's own marks, over the gray context.
            const first = layers.indexOf(halos[0]);
            expect(layers[first - 1].props.id).toMatch(/semantic-background-nodes-layer$/);
            const marks = layers.slice(first + halos.length, -1);
            expect(marks.length).toBeGreaterThan(0);
            for (const mark of marks) expect(mark.props.id).not.toMatch(/halo/);
        }
    });

    it('frames only what the slide is about, not the halos', () => {
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: selectedIds(groups),
            mapDrawingControlVisible: false,
            slideName: 'inter-subgraph-strongest-link',
            tourSelection: groups,
            directed: true,
            onNodeSelectionChange: () => undefined,
        });
        const scene = view.getSlideScene('inter-subgraph-strongest-link', nodes, links, selectedIds(groups), groups);
        expect(scene.focus?.nodeIds.sort()).toEqual(['a', 'e']);
    });

    it('draws no halos while a path is being built', () => {
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a', 'b'],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            onNodeSelectionChange: () => undefined,
        });
        const layers = view.getSlideLayers('path-node-count', nodes, links, ['a', 'b'], {
            kind: 'path',
            nodeIds: ['a', 'b'],
        });
        expect(layers.some((layer) => layer.props.id.endsWith('-halo-layer'))).toBe(false);
    });
});

describe('map links use two widths: a set of links, or the one link a slide names', () => {
    it.each([
        ['number-of-links-b', groups, 'subgraph-b-layer', ['cd', 'de', 'ce'], 2],
        ['inter-subgraph-link-number', groups, 'cross-subgraph-layer', ['bc', 'ea'], 2],
        ['inter-subgraph-strongest-link', groups, 'cross-subgraph-layer', ['ea'], 4],
        ['link-weight-outlier-top-b', groups, 'subgraph-b-metric-layer', ['cd'], 4],
        ['node-b-degree', pair, 'two-node-focus-layer', ['bc', 'cd', 'ce'], 2],
        ['shortest-path-summary', pair, 'two-node-focus-layer', ['ab', 'bc'], 2],
        ['shortest-path-minimum-weight', pair, 'two-node-minimum-weight-layer', ['ab'], 4],
        ['path-node-b-degree', path, 'path-degree-layer', ['ab', 'bc'], 2],
        ['path-node-b-next-link', path, 'path-next-link-layer', ['bc'], 4],
        ['path-strongest-link', path, 'path-metric-layer', ['cd'], 4],
    ] as const)('%s draws its links at the right width', (slide, selection, suffix, expected, width) => {
        for (const [kind, layers] of renderers(slide, selection)) {
            const layer = layers.find((item) => item.props.id.endsWith(suffix));
            expect(layer, `${kind} ${suffix}`).toBeDefined();
            expect(linkIds(layer).sort()).toEqual([...expected].sort());
            expect(layer!.props.maxFlowThickness).toBe(width);
        }
    });
});
