import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import type { LinkItem, TourSelection } from '../src/interfaces';
import { pairEligibility } from '../src/more-about';
import { findShortestPathUnion, getPairAnalysis } from '../src/path-metrics';
import { getSubgraphComparison } from '../src/tour-metrics';
import { pairFocus } from '../src/tour/comparison-focus';
import { TOUR_FOCUS_COLORS } from '../src/tour/focus';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import { locations, flows } from './helpers/commuters';
import { trackEdgeReads } from './helpers/edge-reads';
import { tourMap } from './helpers/tour-map';

describe('ordered commuter pairs across tours', () => {
    const nodes = locations;
    const links = flows;
    const pairView = standaloneView(nodes, links, true);
    const compare = 'two-nodes-comparison';
    const routes = 'possible-paths-between-two-nodes';
    const forward: TourSelection = { kind: 'two-nodes', nodeIds: ['0005', '0363'] };
    const reverse: TourSelection = { kind: 'two-nodes', nodeIds: ['0363', '0005'] };
    const caption = (tourName: string, slide: string, selection: TourSelection) =>
        registeredCaption(slide, nodes, links, {
            selection,
            tourName,
            directed: true,
            hasGeography: true,
        });

    it('changes the narration but reuses all five shortest branches when switching tours', () => {
        const analysis = getPairAnalysis(nodes, links, '0005', '0363', true);
        const eligible = pairEligibility(nodes, links, forward.nodeIds, true);
        expect(eligible('shortest-path-count')).toBe(true);
        expect(eligible('shortest-path-minimum-weight')).toBe(false);
        expect(caption(compare, 'direct-connection', forward)).toContain('km apart');
        expect(caption(routes, 'direct-connection', forward)).toBe('There is no direct link from Bedum to Amsterdam.');
        expect(caption(routes, 'shortest-path-summary', forward)).toContain('through Delfzijl');
        // Groningen is the fifth two-hop branch. It is in the union but costs more than the four displayed routes.
        expect(analysis.paths.map((path) => path.nodeIds[1])).toEqual(['0010', '0017', '0106', '1651']);
        expect(analysis.union).toMatchObject({ count: 5, hopCount: 2 });
        const union = pairFocus('shortest-path-count', pairView, forward.nodeIds);
        expect(new Set(union.linkIds)).toEqual(
            new Set(['4201', '4236', '4202', '4272', '4206', '4693', '4207', '9801', '4208', '12']),
        );
        expect(getPairAnalysis(nodes, links, '0005', '0363', true)).toBe(analysis);
    });

    it('reverses the endpoint roles and frames just the original minimum-weight event', () => {
        const prior = getPairAnalysis(nodes, links, '0005', '0363', true);
        const slide = 'shortest-path-minimum-weight';
        const eligible = pairEligibility(nodes, links, reverse.nodeIds, true);
        expect(eligible('shortest-path-count')).toBe(false);
        expect(eligible(slide)).toBe(true);
        expect(caption(compare, slide, reverse)).toContain('from Amsterdam to Groningen');
        expect(pairFocus(slide, pairView, reverse.nodeIds)).toMatchObject({
            linkIds: ['1340', '64'],
            emphasizedLinkIds: ['1340'],
            nodeColors: { '0363': TOUR_FOCUS_COLORS.subgraphA, '0005': TOUR_FOCUS_COLORS.subgraphB },
        });
        const subject = tourMap(nodes, links)(slide, reverse).focus;
        expect(new Set(subject?.nodeIds)).toEqual(new Set(['0014', '0363']));
        expect(subject?.links).toHaveLength(1);
        expect(subject?.links[0]).toBe(links[1340]);
        const current = getPairAnalysis(nodes, links, '0363', '0005', true);
        expect(current).not.toBe(prior);
        expect(current.paths[0].totalWeight).toBe(900);
    });
});

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id, _nid, lat: _nid, lon: _nid }));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: -8 },
    { id: 'ba', origin: 'b', dest: 'a', weight: 4 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 100 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 2 },
];
const groups = { a: ['a', 'b'], b: ['c', 'd'] };
const selection: TourSelection = { kind: 'two-subgraphs', groups };

describe('group comparisons on a graph with reciprocal edges', () => {
    it('changes density eligibility with direction and swaps membership when A and B are exchanged', () => {
        const first = getSubgraphComparison(nodes, links, groups, false)!;
        expect(first.a.canShowDensity).toBe(false);
        expect(getSubgraphComparison(nodes, links, groups, true)?.a).toMatchObject({
            canShowDensity: true,
            stats: { density: 1 },
        });
        expect(getSubgraphComparison(nodes, links, structuredClone(groups), false)).toBe(first);
        const swapped: TourSelection = { kind: 'two-subgraphs', groups: { a: groups.b, b: groups.a } };
        const view = standaloneView(nodes, links, false);
        const page = resolveDefinition('number-of-links-a')!.evaluate(view, { ids: [], groups: swapped.groups });
        expect(page.scene.focus).toMatchObject({ edges: ['cd'] });
        expect(page.scene.paint?.nodeColors).toMatchObject({
            a: TOUR_FOCUS_COLORS.subgraphB,
            c: TOUR_FOCUS_COLORS.subgraphA,
        });
        expect(first.a.links).toEqual([links[0], links[1]]);
    });

    it('uses one absolute internal weight scale and excludes the much heavier bridge from both views', () => {
        const slide = 'average-link-weight-comparison';
        const map = tourMap(nodes, links, false)(slide, selection);
        const sides = map.layers.filter((layer) => /subgraph-[ab]-layer$/.test(layer.props.id));
        expect(sides.map((layer) => layer.props.flowMagnitudeExtent)).toEqual([
            [0, 8],
            [0, 8],
        ]);
        const view = standaloneView(nodes, links, false);
        const page = resolveDefinition(slide)!.evaluate(view, { ids: [], groups });
        expect(page.scene.focus).toMatchObject({ edges: ['ab', 'ba', 'cd'] });
        expect(page.scene.paint?.linkOpacities).toEqual({
            ab: 1,
            ba: expect.closeTo(0.725, 6),
            cd: expect.closeTo(0.5875, 6),
        });
    });

    it('reuses the undirected comparison without re-reading weights to highlight a link count', () => {
        let reads = 0;
        const graph = [
            ...links,
            {
                origin: 'd',
                dest: 'b',
                get weight() {
                    reads++;
                    return 5;
                },
            },
        ];
        getSubgraphComparison(nodes, graph, groups, false);
        reads = 0;
        const view = standaloneView(nodes, graph, false);
        const page = resolveDefinition('number-of-links-a')!.evaluate(view, { ids: [], groups });
        expect(page.scene.focus).toMatchObject({ edges: ['ab', 'ba'] });
        expect(reads).toBe(0);
    });
});

it('does not read the source edges a second time to count routes in a shortest-path union', () => {
    const { graph, reads } = trackEdgeReads(links, 0);
    findShortestPathUnion(nodes, graph, 'a', 'd', true);
    expect(reads()).toBe(1);
});
