import type FlowMapLayer from '@flowmap.gl/core';
import FlowSelectors, { type InputAccessors } from '@flowmap.gl/core/dist/Selectors';
import { schemeGreys } from 'd3-scale-chromatic';
import { describe, expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import type { LinkItem, TourSelection } from '../src/interfaces';
import { formatLinks, formatNodes } from '../src/data/flowmap-adapter';
import { locations as allNodes, flows } from './helpers/commuters';

const full = { nodes: allNodes, links: flows };
const comparison: TourSelection = {
    kind: 'two-subgraphs',
    groups: {
        a: ['0005', '0053', '0056', '0024', '0014', '0017', '1663', '0040', '0022', '0009'],
        b: ['0267', '0279', '0307', '0308', '0313', '0317', '0327', '0342', '0351', '0355'],
    },
};

// A small connected slice of Netherlands Commuters, with weights from 100 to 1,600.
const ids = ['0060', '0010', '0014', '0363', '0074', '0059', '0058', '0088'];
const nodes = allNodes.filter((node) => ids.includes(node.id));
const links = full.links.filter((link) => ids.includes(link.origin) && ids.includes(link.dest));
const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['0060', '0088'] };
const path: TourSelection = { kind: 'path', nodeIds: ['0060', '0010', '0014'] };
const groups: TourSelection = { kind: 'two-subgraphs', groups: { a: ['0010', '0014'], b: ['0074', '0059'] } };
const overall: TourSelection = { kind: 'none', nodeIds: [] };

// a → c has two shortest paths (through b and d), a longer one through e and f,
// and a reverse-only direct link. The link to g is outside all three paths.
const graph = {
    nodes: formatNodes(Array.from('abcdefg', (id, index) => ({ id, name: id, lat: 52, lon: index }))),
    links: formatLinks(
        ['ab', 'bc', 'ad', 'dc', 'ae', 'ef', 'fc', 'ca', 'bg'].map((id, index) => ({
            id,
            origin: id[0],
            dest: id[1],
            weight: index + 1,
        })),
    ),
};
const endpoints: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'c'] };
const stops: TourSelection = { kind: 'path', nodeIds: ['a', 'b', 'c'] };

// FlowMapLayer supplies defaults for optional accessors before it creates its selectors.
const layerProps = (layer: FlowMapLayer) => layer.props as typeof layer.props & InputAccessors;

function propsFor(
    renderer: 'interactive' | 'static',
    slideName: string,
    selection: TourSelection,
    { activeTourSlide = true, pathModeActive = false, directed = true, data = { nodes, links } } = {},
) {
    const selected =
        selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
    const locations = data.nodes.map((node) => ({ ...node }));
    const flows = data.links;
    if (renderer === 'static')
        return staticMapLayers(slideName, locations, flows, selected, selection, directed).map(layerProps);
    const view = new GeoFlow({
        locations,
        flows,
        slideName,
        activeTourSlide,
        pathModeActive,
        directed,
        selectedLocationIds: selected,
        selectionMode: selection.kind,
        tourSelection: selection,
        mapDrawingControlVisible: false,
        onNodeSelectionChange() {},
    });
    return view.getSlideLayers(slideName, locations, flows, selected, selection, directed).map(layerProps);
}

describe.each(['interactive', 'static'] as const)('%s geographic tour background', (renderer) => {
    it.each([
        ['node-a-degree', pair, 'two-node-focus-layer', '#316da2', 2, 2],
        ['shortest-path-summary', pair, 'two-node-focus-layer', '#cf9951', 2, 8],
        ['path-node-count', path, 'path-focus-layer', '#316da2', 2, 3],
        ['average-link-weight-comparison', groups, 'subgraph-a-layer', '#316da2', 4, 4],
    ] as const)(
        'draws only the relevant silver links behind the weighted marks on %s',
        (slide, selection, suffix, color, width, contextCount) => {
            const layers = propsFor(renderer, slide, selection);
            const [background, dots] = layers;
            expect(background).toMatchObject({
                id: expect.stringMatching(/-semantic-background-layer$/),
                colors: { flows: { scheme: ['#c9c9c9', '#c9c9c9'] }, outlineColor: 'rgba(190,190,190,0.015)' },
                opacity: 0.09,
                maxFlowThickness: 0.8,
                maxLocationCircleSize: 0,
                pickable: false,
            });
            const selectors = new FlowSelectors(background);
            const visible = selectors.getSortedNonSelfFlows(background);
            expect(visible).toHaveLength(contextCount);
            expect(new Set(visible)).toEqual(new Set(background.flows));
            expect(new Set(visible.map((flow) => background.getFlowMagnitude(flow)))).toEqual(new Set([1]));
            expect(dots).toMatchObject({
                colors: { locationCircles: { inner: '#b3bac5' } },
                locations: nodes,
                flows: [],
                opacity: 0.75,
                maxLocationCircleSize: 2,
                pickable: false,
            });
            const mark = layers.find((layer) => layer.id.endsWith(suffix))!;
            expect(mark.colors).toMatchObject({ flows: { scheme: [expect.any(String), color] } });
            expect(mark.maxFlowThickness).toBe(width);
            expect(mark.flows.length).toBeGreaterThan(0);
            for (const flow of mark.flows as LinkItem[]) expect(mark.getFlowMagnitude(flow)).toBe(flow.weight);
            expect(layers.at(-1)).toMatchObject({ opacity: 0, pickable: true });
        },
    );

    it.each([
        ['a', 49, '0017', '0014', 4100],
        ['b', 64, '0327', '0307', 3400],
    ] as const)(
        'limits the gray links to members of subgraph %s on each single-group page',
        (side, count, origin, dest, weight) => {
            const group = new Set(comparison.groups[side]);
            const internal = full.links.filter((edge) => group.has(edge.origin) && group.has(edge.dest));
            expect(internal).toHaveLength(count);
            for (const metric of [
                'number-of-nodes',
                'number-of-links',
                'most-connected-node',
                'link-weight-outlier-top',
            ]) {
                const layers = propsFor(renderer, `${metric}-${side}`, comparison, { data: full });
                expect(layers[0].flows, metric).toHaveLength(count);
                expect(new Set(layers[0].flows)).toEqual(new Set(internal));
                expect(layers[1].locations).toHaveLength(388);
                const pick = layers.at(-1)!;
                expect(pick).toMatchObject({ pickable: true, opacity: 0 });
                expect(pick.flows).toHaveLength(11216);
                if (metric === 'link-weight-outlier-top') {
                    const strongest = layers.find((p) => p.id.endsWith(`subgraph-${side}-metric-layer`))!;
                    expect(strongest.flows).toMatchObject([{ origin, dest, weight }]);
                    expect(strongest.maxFlowThickness).toBe(4);
                }
            }
        },
    );

    it('adds cross links only on slides about the relationship between groups', () => {
        const selection: TourSelection = { kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c', 'd'] } };
        for (const slide of ['average-link-weight-comparison', 'average-node-degree-comparison']) {
            expect(contextIds(slide, selection)).toEqual(['ab', 'dc']);
        }
        for (const metric of ['strongest-link', 'involved-nodes', 'link-number', 'total-link-weight']) {
            expect(contextIds('inter-subgraph-' + metric, selection)).toEqual(['ab', 'ad', 'bc', 'ca', 'dc']);
        }
    });

    function contextIds(slide: string, selection: TourSelection) {
        const [background] = propsFor(renderer, slide, selection, { data: graph });
        return background.flows.map((edge: LinkItem) => edge.id).sort();
    }

    it('does not fall back to the whole network on a page with no contextual links', () => {
        for (const a of [[], ['a', 'f']]) {
            const selection: TourSelection = { kind: 'two-subgraphs', groups: { a, b: ['c', 'd'] } };
            expect(contextIds('number-of-links-a', selection)).toEqual([]);
        }
        expect(contextIds('direct-connection', endpoints)).toEqual([]);
    });

    it.each([
        ['node-a-summary', ['ab', 'ad', 'ae', 'ca']],
        ['node-b-degree', ['bc', 'ca', 'dc', 'fc']],
        ['node-a-ranking', ['ab', 'ad', 'ae', 'ca']],
        ['node-b-in-out-balance', ['bc', 'ca', 'dc', 'fc']],
        ['common-neighbors', ['ab', 'ad', 'bc', 'dc']],
        ['shortest-path-count', ['ab', 'ad', 'bc', 'dc']],
        ['shortest-path-summary', ['ab', 'ad', 'bc', 'dc']],
        ['shortest-path-minimum-weight', ['ab', 'ad', 'bc', 'dc']],
        ['alternative-path-2', ['ab', 'ae', 'bc', 'ef', 'fc']],
    ] as const)('restricts %s to the relevant endpoint or paths', (slide, expected) => {
        expect(contextIds(slide, endpoints)).toEqual(expected);
    });

    it('respects the direction of a direct link and includes it alongside shared neighbors', () => {
        const reverse: TourSelection = { kind: 'two-nodes', nodeIds: ['c', 'a'] };
        expect(contextIds('direct-connection', reverse)).toEqual(['ca']);
        expect(contextIds('common-neighbors', reverse)).toEqual(['ab', 'ad', 'bc', 'ca', 'dc']);
        const [undirected] = propsFor(renderer, 'direct-connection', endpoints, { directed: false, data: graph });
        expect(undirected.flows).toMatchObject([{ id: 'ca' }]);
    });

    it('keeps the path context on the stops while outside neighbors retain their foreground links', () => {
        for (const page of [
            'path-node-count',
            'path-average-weight-comparison',
            'path-strongest-link',
            'path-node-b-next-link',
        ]) {
            expect(contextIds(page, stops)).toEqual(['ab', 'bc', 'ca']);
        }
        const layers = propsFor(renderer, 'path-node-b-outside-neighbors', stops, { data: graph });
        expect(layers[0].flows.map((edge: LinkItem) => edge.id).sort()).toEqual(['ab', 'bc', 'ca']);
        const outside = layers.find((p) => p.id.endsWith('path-outside-neighbors-layer'))!;
        expect(outside.flows).toMatchObject([{ id: 'bg' }]);
    });

    it.each<[string, TourSelection, boolean]>([
        ['geographic-position', overall, false],
        ['subgraph-density-comparison', { kind: 'subgraph', nodeIds: groups.groups.a }, false],
        ['largest-cluster', overall, false],
        ['highest-betweenness-centrality', overall, false],
        ['node-name', { kind: 'one-node', nodeIds: ['0014'] }, true],
    ])('keeps the original gray scale and magnitudes on %s', (slide, selection, weighted) => {
        const [background] = propsFor(renderer, slide, selection);
        expect(background.flows).toEqual(links);
        expect(background).toMatchObject({
            colors: { flows: { scheme: schemeGreys[9] } },
            opacity: 0.02,
            maxLocationCircleSize: weighted ? 4 : 2,
            pickable: false,
        });
        for (const flow of links) expect(background.getFlowMagnitude(flow)).toBe(weighted ? flow.weight : 1);
    });

    it.each([
        ['pair-selection', pair],
        ['subgraph-selection', groups],
    ] as const)('keeps the weighted preview for %s', (slide, selection) => {
        const [background] = propsFor(renderer, slide, selection);
        expect(background.flows).toEqual(links);
        expect(background).toMatchObject({
            colors: { flows: { scheme: ['#c3cad4', '#b3bac5'] } },
            opacity: 0.12,
            maxFlowThickness: 1,
        });
        for (const flow of links) expect(background.getFlowMagnitude(flow)).toBe(flow.weight);
    });
});

it('keeps the path draft and candidate selection backgrounds distinct from playback', () => {
    for (const building of [false, true]) {
        const [background] = propsFor('interactive', 'path-node-count', path, {
            activeTourSlide: false,
            pathModeActive: building,
        });
        expect(background.flows).toEqual(links);
        expect(background.opacity).toBe(building ? 0.72 : 0.12);
        for (const flow of links) expect(background.getFlowMagnitude(flow)).toBe(flow.weight);
    }
});

it('uses the same line scale when starting playback from a weighted preview as on a fresh slide', () => {
    const [preview] = propsFor('interactive', 'pair-selection', pair);
    const [slide] = propsFor('interactive', 'node-a-degree', pair);
    const selectors = new FlowSelectors(preview);
    selectors.getFlowThicknessScale(preview);
    selectors.setInputAccessors(slide);
    const fresh = new FlowSelectors(slide);
    expect(selectors.getFlowThicknessScale(slide)(1)).toBe(fresh.getFlowThicknessScale(slide)(1));
});
