import { describe, expect, it } from 'vitest';
import { createPathSelection, createTwoSubgraphSelection, validateSelection } from '../src/tour-selection';
import { LinkItem, TourSelection } from '../src/interfaces';

const links: LinkItem[] = [
    { origin: 'a', dest: 'b', weight: 1, id: 'ab' },
    { origin: 'b', dest: 'c', weight: 2, id: 'bc' },
];

describe('tour selection validation', () => {
    it('accepts a valid ordered path', () => {
        const selection = createPathSelection(['a', 'b', 'c'], links);
        expect(selection).toEqual({ kind: 'path', nodeIds: ['a', 'b', 'c'] });
        expect(validateSelection('path', selection)).toBeUndefined();
    });

    it('rejects duplicate IDs and incomplete paths', () => {
        const duplicate: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'a'] };
        expect(validateSelection('two-nodes', duplicate)).toMatch(/different|duplicate/i);
        expect(() => createPathSelection(['a', 'c'], links)).toThrow(/consecutive|link/i);
        expect(() => createPathSelection(['a', 'b', 'a'], links)).toThrow(/different|duplicate/i);
    });

    it('rejects overlapping or empty subgraph groups', () => {
        const overlap: TourSelection = {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['b', 'c'] },
        };
        expect(validateSelection('two-subgraphs', overlap)).toMatch(/overlap/i);
        expect(() => createTwoSubgraphSelection([], ['c'])).toThrow(/empty|at least/i);
    });

    it('uses the dataset direction when validating ordered path selections', () => {
        expect(() =>
            createPathSelection(['a', 'b'], [{ origin: 'b', dest: 'a', weight: 1 }], { directed: true }),
        ).toThrow(/path must follow/i);
        expect(createPathSelection(['a', 'b'], [{ origin: 'b', dest: 'a', weight: 1 }], { directed: false })).toEqual({
            kind: 'path',
            nodeIds: ['a', 'b'],
        });
    });
});
