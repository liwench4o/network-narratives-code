import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registeredCaption } from './helpers/caption';
import { getUniqueConnectionCount } from '../src/geo-flow-util';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { pageRequest } from '../src/tour/request';
import { createTourSession } from '../src/tour/session';
import { getNodeDegree, mostConnectedFocus } from '../src/tour-metrics';
import { staticMapLayers, tourMap } from './helpers/tour-map';

const nodes: NodeItem[] = ['0060', 'b', 'c', 'd', 'e'].map((id, _nid) => ({
    id,
    _nid,
    name: id.toUpperCase(),
    lat: 52,
    lon: 4 + _nid,
}));
const incident: LinkItem[] = [
    { id: 'heavy', origin: '0060', dest: 'b', weight: 6 },
    { id: 'light', origin: '0060', dest: 'b', weight: 2 },
    { id: 'loop', origin: 'b', dest: 'b', weight: 1 },
];

beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

describe('connectivity, ego and regional evidence', () => {
    it('counts a loop as one event, two ends and no additional neighbor', () => {
        expect(registeredCaption('most-connected-node', nodes, incident, { isVistorian: true })).toMatch(
            /B .*with 3 links/,
        );
        expect(getNodeDegree(nodes, incident, 'b')).toBe(4);
        expect(getUniqueConnectionCount(incident)).toBe(2);
        expect(mostConnectedFocus(['0060', 'b'], incident).neighborCount).toBe(1);
        expect(registeredCaption('link-weight-sum-node', nodes, incident, { ids: ['b'] })).toContain(
            '9 incoming link weight and 1 outgoing link weight',
        );
    });

    it('keeps the loop inside the region and both parallel events across its boundary', () => {
        const selection: TourSelection = { kind: 'subgraph', nodeIds: ['b', 'b', 'missing'] };
        const links = [...incident, { id: 'unrelated', origin: 'c', dest: 'd', weight: 10 }];
        const show = tourMap(nodes, links);
        const inside = show('link-number-regional', selection).focus;
        const outside = show('outside-connection-regional', selection).focus;
        expect(inside?.nodeIds).toEqual(['b']);
        expect(inside?.links.map((link) => link.id)).toEqual(['loop']);
        expect(outside?.links.map((link) => link.id)).toEqual(['heavy', 'light']);
        expect(registeredCaption('outside-connection-regional', nodes, links, { ids: selection.nodeIds })).toMatch(
            /2 links .*compared to 1 link/,
        );
    });

    it('deduplicates external neighbors reached via multiple first-hop neighbors in both directions', () => {
        const links = [
            ...incident.slice(0, 2),
            { id: 'bc', origin: 'b', dest: 'c', weight: 1 },
            { id: 'ac', origin: '0060', dest: 'c', weight: 3 },
            { id: 'ad', origin: '0060', dest: 'd', weight: 5 },
            { id: 'dc', origin: 'd', dest: 'c', weight: 2 },
            { id: 'ec', origin: 'e', dest: 'c', weight: 7 },
        ];
        const slide = 'neighboring-node-neighbor';
        expect(registeredCaption(slide, nodes, links, { ids: ['b'] })).toContain('2 external neighbors');
        const { focus } = tourMap(nodes, links)(slide, { kind: 'one-node', nodeIds: ['b'] });
        expect(focus?.nodeIds.slice().sort()).toEqual(['d', 'e']);
    });
});

function weightedLinks(weights: number[]) {
    return weights.map((weight, i) => ({
        id: String(i),
        origin: nodes[i].id,
        dest: nodes[i + 1].id,
        weight,
    }));
}

function staticEvidence(slide: string, links: LinkItem[]) {
    const layers = staticMapLayers(slide, nodes, links, []);
    return (layers[layers.length - 1].props.flows as LinkItem[]).map((link) => link.id);
}

describe('weight rankings and observations', () => {
    it('keeps captions, rank eligibility and both maps on the visible events when filters change', () => {
        const links = weightedLinks([2, 9, 5, 11]).map((link, index) => ({
            ...link,
            type: index < 2 ? 'x' : 'y',
            time: new Date(index % 2 === 0 ? 10 : 20),
        }));
        const session = createTourSession(nodes, links, true);
        for (const [types, range, weight, edge, hasSecond] of [
            [[], undefined, 11, '3', true],
            [['x'], [10, 10], 2, '0', false],
            [['y'], [10, 10], 5, '2', false],
            [['x'], undefined, 9, '1', true],
        ] as const) {
            const scope = { kind: 'visible', types, range } as const;
            const visible = session.links(scope);
            expect(pageRequest('strongest-link-2', session, scope)?.canExpand()).toBe(hasSecond);
            expect(registeredCaption('strongest-link', nodes, visible)).toContain(`(${weight})`);
            expect(tourMap(nodes, visible)('strongest-link').focus?.links.map((link) => link.id)).toEqual([edge]);
            expect(staticEvidence('strongest-link', visible)).toEqual([edge]);
        }
    });

    it.each([
        ['strongest-link', '0', '0060 and B'],
        ['strongest-link-2', '2', 'C and D'],
        ['weakest-link', '1', 'B and C'],
        ['weakest-link-2', '3', 'D and E'],
    ])('keeps input order for tied observations on %s', (slide, edge, endpoints) => {
        const links = weightedLinks([9, 1, 9, 1]);
        Object.freeze(links);
        expect(registeredCaption(slide, nodes, links)).toContain(endpoints);
        expect(tourMap(nodes, links)(slide).focus?.links.map((link) => link.id)).toEqual([edge]);
        expect(staticEvidence(slide, links)).toEqual([edge]);
    });

    const median = 'median-link-weight';
    it('uses the one original middle observation for an odd median', () => {
        const links = weightedLinks([1, 9, 3]);
        expect(tourMap(nodes, links)(median).focus?.links).toEqual([links[2]]);
        expect(staticEvidence(median, links)).toEqual(['2']);
    });

    it('keeps the upper middle event and excludes both extremes for an even median', () => {
        const links = weightedLinks([1, 9, 3, 5]);
        expect(registeredCaption(median, nodes, links)).toMatch(/\b4\b/);
        const live = tourMap(nodes, links)(median).focus?.links.map((link) => link.id);
        for (const evidence of [live, staticEvidence(median, links)]) {
            expect(evidence).toContain('3');
            expect(evidence).not.toContain('0');
            expect(evidence).not.toContain('1');
        }
    });

    it('frames both observations behind the even median of 4', () => {
        const links = weightedLinks([1, 9, 3, 5]);
        const { focus } = tourMap(nodes, links)(median);
        expect(focus?.links.map((link) => link.id).sort()).toEqual(['2', '3']);
    });

    it('shows both observations behind the even median of 4 on the static map', () => {
        expect(staticEvidence(median, weightedLinks([1, 9, 3, 5])).sort()).toEqual(['2', '3']);
    });
});

it('counts unordered endpoint pairs even when IDs containing commas have equal string representations', () => {
    expect(
        getUniqueConnectionCount([
            { origin: 'a', dest: 'b,c', weight: 1 },
            { origin: 'a,b', dest: 'c', weight: 2 },
            { origin: 'b,c', dest: 'a', weight: 3 },
        ]),
    ).toBe(2);
});
