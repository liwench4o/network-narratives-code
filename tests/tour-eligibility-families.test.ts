import { describe, expect, it } from 'vitest';
import { resolveDefinition } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id.toUpperCase() }));
const session = createTourSession(
    nodes,
    [
        { id: 'ab', origin: 'a', dest: 'b', type: 'x', weight: 2 },
        { id: 'ba', origin: 'b', dest: 'a', type: 'x', weight: -2 },
        { id: 'ca', origin: 'c', dest: 'a', type: 'y', weight: 3 },
    ],
    true,
);
const full = session.view({ kind: 'visible', types: [] });
const filtered = session.view({ kind: 'visible', types: ['x'] });

describe('page eligibility and evidence in the current view', () => {
    it('keeps the main explanation for an isolated node without suggesting a neighbor ranking', () => {
        const entry = resolveDefinition('most-connected-node-neighbor')!;
        const query = { ids: ['c'], tourName: 'ego-network-analysis' };
        expect(entry.eligible(full, query)).toBe(true);
        expect(entry.eligible(filtered, query)).toBe(false);
        expect(entry.evaluate(filtered, query)).toMatchObject({
            kind: 'ready',
            caption: expect.stringContaining('no direct neighbors'),
            scene: { emphasis: { nodes: ['c'] } },
        });
    });

    it.each(['largest-link-neighbor', 'smallest-link-neighbor'])(
        'withdraws the first rank of %s when filtering isolates the selected node',
        (id) => {
            const entry = resolveDefinition(id)!;
            const query = { ids: ['c'] };
            expect(entry.eligible(full, query)).toBe(true);
            expect(entry.evaluate(full, query).kind).toBe('ready');
            expect(entry.evaluate(filtered, query)).toMatchObject({ kind: 'unavailable', scene: { focus: 'neutral' } });
            expect(entry.eligible(filtered, query)).toBe(false);
        },
    );

    it('withdraws the weight proportion when visible weights cancel, even with incident edges', () => {
        const entry = resolveDefinition('neighboring-link-weight-proportion')!;
        const query = { ids: ['a'] };
        expect(entry.eligible(full, query)).toBe(true);
        expect(entry.evaluate(full, query).kind).toBe('ready');
        expect(entry.evaluate(filtered, query).kind).toBe('unavailable');
        expect(entry.eligible(filtered, query)).toBe(false);
    });

    it('rejects a three-node selection for a custom pair page without silently comparing the first two', () => {
        const entry = resolveDefinition('node-a-degree')!;
        const query = { ids: ['a', 'b', 'c'], tourName: 'custom' };
        expect(entry.eligible(full, query)).toBe(false);
        expect(entry.evaluate(full, query)).toMatchObject({ kind: 'unavailable', scene: { focus: 'neutral' } });
    });

    it('keeps a one-endpoint preview while the user is choosing the other endpoint', () => {
        const entry = resolveDefinition('pair-selection')!;
        const query = { ids: ['a'] };
        expect(entry.eligible(full, query)).toBe(true);
        expect(entry.evaluate(full, query)).toMatchObject({
            kind: 'ready',
            scene: { focus: { nodes: ['a'], edges: [] } },
        });
    });

    it('allows zero common neighbors in the comparison but omits the empty detail from the routes tour', () => {
        const entry = resolveDefinition('common-neighbors')!;
        const query = { ids: ['a', 'b'], tourName: 'two-nodes-comparison' };
        expect(entry.eligible(filtered, query)).toBe(true);
        expect(entry.evaluate(filtered, query)).toMatchObject({
            kind: 'ready',
            caption: expect.stringContaining('no common neighbors'),
        });
        expect(entry.eligible(filtered, { ...query, tourName: 'possible-paths-between-two-nodes' })).toBe(false);
    });

    it.each([
        ['strongest-link-regional', 'no internal links'],
        ['weakest-link-outside', 'no external links'],
    ])('keeps an explicit empty result on the main subgraph page %s', (id, message) => {
        const query = { ids: ['c', 'd'], tourName: 'subgraph-overview' };
        const entry = resolveDefinition(id)!;
        expect(entry.evaluate(filtered, query)).toMatchObject({
            kind: 'ready',
            caption: expect.stringContaining(message),
            scene: { emphasis: { edges: [] } },
        });
    });
});
