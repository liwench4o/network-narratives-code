import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import type { NodeItem, LinkItem, TourSelection, TourContext } from '../src/interfaces';
import { pairFocus } from '../src/tour/comparison-focus';
import { endpointShades, TOUR_FOCUS_COLORS as colors } from '../src/tour/focus';
import { standaloneView } from '../src/tour/resolve-page';

const nodes: NodeItem[] = ['other', 'via', 'b', 'a'].map((id, _nid) => ({ id, _nid, name: id, lon: _nid, lat: _nid }));
const links: LinkItem[] = [
    { id: 'av', origin: 'a', dest: 'via', weight: 1 },
    { id: 'vb', origin: 'via', dest: 'b', weight: 2 },
    { id: 'bo', origin: 'b', dest: 'other', weight: 3 },
    { id: 'vv', origin: 'via', dest: 'via', weight: 5 },
];
const render = (slide: string, ids: string[], kind: 'interactive' | 'static') => {
    const selection = { kind: 'two-nodes', nodeIds: ids } as TourSelection;
    const layers =
        kind === 'static'
            ? staticMapLayers(slide, nodes, links, ids, selection, true)
            : new GeoFlow({
                  locations: nodes,
                  flows: links,
                  selectedLocationIds: ids,
                  slideName: slide,
                  mapDrawingControlVisible: false,
                  onNodeSelectionChange() {},
              }).getSlideLayers(slide, nodes, links, ids, selection, true);
    return (role: string) => layers.find((entry) => entry.props.id.endsWith(`-two-node-${role}-layer`))?.props;
};

describe.each(['interactive', 'static'] as const)('%s pair highlights', (kind) => {
    it('colors the first selected node during selection and both equally on a pair-level slide', () => {
        const partial = render('pair-selection', ['b'], kind);
        expect(partial('a')?.locations).toEqual([nodes[2]]);
        expect(partial('b')).toBeUndefined();
        const ready = render('pair-selection', ['b', 'a'], kind);
        expect(ready('focus')).toBeUndefined();
        expect(ready('a')?.locations).toEqual([nodes[2]]);
        expect(ready('b')?.locations).toEqual([nodes[3]]);
        const route = render('shortest-path-summary', ['a', 'b'], kind);
        expect(route('a')?.opacity).toBe(1);
        expect(route('b')?.opacity).toBe(1);
        expect(route('a')?.maxLocationCircleSize).toBe(route('b')?.maxLocationCircleSize);
        expect(route('focus')?.maxLocationCircleSize).toBeLessThan(route('b')?.maxLocationCircleSize);
        expect(route('focus')?.colors.locationCircles.inner).toBe(colors.path);
        expect(route('focus')?.colors.locationCircles.inner).not.toBe(route('b')?.colors.locationCircles.inner);
    });

    it("shows a ranking with the named endpoint's own links, as the ego tour does, and singles it out", () => {
        const view = render('node-b-ranking', ['a', 'via'], kind);
        // Ranking is by degree, so the links behind it are drawn in B's color.
        expect(view('focus')?.flows.map((link: LinkItem) => link.id)).toEqual(['av', 'vb', 'vv']);
        expect(view('focus')?.colors.flows.scheme).toEqual([colors.subgraphB, colors.subgraphB]);
        const pairOnly = render('node-b-ranking', ['other', 'a'], kind);
        expect(pairOnly('focus')?.flows.map((link: LinkItem) => link.id)).toEqual(['av']);
        expect(view('b')?.maxLocationCircleSize).toBeGreaterThan(view('a')?.maxLocationCircleSize);
        expect(view('a')?.colors.locationCircles.inner).toBe(colors.subgraphA);
        expect(view('b')?.colors.locationCircles.inner).toBe(colors.subgraphB);
    });

    it('separates incident links by direction and keeps the loop marker visible around the selected node', () => {
        const view = render('node-b-in-out-balance', ['b', 'via'], kind);
        expect(view('incoming')?.flows).toEqual([links[0]]);
        const shades = endpointShades(1);
        expect(view('incoming')?.colors.flows.scheme).toEqual([shades.node, shades.node]);
        expect(view('outgoing')?.flows).toEqual([links[1]]);
        expect(view('outgoing')?.colors.flows.scheme).toEqual([shades.light, shades.light]);
        expect(view('loop')?.flows).toEqual([links[3]]);
        expect(view('loop')?.maxLocationCircleSize).toBeGreaterThan(view('b')?.maxLocationCircleSize);
    });
});

it('lets the same selected node change roles and swaps the degree focus on node A/B pages', () => {
    const pairView = standaloneView(nodes, links, true);
    const first = pairFocus('node-a-degree', pairView, ['via', 'b']);
    const second = pairFocus('node-b-degree', pairView, ['via', 'b']);
    expect(first.emphasizedNodeIds).toEqual(['via']);
    expect(first.linkIds).toEqual(['av', 'vb', 'vv']);
    expect(first.nodeColors).toEqual({ via: colors.subgraphA, b: colors.subgraphB, a: colors.subgraphALight });
    expect(second.emphasizedNodeIds).toEqual(['b']);
    expect(second.linkIds).toEqual(['vb', 'bo']);
    expect(second.nodeColors).toEqual({ via: colors.subgraphA, b: colors.subgraphB, other: colors.subgraphBLight });
    expect(pairFocus('common-neighbors', pairView, ['b', 'a'])).toMatchObject({
        nodeColors: { b: colors.subgraphA, a: colors.subgraphB, via: colors.commonNeighbor },
        emphasizedNodeIds: ['b', 'a'],
        linkIds: ['av', 'vb'],
    });
});

describe('pair captions and focus', () => {
    function caption(slide: string, context: Partial<TourContext> = {}, graph = links, data = nodes) {
        return registeredCaption(slide, data, graph, {
            tourName: 'two-nodes-comparison',
            selection: { kind: 'two-nodes', nodeIds: ['a', 'b'] },
            hasMeaningfulLinkWeights: true,
            hasGeography: true,
            directed: true,
            ...context,
        });
    }

    const possible = { tourName: 'possible-paths-between-two-nodes' };
    const reverse: Partial<TourContext> = { selection: { kind: 'two-nodes', nodeIds: ['b', 'a'] } };
    it('makes shared ranks explicit and counts both ends of a loop without claiming two separate links', () => {
        const tied = links.slice(0, 2);
        expect(caption('node-a-degree', {}, tied)).toContain('tied for 2nd place');
        expect(caption('node-b-degree', {}, tied)).toContain('1 link');
        const loop = { id: 'aa', origin: 'a', dest: 'a', weight: 2 };
        const text = caption('node-a-degree', {}, [...tied, loop]);
        expect(text).toContain('degree of 3');
        expect(text).toContain('counts twice');
        expect(text).not.toContain('3 links');
        expect(caption('node-a-in-out-balance', {}, [loop])).toBe('a has 1 incoming link and 1 outgoing link.');
    });

    it('stops prompting after expansion and omits weights when a route has an unmeasured link', () => {
        const graph = [
            ...links,
            { id: 'ab', origin: 'a', dest: 'b', weight: 5 },
            { id: 'ao', origin: 'a', dest: 'other' },
            { id: 'ob', origin: 'other', dest: 'b', weight: 1 },
        ];
        const text = caption('alternative-path-1', { ...possible, canExpandSlide: false }, graph);
        expect(text).toContain('2 links');
        expect(text).not.toContain('More about');
        const routes = [text, caption('alternative-path-2', possible, graph)];
        expect(routes.find((route) => route.includes('through other'))).not.toMatch(/weight|NaN|undefined/);
    });
    it('reports unreachable directed paths without losing shared neighbors in either direction', () => {
        expect(caption('direct-connection', { ...possible, ...reverse })).toBe('No directed path leads from b to a.');
        expect(caption('common-neighbors', reverse)).toContain('share 1 neighbor, counting links in either direction');
        expect(caption('common-neighbors', reverse, links.slice(1))).toBe('b and a have no common neighbors.');
        expect(caption('direct-connection', { ...possible, ...reverse, directed: false })).toBe(
            'There is no direct link between b and a.',
        );
    });

    it('shows geographic distance on one slide per tour and only for valid endpoints', () => {
        expect(caption('direct-connection')).toMatch(/The nodes are 157\.18 km apart/);
        expect(caption('shortest-path-summary')).not.toContain('km apart');
        expect(caption('node-b-summary', possible)).toContain('157.18 km apart');
        expect(caption('direct-connection', possible)).not.toContain('km apart');
        const invalid = nodes.map((node) => (node.id === 'b' ? { ...node, lat: 91 } : node));
        expect(caption('node-b-summary', possible, links, invalid)).not.toContain('km apart');
    });

    it('describes parallel links as a single one-hop route without choosing a direct weight', () => {
        const graph = [
            ...links,
            { id: 'ab1', origin: 'a', dest: 'b', weight: 5 },
            { id: 'ab2', origin: 'a', dest: 'b', weight: 8 },
        ];
        expect(caption('direct-connection', possible, graph)).toBe(
            'The 2 direct links from a to b count as one path because they connect the same two nodes. There is one other path.',
        );
        const focus = pairFocus('direct-connection', standaloneView(nodes, graph, true), ['a', 'b']);
        expect(focus.linkIds).toEqual(['ab1', 'ab2']);
    });

    it('omits weight clauses on unweighted routes, preserving the route and alternative count', () => {
        const unweighted = { ...possible, hasMeaningfulLinkWeights: false };
        expect(caption('shortest-path-summary', unweighted)).toBe(
            'The shortest path goes through via. It has 3 nodes and 2 links. There are no other paths.',
        );
        const graph = [...links, { id: 'ab1', origin: 'a', dest: 'b', weight: 5 }];
        expect(caption('direct-connection', unweighted, graph)).toBe(
            'The shortest path from a to b uses just one link. There is one other path.',
        );
        expect(caption('alternative-path-1', unweighted, graph)).toBe(
            'The path through via uses 2 links, 1 more than the shortest path.',
        );
    });
});
