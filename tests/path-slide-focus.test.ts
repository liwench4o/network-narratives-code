import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { PATH_COLORS } from '../src/path-slide-focus';
import { pairFocus } from '../src/tour/comparison-focus';
import { TOUR_FOCUS_COLORS } from '../src/tour/focus';
import { standaloneView } from '../src/tour/resolve-page';
import { routeFocus } from '../src/tour/route-focus';

const nodes: NodeItem[] = Array.from('abcdefg', (id, _nid) => ({ id, _nid, name: id, lon: _nid, lat: _nid }));
const link = (id: string, origin: string, dest: string, weight: number): LinkItem => ({ id, origin, dest, weight });
const links = [
    link('ab', 'a', 'b', 1),
    link('bc', 'b', 'c', 2),
    link('cd', 'c', 'd', 3),
    link('bc-heavy', 'b', 'c', 9),
    link('bd-chord', 'b', 'd', 8),
    link('be', 'b', 'e', 6),
    link('fb', 'f', 'b', 5),
    link('eg', 'e', 'g', 1),
];
const path: TourSelection = { kind: 'path', nodeIds: ['a', 'b', 'c', 'd'] };
const routeView = standaloneView(nodes, links, true);
const view = new GeoFlow({
    locations: nodes,
    flows: links,
    selectedLocationIds: path.nodeIds,
    mapDrawingControlVisible: false,
    slideName: '',
    directed: true,
    onNodeSelectionChange() {},
});

describe('Follow a Path slide subjects', () => {
    it.each([
        ['degree', ['ab', 'bc', 'bc-heavy', 'bd-chord', 'be', 'fb']],
        ['outside-neighbors', ['be', 'fb']],
        ['next-link', ['bc']],
    ] as const)('highlights the exact evidence for the second node’s %s', (kind, expected) => {
        const slide = `path-node-b-${kind}`;
        const graph = routeFocus(slide, routeView, path.nodeIds);
        expect(graph.linkMode).toBe('exact');
        expect(graph.emphasizedNodeIds).toEqual(['b']);
        expect(graph.nodeColors?.b).toBe(PATH_COLORS.step);
        expect(graph.emphasizedLinkIds).toEqual(expected);
        expect(graph.linkIds).not.toContain('eg');
        const color = kind === 'next-link' ? PATH_COLORS.step : PATH_COLORS.neighbors;
        for (const id of expected) expect(graph.linkColors?.[id]).toBe(color);

        const layers = [
            view.getSlideLayers(slide, nodes, links, path.nodeIds, path, true),
            staticMapLayers(slide, nodes, links, path.nodeIds, path, true),
        ];
        for (const map of layers) {
            const evidence = map.find((layer) => layer.props.id.endsWith(`-path-${kind}-layer`));
            expect(evidence?.props.flows.map((item: LinkItem) => item.id)).toEqual(expected);
            expect(evidence?.props.colors.locationCircles.inner).toBe(color);
            const current = map.findIndex((layer) => layer.props.id.endsWith('-path-current-layer'));
            expect(current).toBeGreaterThan(map.indexOf(evidence!));
            expect(map[current].props.locations.map((item: NodeItem) => item.id)).toEqual(['b']);
            expect(map[current].props.colors.locationCircles.inner).toBe(PATH_COLORS.step);
        }
    });

    it('reaches the last node without highlighting a nonexistent hop, and ignores missing positions', () => {
        const end = routeFocus('path-node-3-next-link', routeView, path.nodeIds);
        expect(end.emphasizedNodeIds).toEqual(['d']);
        expect(end.emphasizedLinkIds).toEqual([]);
        expect(routeFocus('path-node-4-name', routeView, path.nodeIds).emphasizedNodeIds).toEqual([]);
    });

    it('keeps path extrema on the canonical route and changes emphasis between count and weight pages', () => {
        const graph = (slide: string) => routeFocus(slide, routeView, path.nodeIds);
        expect(graph('path-strongest-link')).toMatchObject({
            emphasizedLinkIds: ['cd'],
            emphasizedNodeIds: ['c', 'd'],
            linkColors: { cd: PATH_COLORS.step },
        });
        expect(graph('path-weakest-link').emphasizedLinkIds).toEqual(['ab']);
        expect(graph('path-node-count').emphasizedNodeIds).toEqual(path.nodeIds);
        expect(graph('path-average-weight-comparison').emphasizedLinkIds).toEqual(['ab', 'bc', 'cd']);
    });
});

describe('Possible Paths slide subjects', () => {
    const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'd'] };
    const routes = [
        link('ab', 'a', 'b', 1),
        link('bd', 'b', 'd', 1),
        link('ac', 'a', 'c', 2),
        link('cd', 'c', 'd', 2),
        link('ae', 'a', 'e', 1),
        link('ef', 'e', 'f', 1),
        link('fd', 'f', 'd', 1),
        link('da', 'd', 'a', 1),
    ];
    it.each([
        ['shortest-path-count', ['ab', 'ac', 'bd', 'cd']],
        ['shortest-path-summary', ['ab', 'bd']],
        ['alternative-path-1', ['ac', 'cd']],
        ['alternative-path-2', ['ae', 'ef', 'fd']],
        ['alternative-path-3', []],
    ] as const)('renders the exact directed routes for %s', (slide, expected) => {
        const focus = pairFocus(slide, standaloneView(nodes, routes, true), pair.nodeIds);
        expect(new Set(focus.linkIds)).toEqual(new Set(expected));
        expect(focus.nodeColors).toMatchObject({ a: '#316da2', d: '#8f486c' });
        // A route between the two compared nodes joins them, so it wears the shared sand.
        for (const id of focus.nodeIds.filter((id) => !pair.nodeIds.includes(id))) {
            expect(focus.nodeColors?.[id]).toBe(TOUR_FOCUS_COLORS.path);
        }
        if (expected.length === 0) expect(focus.nodeIds).toEqual(pair.nodeIds);
    });
});

describe('Follow a Path captions', () => {
    const caption = (slide: string, graph: LinkItem[], selection = path, weighted = true) =>
        registeredCaption(slide, nodes, graph, {
            tourName: 'follow-a-path',
            selection,
            directed: true,
            hasGeography: false,
            hasMeaningfulLinkWeights: weighted,
        });

    it('matches the canonical next step on every nonterminal stop even without weights', () => {
        for (const [index, token] of ['a', 'b', '2'].entries()) {
            const from = path.nodeIds[index];
            const to = path.nodeIds[index + 1];
            const slide = 'path-node-' + token + '-next-link';
            const text = 'The next link goes from ' + from + ' to ' + to + '.';
            expect(caption(slide, links)).toBe(text + ' Its weight is ' + (index + 1) + '.');
            expect(caption(slide, links, path, false)).toBe(text);
            expect(routeFocus(slide, routeView, path.nodeIds).emphasizedLinkIds).toEqual([from + to]);
        }
    });

    it('deduplicates outside neighbors in both directions and excludes all route nodes', () => {
        const graph = [...links, link('eb', 'e', 'b', 8)];
        expect(caption('path-node-b-outside-neighbors', graph)).toBe('b has 2 neighbors outside this path.');
        expect(caption('path-node-a-outside-neighbors', graph)).toBe('a has no neighbors outside this path.');
        const shortened: TourSelection = { kind: 'path', nodeIds: ['a', 'b'] };
        expect(caption('path-node-b-degree', graph, shortened)).toBe(
            'b is the last stop and has 7 links across the network.',
        );
        expect(caption('path-node-b-outside-neighbors', graph, shortened)).toContain('4 neighbors');
    });

    it('matches the highlighted representative on tied strongest links', () => {
        const graph = [link('z', 'a', 'b', 3), link('a', 'b', 'c', 3), link('cd', 'c', 'd', 1)];
        expect(caption('path-strongest-link', graph)).toContain(
            'One of the strongest links on the path runs from b to c',
        );
        const focus = routeFocus('path-strongest-link', standaloneView(nodes, graph, true), path.nodeIds);
        expect(focus.emphasizedLinkIds).toEqual(['a']);
    });

    it('distinguishes equal means and avoids a percentage when the network mean is nonpositive', () => {
        expect(caption('path-average-weight-comparison', links.slice(0, 3))).toContain('equal');
        const graph = [...links.slice(0, 3), link('eg', 'e', 'g', -6)];
        expect(caption('path-average-weight-comparison', graph)).toBe(
            'The average link weight is 2.00 on this path and 0.00 across the network.',
        );
    });
});
