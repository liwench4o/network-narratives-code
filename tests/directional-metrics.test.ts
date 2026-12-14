import { describe, expect, it } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { directionalTotals } from '../src/tour-metrics';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';

const links: LinkItem[] = [
    { _lid: 0, id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { _lid: 1, id: 'ba', origin: 'b', dest: 'a', weight: 2 },
];
const nodes = ['a', 'b'].map((id, _nid) => ({ id, _nid, name: id }));
const view = standaloneView(nodes, links, true);

describe('directional tour metrics', () => {
    it('ranks incoming link totals by destination', () => {
        expect([...directionalTotals(['a', 'b'], links, 'dest')]).toEqual([
            ['a', 2],
            ['b', 1],
        ]);
        expect(resolveDefinition('node-most-incoming-link')!.evaluate(view).scene.emphasis.nodes).toEqual(['a']);
        expect(resolveDefinition('node-most-incoming-link-2')!.evaluate(view).scene.emphasis.nodes).toEqual(['b']);
    });

    it('ranks outgoing link totals by origin', () => {
        expect([...directionalTotals(['a', 'b'], links, 'origin')]).toEqual([
            ['a', 1],
            ['b', 2],
        ]);
        expect(resolveDefinition('node-most-outgoing-link')!.evaluate(view).scene.emphasis.nodes).toEqual(['b']);
        expect(resolveDefinition('node-most-outgoing-link-2')!.evaluate(view).scene.emphasis.nodes).toEqual(['a']);
    });

    it('adds parallel rows and preserves both IDs as evidence in either direction', () => {
        const parallel = [...links, { _lid: 2, id: 'ab2', origin: 'a', dest: 'b', weight: 3 }];
        const graph = standaloneView(nodes, parallel, true);
        expect(directionalTotals(['a', 'b'], parallel, 'origin').get('a')).toBe(4);
        expect(directionalTotals(['a', 'b'], parallel, 'dest').get('b')).toBe(4);
        for (const direction of ['incoming', 'outgoing']) {
            const page = resolveDefinition(`node-most-${direction}-link`)!.evaluate(graph);
            expect(page.scene.focus).toMatchObject({ edges: ['ab', 'ab2'] });
            expect(page.caption).toContain('weight (4)');
        }
    });

    it('breaks high ties by first measured edge and low ties by node order, including isolated nodes', () => {
        const tied = [
            { id: 'b-c', origin: 'b', dest: 'c', weight: 1 },
            { id: 'a-c', origin: 'a', dest: 'c', weight: 1 },
        ];
        const ids = ['c', 'b', 'a', 'isolated'];
        expect([...directionalTotals(ids, tied, 'origin')]).toEqual([
            ['c', 0],
            ['b', 1],
            ['a', 1],
            ['isolated', 0],
        ]);
        const domain = ids.map((id, _nid) => ({ id, _nid, name: id }));
        const graph = standaloneView(domain, tied, true);
        const page = (id: string) => resolveDefinition(id)!.evaluate(graph);
        expect(page('node-most-outgoing-link').scene.emphasis.nodes).toEqual(['b']);
        expect(page('node-most-outgoing-link-2').scene.emphasis.nodes).toEqual(['a']);
        expect(page('node-most-outgoing-link-3').kind).toBe('unavailable');
        expect(page('node-least-outgoing-link').scene.emphasis.nodes).toEqual(['c']);
        expect(page('node-least-outgoing-link-2').scene.emphasis.nodes).toEqual(['isolated']);
        const reversed = standaloneView(domain, [...tied].reverse(), true);
        expect(resolveDefinition('node-most-outgoing-link')!.evaluate(reversed).scene.emphasis.nodes).toEqual(['a']);
        const reversedNodes = standaloneView([...domain].reverse(), tied, true);
        expect(resolveDefinition('node-least-outgoing-link')!.evaluate(reversedNodes).scene.emphasis.nodes).toEqual([
            'isolated',
        ]);
    });

    it('counts a self-loop once in each direction and sanitizes invalid weights', () => {
        const edgeCases = [
            { id: 'aa', origin: 'a', dest: 'a', weight: 4 },
            { id: 'ab', origin: 'a', dest: 'b', weight: '2.5' },
            { id: 'bad', origin: 'b', dest: 'a', weight: Number.NaN },
            { id: 'inf', origin: 'b', dest: 'b', weight: Number.POSITIVE_INFINITY },
            { id: 'empty', origin: 'a', dest: 'b', weight: '' },
        ] as LinkItem[];
        expect([...directionalTotals(['a', 'b'], edgeCases, 'dest')]).toEqual([
            ['a', 4],
            ['b', 2.5],
        ]);
        expect([...directionalTotals(['a', 'b'], edgeCases, 'origin')]).toEqual([
            ['a', 6.5],
            ['b', 0],
        ]);
    });

    it('deduplicates duplicate node IDs while preserving the supplied node domain', () => {
        expect([...directionalTotals(['a', 'a', 'b'], links, 'dest')]).toEqual([
            ['a', 2],
            ['b', 1],
        ]);
    });
});
