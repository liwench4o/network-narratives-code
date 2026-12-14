import { describe, expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { registeredCaption } from './helpers/caption';
import { staticMapLayers } from './helpers/tour-map';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { locations as data, flows as edges } from './helpers/commuters';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import tour from '../assets/walkthroughs/two-subgraphs-comparison.json';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd', 'e', 'f', 'outside'].map((id, _nid) => ({
    id,
    _nid,
    name: id,
    lon: _nid,
    lat: _nid,
}));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
    { id: 'ac', origin: 'a', dest: 'c', weight: 3 },
    { id: 'de', origin: 'd', dest: 'e', weight: 1 },
    { id: 'ef', origin: 'e', dest: 'f', weight: 12 },
    { id: 'bd', origin: 'b', dest: 'd', weight: 8 },
    { id: 'fa', origin: 'f', dest: 'a', weight: 4 },
    { id: 'excluded', origin: 'outside', dest: 'e', weight: 50 },
];
const groups = { a: ['a', 'b', 'c'], b: ['d', 'e', 'f'] };
const selection: TourSelection = { kind: 'two-subgraphs', groups };
const map = new GeoFlow({
    locations: nodes,
    flows: links,
    selectedLocationIds: [],
    mapDrawingControlVisible: false,
    slideName: 'number-of-nodes-a',
    onNodeSelectionChange: () => undefined,
});
const maps = [
    (page: string, choice: TourSelection) => map.getSlideLayers(page, nodes, links, [], choice),
    (page: string, choice: TourSelection) => staticMapLayers(page, nodes, links, [], choice),
];

function caption(page: string, edges = links, choice = selection, directed = true, data = nodes) {
    return registeredCaption(page, data, edges, {
        selection: choice,
        directed,
        hasGeography: true,
    });
}

describe('subgraph comparison', () => {
    const scene = (id: string, rows = links, members = groups) =>
        resolveDefinition(id)!.evaluate(standaloneView(nodes, rows, false), { ids: [], groups: members }).scene;

    const expectedEdges: Record<string, string[]> = {
        'number-of-nodes-a': [],
        'number-of-nodes-b': [],
        'number-of-links-a': ['ab', 'ac'],
        'number-of-links-b': ['de', 'ef'],
        'most-connected-node-a': ['ab', 'ac'],
        'most-connected-node-b': ['de', 'ef'],
        'link-weight-outlier-top-a': ['ac'],
        'link-weight-outlier-top-b': ['ef'],
        'average-node-degree-comparison': ['ab', 'ac', 'de', 'ef'],
        'average-link-weight-comparison': ['ab', 'ac', 'de', 'ef'],
        'inter-subgraph-involved-nodes': ['bd', 'fa'],
        'inter-subgraph-strongest-link': ['bd'],
        'inter-subgraph-link-number': ['bd', 'fa'],
        'inter-subgraph-total-link-weight': ['bd', 'fa'],
    };

    const pages = tour.children.flatMap((section) =>
        section.children.flatMap((slide) => [slide.name, ...('moreAbout' in slide ? slide.moreAbout : [])]),
    );
    it.each(pages)('uses only the edges described by %s and preserves both membership colors', (page) => {
        const { focus, paint } = scene(page);
        expect(focus).toMatchObject({ edges: expectedEdges[page] });
        expect(paint?.nodeColors).toEqual({
            a: '#316da2',
            b: '#316da2',
            c: '#316da2',
            d: '#8f486c',
            e: '#8f486c',
            f: '#8f486c',
        });
        for (const render of maps) {
            const colored = render(page, selection).filter(
                (layer) => Number(layer.props.opacity) > 0 && !layer.props.id.includes('background'),
            );
            expect([
                ...new Set(colored.flatMap((layer) => layer.props.flows.map((link: LinkItem) => link.id))),
            ]).toEqual(expectedEdges[page]);
            expect(colored.flatMap((layer) => layer.props.locations.map((node: NodeItem) => node.id))).not.toContain(
                'outside',
            );
        }
    });

    it('changes emphasis to match the member count, central node and bridge endpoints', () => {
        expect(scene('number-of-nodes-b').emphasis.nodes).toEqual(['d', 'e', 'f']);
        expect(scene('most-connected-node-b').emphasis.nodes).toEqual(['e']);
        expect(scene('inter-subgraph-involved-nodes').emphasis.nodes).toEqual(['a', 'b', 'd', 'f']);
        expect(scene('inter-subgraph-strongest-link').emphasis.nodes).toEqual(['b', 'd']);
        expect(scene('inter-subgraph-total-link-weight').paint?.linkOpacities).toEqual({
            bd: 1,
            fa: expect.closeTo(0.725, 6),
        });
        expect(scene('inter-subgraph-link-number').paint?.linkOpacities).toEqual({ bd: 1, fa: 1 });
    });

    it('compares average weights at equal group opacity on a shared scale', () => {
        for (const render of maps) {
            const layers = render('average-link-weight-comparison', selection);
            const groupLayers = layers.filter((layer) => /subgraph-[ab]-layer$/.test(layer.props.id));
            expect(groupLayers).toHaveLength(2);
            expect(groupLayers.map((layer) => layer.props.opacity)).toEqual([1, 1]);
            expect(groupLayers.map((layer) => layer.props.flowMagnitudeExtent)).toEqual([
                [0, 12],
                [0, 12],
            ]);
        }
    });

    it('colors a partial group during selection and all other nodes remain in map context', () => {
        const partial: TourSelection = { kind: 'two-subgraphs', groups: { a: ['a', 'c'], b: [] } };
        const preview = scene('subgraph-selection', links, partial.groups);
        expect(preview.focus).toEqual({ nodes: ['a', 'c'], edges: [] });
        expect(preview.paint?.nodeColors).toEqual({ a: '#316da2', c: '#316da2' });
        for (const render of maps) {
            const layers = render('subgraph-selection', partial);
            const group = layers.find((layer) => layer.props.id.endsWith('subgraph-a-layer'));
            expect(group?.props.locations.map((node: NodeItem) => node.id)).toEqual(['a', 'c']);
            const background = layers.find((layer) => layer.props.id.includes('background'));
            expect(background?.props.colors.locationCircles?.inner).toBe('#b3bac5');
            expect(background?.props.locations).toEqual(nodes);
        }
    });

    it('does not invent internal or cross links for isolated selections', () => {
        const isolated: TourSelection = { kind: 'two-subgraphs', groups: { a: ['c'], b: ['e'] } };
        const bridge = scene('inter-subgraph-strongest-link', links, isolated.groups);
        expect(bridge.focus).toEqual({ nodes: ['c', 'e'], edges: [] });
        expect(bridge.emphasis).toEqual({ nodes: [], edges: [] });
        expect(caption('inter-subgraph-link-number', links, isolated)).toBe('No links connect subgraphs A and B.');
        expect(caption('most-connected-node-b', links, isolated)).toContain('no internal links');
        expect(scene('most-connected-node-b', links, isolated.groups).emphasis.nodes).toEqual([]);
        expect(caption('average-link-weight-comparison', links, isolated)).not.toContain('0.00');
    });

    it('compares distinct member counts without dividing by zero or reporting a redundant percentage', () => {
        expect(caption('number-of-nodes-b')).toBe('Both subgraphs contain 3 nodes.');
        const choice: TourSelection = { kind: 'two-subgraphs', groups: { a: [], b: ['e', 'e', 'f'] } };
        expect(caption('number-of-nodes-b', links, choice)).toBe('Subgraph B contains 2 nodes.');
        choice.groups.a.push('a');
        expect(caption('number-of-nodes-b', links, choice)).toBe('Subgraph B contains 2 nodes, 100.00% more than A.');
    });

    it('uses dataset direction for density and includes isolated members in total degree', () => {
        const edges = [links[0], links[2], links[3]];
        expect(caption('number-of-links-a', edges, selection, true)).toContain('16.67%');
        expect(caption('number-of-links-a', edges, selection, false)).toContain('33.33%');
        expect(caption('average-node-degree-comparison', edges)).toBe(
            'The average number of internal links per node is 0.67 in subgraph A and 1.33 in subgraph B.',
        );
    });

    it('counts distinct other neighbors, excluding loops and retaining reciprocal and parallel edges in the focus', () => {
        const edges = [
            { id: 'aa', origin: 'a', dest: 'a', weight: 1 },
            { id: 'ba', origin: 'b', dest: 'a', weight: 2 },
            { id: 'ab2', origin: 'a', dest: 'b', weight: 1 },
            links[0],
            links[1],
            links[4],
        ];
        const page = 'most-connected-node-a';
        expect(caption(page, edges)).toBe('a has 2 neighbors, the most in subgraph A.');
        const leader = scene(page, edges);
        expect(leader.emphasis.nodes).toEqual(['a']);
        expect(leader.focus).toMatchObject({ edges: ['ba', 'ab2', 'ab', 'ac'] });
        expect(caption('average-node-degree-comparison', edges)).toBe(
            'The average number of internal links per node is 3.33 in subgraph A and 0.00 in subgraph B. ' +
                'A link from a node to itself counts twice.',
        );
        expect(caption('number-of-links-a', edges)).not.toContain('%');
        expect(scene(page, [edges[0]]).emphasis.nodes).toEqual([]);
    });

    it('uses the highlighted edge in a tie and describes an undirected or only link accurately', () => {
        const tied = [{ ...links[1], weight: 2 }, links[0], links[5]];
        const page = 'link-weight-outlier-top-a';
        expect(scene(page, tied).emphasis).toEqual({ edges: ['ab'], nodes: ['a', 'b'] });
        expect(caption(page, tied)).toContain('One of the strongest links in subgraph A runs from a to b');
        expect(caption(page, tied, selection, false)).toContain('connects a and b');
        expect(caption('inter-subgraph-link-number', tied)).toBe('1 link connects subgraphs A and B.');
        expect(caption('inter-subgraph-strongest-link', tied)).toBe(
            'The only link between the subgraphs runs from f to a. Its weight is 4.',
        );
        expect(caption('inter-subgraph-strongest-link', tied, selection, false)).toContain(
            'The only link between the subgraphs connects f and a',
        );
        expect(caption('inter-subgraph-total-link-weight', tied)).toBe(
            'The only link between subgraphs A and B has a weight of 4.',
        );
    });

    it('names the two participants in group order and counts nodes when more than one pair is involved', () => {
        const page = 'inter-subgraph-involved-nodes';
        expect(caption(page, [links[5]])).toBe('a in A and f in B are the only two nodes that connect the subgraphs.');
        expect(caption(page, [links[4], { ...links[5], dest: 'b' }])).toBe(
            'The links between the subgraphs connect 1 node in A and 2 nodes in B.',
        );
    });

    it('keeps non-finite weights out of representative links, means and weight scales', () => {
        const edges = [{ ...links[0], weight: Infinity }, links[1], links[2]];
        const page = 'link-weight-outlier-top-a';
        expect(caption(page, edges)).toContain('from a to c. Its weight is 3');
        expect(scene(page, edges).emphasis.edges).toEqual(['ac']);
        expect(caption('average-link-weight-comparison', edges)).toBe(
            'The average weight of an internal link is 3.00 in subgraph A and 1.00 in subgraph B. ' +
                'Only links with known weights count.',
        );
        expect(scene('average-link-weight-comparison', edges).focus).toMatchObject({ edges: ['ac', 'de'] });
    });

    it('does not report placeholder weights when the dataset is unweighted', () => {
        const context = {
            selection,
            directed: true,
            isVistorian: false,
            hasTimeInfo: false,
            hasGeography: false,
            hasMeaningfulLinkWeights: false,
        };
        for (const page of [
            'average-link-weight-comparison',
            'inter-subgraph-total-link-weight',
            'inter-subgraph-strongest-link',
            'link-weight-outlier-top-b',
        ]) {
            const text = registeredCaption(page, nodes, links, context);
            expect(text).not.toMatch(/\d/);
        }
    });

    it('matches the two commuter selections, including a tied leader and two equal opposite links', () => {
        const choice: TourSelection = {
            kind: 'two-subgraphs',
            groups: {
                a: ['0005', '0053', '0056', '0024', '0014', '0017', '1663', '0040', '0022', '0009'],
                b: ['0267', '0279', '0307', '0308', '0313', '0317', '0327', '0342', '0351', '0355'],
            },
        };
        const text = (page: string) => caption(page, edges, choice, true, data);
        const view = standaloneView(data, edges, true);
        const emphasis = (id: string) =>
            resolveDefinition(id)!.evaluate(view, { ids: [], groups: choice.groups }).scene.emphasis;
        expect(text('number-of-links-a')).toBe(
            'Subgraph A has 49 internal links. This is 54.44% of the possible links between its nodes.',
        );
        expect(text('number-of-links-b')).toBe(
            'Subgraph B has 64 internal links. This is 71.11% of the possible links between its nodes.',
        );
        expect(text('average-node-degree-comparison')).toContain('9.80 in subgraph A and 12.80 in subgraph B');
        expect(text('average-link-weight-comparison')).toBe(
            'The average weight of an internal link is 612.24 in subgraph A and 565.63 in subgraph B.',
        );
        expect(text('most-connected-node-a')).toBe('Groningen has 9 neighbors, the most in subgraph A.');
        expect(text('most-connected-node-b')).toBe('Amersfoort has 9 neighbors, tied for the most in subgraph B.');
        expect(emphasis('most-connected-node-b').nodes).toEqual(['0307']);
        expect(text('inter-subgraph-involved-nodes')).toBe(
            'Groningen in A and Amersfoort in B are the only two nodes that connect the subgraphs.',
        );
        expect(emphasis('inter-subgraph-involved-nodes').nodes).toEqual(['0014', '0307']);
        expect(text('inter-subgraph-total-link-weight')).toContain('total weight of 200');
        expect(text('inter-subgraph-strongest-link')).toBe(
            'One of the strongest links between the subgraphs runs from Groningen to Amersfoort. Its weight is 100.',
        );
        expect(emphasis('inter-subgraph-strongest-link').edges).toEqual(['28']);
    });
});
