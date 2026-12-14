import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import { LinkItem, NodeItem, TourContext } from '../src/interfaces';

const nodes: NodeItem[] = [
    ['a', 'Alpha'],
    ['b', 'Beta'],
    ['c', 'Gamma'],
    ['d', 'Delta'],
    ['e', 'Epsilon'],
    ['f', 'Zeta'],
].map(([id, name], _nid) => ({ id, name, _nid }));

const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 4 },
    { id: 'ac', origin: 'a', dest: 'c', weight: 6 },
    { id: 'de', origin: 'd', dest: 'e', weight: 8 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 10 },
    { id: 'be', origin: 'b', dest: 'e', weight: 3 },
    { id: 'ef', origin: 'e', dest: 'f', weight: 1 },
];
const possiblePathLinks: LinkItem[] = [
    { id: 'ab-p', origin: 'a', dest: 'b', weight: 9 },
    { id: 'bc-p', origin: 'b', dest: 'c', weight: 1 },
    { id: 'ad-p', origin: 'a', dest: 'd', weight: 2 },
    { id: 'dc-p', origin: 'd', dest: 'c', weight: 2 },
    { id: 'ae-p', origin: 'a', dest: 'e', weight: 1 },
    { id: 'ec-p', origin: 'e', dest: 'c', weight: 8 },
    { id: 'bd-p', origin: 'b', dest: 'd', weight: 1 },
];

const groupsContext: TourContext = {
    selection: { kind: 'two-subgraphs', groups: { a: ['a', 'b', 'c'], b: ['d', 'e'] } },
    directed: true,
    isVistorian: false,
    hasGeography: false,
    hasTimeInfo: false,
};
const pairContext: TourContext = {
    tourName: 'two-nodes-comparison',
    hasMeaningfulLinkWeights: true,
    directed: true,
    selection: { kind: 'two-nodes', nodeIds: ['a', 'e'] },
    isVistorian: false,
    hasGeography: false,
    hasTimeInfo: false,
};
const possiblePathContext: TourContext = {
    ...pairContext,
    tourName: 'possible-paths-between-two-nodes',
    selection: { kind: 'two-nodes', nodeIds: ['a', 'c'] },
};
const pathContext: TourContext = {
    tourName: 'follow-a-path',
    hasMeaningfulLinkWeights: true,
    directed: true,
    selection: { kind: 'path', nodeIds: ['a', 'b', 'e'] },
    isVistorian: false,
    hasGeography: false,
    hasTimeInfo: false,
};

function caption(slide: string, selectedIds: string[] = [], context?: TourContext, graph = links, data = nodes) {
    return registeredCaption(slide, data, graph, { ids: selectedIds, ...context });
}

describe('two-subgraphs-comparison captions', () => {
    const expected: Record<string, string> = {
        'number-of-nodes-a': 'Subgraph A contains 3 nodes.',
        'number-of-nodes-b': 'Subgraph B contains 2 nodes, 33.33% fewer than A.',
        'number-of-links-a': 'Subgraph A has 3 internal links. This is 50.00% of the possible links between its nodes.',
        'number-of-links-b': 'Subgraph B has 1 internal link. This is 50.00% of the possible links between its nodes.',
        'average-node-degree-comparison':
            'The average number of internal links per node is 2.00 in subgraph A and 1.00 in subgraph B.',
        'average-link-weight-comparison':
            'The average weight of an internal link is 4.00 in subgraph A and 8.00 in subgraph B.',
        'most-connected-node-a': 'Alpha has 2 neighbors, tied for the most in subgraph A.',
        'most-connected-node-b': 'Delta has 1 neighbor, tied for the most in subgraph B.',
        'link-weight-outlier-top-a': 'The strongest link in subgraph A runs from Alpha to Gamma. Its weight is 6.',
        'link-weight-outlier-top-b': 'The strongest link in subgraph B runs from Delta to Epsilon. Its weight is 8.',
        'inter-subgraph-link-number': '2 links connect subgraphs A and B.',
        'inter-subgraph-involved-nodes': 'The links between the subgraphs connect 2 nodes in A and 2 nodes in B.',
        'inter-subgraph-total-link-weight': 'The links between subgraphs A and B have a total weight of 13.',
        'inter-subgraph-strongest-link':
            'The strongest link between the subgraphs runs from Gamma to Delta. Its weight is 10.',
    };

    for (const [slide, value] of Object.entries(expected)) {
        it(slide, () => expect(caption(slide, [], groupsContext)).toBe(value));
    }
});

describe('two-nodes-comparison captions', () => {
    const expected: Record<string, string> = {
        'node-distance': 'Alpha is 2 links from Epsilon.',
        'direct-connection': 'There is no direct link from Alpha to Epsilon.',
        'shortest-path-summary':
            'The shortest path from Alpha to Epsilon has 3 nodes and 2 links. Its total weight is 5.',
        'shortest-path-minimum-weight':
            'The link from Alpha to Beta has the lowest weight on this path (2). The average link weight is 2.50.',
        'common-neighbors': 'Alpha and Epsilon share 1 neighbor, counting links in either direction.',
        'node-a-degree':
            'Alpha is tied for 4th place in the network with 2 links. This includes both incoming and outgoing links.',
        'node-a-ranking': 'Alpha is tied for 4th place in the network by degree.',
        'node-a-in-out-balance': 'Alpha has 0 incoming and 2 outgoing links.',
        'node-b-degree': 'Epsilon is tied for 1st place in the network with 3 links, compared with 2 for Alpha.',
        'node-b-ranking': 'Epsilon is tied for 1st place in the network by degree.',
        'node-b-in-out-balance': 'Epsilon has 2 incoming links and 1 outgoing link.',
    };

    for (const [slide, value] of Object.entries(expected)) {
        it(slide, () => expect(caption(slide, [], pairContext)).toBe(value));
    }
});

describe('possible-paths-between-two-nodes captions', () => {
    const expected: Record<string, string> = {
        'node-a-summary': 'Alpha, the starting node, is tied for 1st place in the network with 3 links.',
        'node-b-summary': 'Gamma, the destination, is tied for 1st place in the network with 3 links.',
        'node-distance': 'Alpha is 2 links from Gamma.',
        'direct-connection': 'There is no direct link from Alpha to Gamma.',
        'shortest-path-count': 'There are 3 shortest paths from Alpha to Gamma. Each uses 2 links.',
        'shortest-path-summary':
            'One of the shortest paths goes through Delta. It has 3 nodes and 2 links. Each link has a weight of 2, for a total of 4.',
        'alternative-path-1':
            'The path through Epsilon also uses 2 links, so it is just as short. Its total weight is 9. The lowest link weight is 1. Select More about to see two other paths.',
        'alternative-path-2':
            'The path through Beta also uses 2 links, so it is just as short. Its total weight is 10. The lowest link weight is 1.',
        'alternative-path-3':
            'The path through Beta and Delta uses 3 links, 1 more than the shortest path. Its total weight is 12. The lowest link weight is 1.',
    };

    for (const [slide, value] of Object.entries(expected)) {
        it(slide, () => expect(caption(slide, [], possiblePathContext, possiblePathLinks)).toBe(value));
    }
});

describe('follow-a-path captions', () => {
    const expected: Record<string, string> = {
        'path-node-count': 'The path from Alpha to Epsilon contains 3 nodes and 2 links.',
        'path-strongest-link': 'The strongest link on the path runs from Beta to Epsilon. Its weight is 3.',
        'path-weakest-link': 'The weakest link on the path runs from Alpha to Beta. Its weight is 2.',
        'path-average-weight-comparison':
            'The average link weight is 2.50 on this path and 4.86 across the network. The path average is 48.53% lower.',
        'path-node-a-name': 'The path starts at Alpha.',
        'path-node-a-degree': 'Alpha is the first stop and has 2 links across the network.',
        'path-node-a-outside-neighbors': 'Alpha has 1 neighbor outside this path.',
        'path-node-a-next-link': 'The next link goes from Alpha to Beta. Its weight is 2.',
        'path-node-b-name': 'Beta is stop 2 of 3.',
        'path-node-b-degree': 'Beta is stop 2 of 3 and has 3 links across the network.',
        'path-node-b-outside-neighbors': 'Beta has 1 neighbor outside this path.',
        'path-node-b-next-link': 'The next link goes from Beta to Epsilon. Its weight is 3.',
    };

    for (const [slide, value] of Object.entries(expected)) {
        it(slide, () => expect(caption(slide, [], pathContext)).toBe(value));
    }
});

describe('extended path positions and unavailable selections', () => {
    it('describes path positions at index two and the final node', () => {
        expect(caption('path-node-2-name', [], pathContext)).toBe('Epsilon is stop 3 of 3.');
        expect(caption('path-node-2-degree', [], pathContext)).toBe(
            'Epsilon is the last stop and has 3 links across the network.',
        );
        expect(caption('path-node-2-outside-neighbors', [], pathContext)).toBe(
            'Epsilon has 2 neighbors outside this path.',
        );
        expect(caption('path-node-2-next-link', [], pathContext)).toBe('This is the final node in the selected path.');
        expect(caption('path-node-3-name', [], pathContext)).toBe('Select more connected nodes to continue this path.');
    });

    it('reports disconnected pair paths without fabricated distances or weights', () => {
        const disconnected: NodeItem[] = nodes.slice(0, 3);
        const disconnectedLinks: LinkItem[] = [{ origin: 'a', dest: 'b', weight: 2 }];
        const context: TourContext = {
            ...pairContext,
            directed: false,
            selection: { kind: 'two-nodes', nodeIds: ['a', 'c'] },
        };
        expect(caption('node-distance', [], context, disconnectedLinks, disconnected)).toBe(
            'No path connects Alpha and Gamma.',
        );
        expect(caption('shortest-path-summary', [], context, disconnectedLinks, disconnected)).toBe(
            'No path connects Alpha and Gamma.',
        );
        expect(caption('shortest-path-count', [], context, disconnectedLinks, disconnected)).toBe(
            'No path connects Alpha and Gamma.',
        );
        expect(caption('alternative-path-1', [], context, disconnectedLinks, disconnected)).toBe(
            'No additional path exists between the selected nodes.',
        );
    });

    it('reports zero size without inventing density, a mean weight or a strongest link', () => {
        const context: TourContext = {
            ...groupsContext,
            selection: { kind: 'two-subgraphs', groups: { a: [], b: [] } },
        };
        expect(caption('number-of-nodes-a', [], context, [], [])).toBe('Subgraph A contains 0 nodes.');
        expect(caption('number-of-links-a', [], context, [], [])).toBe('Subgraph A has no internal links.');
        expect(caption('average-link-weight-comparison', [], context, [], [])).toBe(
            'Both subgraphs need weighted internal links to compare average weights.',
        );
        expect(caption('inter-subgraph-strongest-link', [], context, [], [])).toBe(
            'No links connect subgraphs A and B.',
        );
    });

    it('normalizes non-finite and negative weights in aggregate captions', () => {
        const weighted = [
            { origin: 'a', dest: 'b', weight: -2 },
            { origin: 'b', dest: 'c', weight: Number.NaN },
            { origin: 'c', dest: 'd', weight: '5' as unknown as number },
            { origin: 'c', dest: 'd', weight: Number.POSITIVE_INFINITY },
        ];
        const context: TourContext = {
            ...groupsContext,
            selection: { kind: 'two-subgraphs', groups: { a: ['a', 'b', 'c'], b: ['d'] } },
        };
        expect(caption('inter-subgraph-total-link-weight', [], context, weighted, nodes)).toBe(
            'For the links between subgraphs A and B, the known weights add up to 5.',
        );
    });

    it('does not claim a dynamic next link when consecutive nodes are disconnected', () => {
        const context: TourContext = { ...pathContext, selection: { kind: 'path', nodeIds: ['a', 'c'] } };
        expect(caption('path-node-0-next-link', [], context, [{ origin: 'a', dest: 'b', weight: 2 }], nodes)).toBe(
            'No link connects Alpha to Gamma.',
        );
    });

    it('uses directed canonical adjacency for the a/b next-link slides and reports a final node', () => {
        const directedContext: TourContext = { ...pathContext, directed: true };
        const reverseOnly = [{ origin: 'b', dest: 'a', weight: 2 }];
        expect(caption('path-node-a-next-link', [], directedContext, reverseOnly)).toBe(
            'No link connects Alpha to Beta.',
        );
        expect(
            caption(
                'path-node-b-next-link',
                [],
                { ...directedContext, selection: { kind: 'path', nodeIds: ['a', 'b'] } },
                reverseOnly,
            ),
        ).toBe('This is the final node in the selected path.');
    });

    it('explains unknown and overlapping two-subgraph selections before computing metrics', () => {
        const invalid: TourContext = {
            ...groupsContext,
            selection: { kind: 'two-subgraphs', groups: { a: ['a', 'missing'], b: ['a', 'b'] } },
        };
        const text = caption('number-of-nodes-a', [], invalid);
        expect(text).toContain('unknown');
        expect(text).toContain('overlap');
    });

    it('uses a deterministic node-id tie break for subgraph most-connected captions', () => {
        const tieNodes = [nodes[1], nodes[0], nodes[2]];
        const tieLinks = [
            { origin: 'a', dest: 'b', weight: 1 },
            { origin: 'a', dest: 'c', weight: 1 },
            { origin: 'b', dest: 'c', weight: 1 },
        ];
        const tieContext: TourContext = {
            ...groupsContext,
            selection: { kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c'] } },
        };
        expect(caption('most-connected-node-a', [], tieContext, tieLinks, tieNodes)).toBe(
            'Alpha has 1 neighbor, tied for the most in subgraph A.',
        );
    });
});
