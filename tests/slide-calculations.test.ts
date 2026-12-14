import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import { LinkItem, NodeItem } from '../src/interfaces';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ _nid, id, name: id.toUpperCase() }));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 4 },
];

describe('slide calculation contracts', () => {
    it.each([false, true])('uses the same density convention at every scope (Vistorian=%s)', (isVistorian) => {
        const whole = isVistorian ? '33.33 events per 100 node pairs' : '16.67%';
        const regional = isVistorian ? '100.00 events per 100 node pairs' : '50.00%';
        expect(registeredCaption('network-density', nodes, links, { isVistorian })).toContain(whole);
        expect(registeredCaption('subgraph-density', nodes, links, { ids: ['a', 'b'], isVistorian })).toContain(
            regional,
        );
        expect(registeredCaption('subgraph-density-comparison', nodes, links, { ids: ['a', 'b'], isVistorian })).toBe(
            isVistorian
                ? 'The subgraph has 66.67 more events per 100 node pairs than the whole network.'
                : 'This is 33.33 percentage points higher than the link density of the entire network.',
        );
    });

    it.each(['network-density', 'subgraph-density', 'average-degree-centrality', 'average-link-weight'])(
        'returns a finite zero for %s on an empty graph',
        (slide) => {
            expect(registeredCaption(slide, [], [])).toMatch(/0\.00|0\./);
        },
    );

    it('normalizes a subgraph selection before counting nodes and density', () => {
        const selected = ['a', 'a', 'missing', 'b'];
        expect(registeredCaption('node-number-regional', nodes, links, { ids: selected })).toContain('2 nodes');
        expect(registeredCaption('subgraph-density', nodes, links, { ids: selected })).toContain('50.00%');
    });

    it('does not divide empty regional counts by zero', () => {
        for (const slide of ['node-number-regional', 'link-number-regional']) {
            expect(registeredCaption(slide, [], [])).toContain('0.00%');
        }
    });

    it('uses total incident degree including both ends of every link', () => {
        expect(registeredCaption('average-degree-centrality', nodes, links)).toContain('1.00');
    });

    it.each([
        [[7], '7'],
        [[1, 9, 3], '3'],
        [[1, 9, 3, 5], '4'],
    ])('computes the median of %j', (weights, expected) => {
        const sample = weights.map((weight) => ({ origin: 'a', dest: 'b', weight }));
        expect(registeredCaption('median-link-weight', nodes, sample)).toBe(
            `The median link weight of all the flow is ${expected}.`,
        );
    });

    it('reports unavailable weights for an empty median', () => {
        expect(registeredCaption('median-link-weight', nodes, [])).toBe('No link weights are available.');
    });

    it.each(['median-link-weight', 'strongest-link', 'weakest-link'])('%s preserves input link order', (slide) => {
        const sample = [links[1], { origin: 'c', dest: 'd', weight: 9 }, links[0]];
        const before = [...sample];
        registeredCaption(slide, nodes, sample);
        expect(sample).toEqual(before);
    });

    it('resolves next-link weights with the same undirected and parallel-edge policy as the path', () => {
        const sample = [links[0], { origin: 'c', dest: 'b', weight: 8 }, { origin: 'c', dest: 'b', weight: 3 }];
        expect(
            registeredCaption('path-node-b-next-link', nodes, sample, { ids: ['a', 'b', 'c'], legacyPath: true }),
        ).toBe('The next path link has weight 3.');
        expect(
            registeredCaption('path-node-b-next-link', nodes, sample, {
                ids: ['a', 'b', 'c'],
                isVistorian: true,
                legacyPath: true,
            }),
        ).toBe('No next link connects these path nodes.');
    });

    it.each([false, true])('handles unavailable closeness ranks (Vistorian=%s)', (isVistorian) => {
        expect(registeredCaption('highest-closeness-centrality', nodes, [], { isVistorian })).toBe(
            'No node is available at this closeness centrality rank.',
        );
        expect(
            registeredCaption('highest-closeness-centrality-3', nodes.slice(0, 2), [links[0]], { isVistorian }),
        ).toBe('No node is available at this closeness centrality rank.');
    });

    it('uses directed closeness in the Vistorian caption', () => {
        const incomingStar = [
            { origin: 'b', dest: 'a', weight: 1 },
            { origin: 'c', dest: 'a', weight: 1 },
        ];
        expect(registeredCaption('highest-closeness-centrality', nodes, incomingStar, { isVistorian: true })).toContain(
            'B has the highest closeness centrality (1.00)',
        );
    });
});
