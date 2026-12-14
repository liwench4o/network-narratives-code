import { describe, expect, it } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { createTourSession } from '../src/tour/session';

const nodes = ['0060', 'b', 'alone'].map((id, _nid) => ({ id, _nid, name: id }));
const edges: LinkItem[] = [
    { id: 'heavy', origin: '0060', dest: 'b', weight: 6, type: 'x', time: new Date(10) },
    { origin: '0060', dest: 'b', weight: 2, type: 'y', time: new Date(20) },
    { id: 'loop', origin: 'b', dest: 'b', weight: 1, type: 'y' },
];
const all = { kind: 'visible', types: [] } as const;

describe('dataset-scoped tour views', () => {
    it('keeps original IDs, references, isolated nodes, parallel events and both ends of a loop', () => {
        const session = createTourSession(nodes, edges, true);
        const view = session.view(all);
        expect(view.edges).toBe(edges);
        expect(view.nodeById.get('alone')).toBe(nodes[2]);
        expect(view.incident('alone')).toEqual([]);
        expect(view.between('0060', 'b')).toEqual(['heavy', '0060->b#1']);
        expect(view.canonical('0060', 'b')).toBe('0060->b#1');
        expect(view.canonical('b', '0060')).toBeUndefined();
        expect(view.incident('b')).toEqual(['heavy', '0060->b#1', 'loop']);
        expect(view.incoming('b')).toEqual(['heavy', '0060->b#1', 'loop']);
        expect(view.outgoing('b')).toEqual(['loop']);
        const y = session.view({ ...all, types: ['y'] });
        expect(y.edgeById.get('0060->b#1')).toBe(edges[1]);
        expect(y.edgeById.has('heavy')).toBe(false);
        expect(y.canonical('0060', 'b')).toBe('0060->b#1');
    });

    it('normalizes filters and preserves a visible view across history lookups', () => {
        const session = createTourSession(nodes, edges, true);
        const view = session.view({ ...all, range: [20, 15], types: ['y', 'x'] });
        expect(view.edges).toEqual([edges[1], edges[2]]);
        expect(session.view({ kind: 'history', types: ['x'] }).edges).toEqual([edges[0]]);
        expect(session.view({ ...all, range: [15, 20], types: ['x', 'y', 'x'] })).toBe(view);
        const empty = session.view({ ...all, types: ['unknown'] });
        expect(empty).not.toBe(view);
        expect(empty.edgeById.size).toBe(0);
        expect(empty.incident('b')).toEqual([]);
        expect(session.view({ ...all, types: ['x'] }).edges).toEqual([edges[0]]);
    });

    it('honors direction and breaks ties on edge ID, without moving the source events', () => {
        const reverse = { id: 'a', origin: 'b', dest: '0060', weight: 2 };
        const links = [...edges, reverse];
        const directed = createTourSession(nodes, links, true).view(all);
        const undirected = createTourSession(nodes, links, false).view(all);
        expect(directed.canonical('0060', 'b')).toBe('0060->b#1');
        expect(undirected.between('b', '0060')).toEqual(['heavy', '0060->b#1', 'a']);
        expect(undirected.between('b', 'b')).toEqual(['loop']);
        expect(undirected.canonical('b', '0060')).toBe('0060->b#1');
        expect(undirected.canonical('0060', 'b')).toBe('0060->b#1');
        expect(links).toEqual([...edges, reverse]);
        expect(createTourSession(nodes, links, false).view(all)).not.toBe(undirected);
    });

    it('rejects duplicate identities and unknown endpoints before calculating a rank', () => {
        expect(() => createTourSession([...nodes, nodes[0]], edges, true).view(all)).toThrow(/0060/);
        expect(() => createTourSession(nodes, [...edges, { ...edges[0] }], true).view(all)).toThrow(/heavy/);
        expect(() => createTourSession(nodes, [{ ...edges[0], dest: 'missing' }], true).view(all)).toThrow(/missing/);
    });
});
