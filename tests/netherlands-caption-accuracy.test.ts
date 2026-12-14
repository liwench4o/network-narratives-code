import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import { locations as nodes, flows as links } from './helpers/commuters';
import type { TourContext, TourSelection } from '../src/interfaces';

function caption(slide: string, selection: TourSelection = { kind: 'none', nodeIds: [] }): string {
    const context: TourContext = {
        selection,
        directed: true,
        isVistorian: false,
        hasGeography: true,
        hasTimeInfo: false,
    };
    const selectedIds =
        selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
    return registeredCaption(slide, nodes, links, { ids: selectedIds, ...context });
}

describe('Netherlands Commuters caption accuracy', () => {
    it.each([
        ['node-least-incoming-link', 'Meierijstad', 'incoming', '0'],
        ['node-least-incoming-link-2', 'Schiermonnikoog', 'incoming', '100'],
        ['node-least-incoming-link-3', 'Vlieland', 'incoming', '100'],
        ['node-least-outgoing-link', 'Schiermonnikoog', 'outgoing', '0'],
        ['node-least-outgoing-link-2', 'Vlieland', 'outgoing', '0'],
        ['node-least-outgoing-link-3', 'Meierijstad', 'outgoing', '0'],
    ])('includes zero-weight municipalities and stable ties in %s', (slide, name, direction, weight) => {
        const text = caption(slide);
        expect(text.startsWith(`${name} is the node`)).toBe(true);
        expect(text).toContain(`lowest total ${direction} link weight (${weight})`);
    });

    it.each(['strongest-link-regional', 'weakest-link-regional'])(
        'explains the lack of internal links for %s in the selected island subgraph',
        (slide) => {
            expect(caption(slide, { kind: 'subgraph', nodeIds: ['0093', '0060', '0088'] })).toBe(
                'This subgraph has no internal links.',
            );
        },
    );

    it.each(['a', 'b'] as const)('explains an empty internal link set for comparison group %s', (group) => {
        const islands = ['0093', '0060', '0088'];
        const mainland = ['0074', '0080', '0086', '0090', '0059', '0737'];
        expect(
            caption(`link-weight-outlier-top-${group}`, {
                kind: 'two-subgraphs',
                groups: group === 'a' ? { a: islands, b: mainland } : { a: mainland, b: islands },
            }),
        ).toBe(`Subgraph ${group.toUpperCase()} has no internal links.`);
    });

    it.each([
        ['0060', 'Ameland', '100', '200'],
        ['0363', 'Amsterdam', '326,200', '129,100'],
    ])('keeps incoming and outgoing weight in the CSV direction for %s', (id, name, incoming, outgoing) => {
        expect(caption('link-weight-sum-node', { kind: 'one-node', nodeIds: [id] })).toBe(
            `The node (${name}) has ${incoming} incoming link weight and ${outgoing} outgoing link weight.`,
        );
    });

    it.each([
        ['0060', '74', '19.07'],
        ['0363', '111', '28.61'],
    ])(
        'includes incoming connections to a direct neighbor in the external neighbor count for %s',
        (id, count, percentage) => {
            const selection: TourSelection = { kind: 'one-node', nodeIds: [id] };
            expect(caption('neighboring-node-neighbor', selection)).toContain(`${count} external neighbors`);
            expect(caption('neighboring-node-proportion-neighbor', selection)).toContain(`${percentage}%`);
        },
    );

    it('uses directed shortest-hop distances for closeness instead of undirected distances or commuter weights', () => {
        const text = caption('highest-closeness-centrality');
        // Independently measured from CSV: Rotterdam reaches 386 other nodes in 631 total hops.
        expect(text).toContain('Rotterdam has the highest closeness centrality (0.61)');
        expect(text).toContain('directed links');
        expect(text).not.toContain('average weight');
        expect(caption('highest-closeness-centrality-2')).toContain('Amsterdam');
        expect(caption('highest-closeness-centrality-3')).toContain('Utrecht');
    });

    it.each([
        ['node-most-incoming-link', 'incoming', '326,200'],
        ['node-most-outgoing-link', 'outgoing', '129,100'],
    ])('describes %s as a total weight rather than a number of links', (slide, direction, weight) => {
        expect(caption(slide)).toContain(`total ${direction} link weight (${weight})`);
    });

    it('labels an absolute density difference as percentage points', () => {
        expect(
            caption('subgraph-density-comparison', {
                kind: 'subgraph',
                nodeIds: ['0363', '0362', '0394', '0479'],
            }),
        ).toContain('92.53 percentage points higher');
    });

    it('identifies the whole-network scope of a selected subgraph node weight rank', () => {
        const text = caption('most-connected-node-regional-link-weight-ranking', {
            kind: 'subgraph',
            nodeIds: ['0363', '0362', '0394', '0479'],
        });
        expect(text).toContain('60,600');
        expect(text).toContain('rank 23 in the entire network');
        expect(text).not.toContain('entire subgraph');
    });

    it('identifies the whole-network scope of the most connected neighbor count', () => {
        const text = caption('most-connected-node-neighbor', { kind: 'one-node', nodeIds: ['0363'] });
        expect(text).toContain('Rotterdam');
        expect(text).toContain('269 neighbors in the entire network');
    });
});
