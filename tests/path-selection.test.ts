import { describe, expect, it } from 'vitest';
import { LinkItem, NodeItem } from '../src/interfaces';
import { appendPathNode, getPathCandidates, reconcilePathSelection, truncatePath } from '../src/path-selection';

const nodes: NodeItem[] = [
    { _nid: 0, id: 'a', name: 'Alpha' },
    { _nid: 1, id: 'b', name: 'Beta' },
    { _nid: 2, id: 'c', name: 'Gamma' },
    { _nid: 3, id: 'd', name: 'Delta' },
];

const links: LinkItem[] = [
    { id: 'a-b-heavy', origin: 'a', dest: 'b', weight: 8 },
    { id: 'a-b-light', origin: 'a', dest: 'b', weight: 2 },
    { id: 'c-a', origin: 'c', dest: 'a', weight: 3 },
    { id: 'a-d', origin: 'a', dest: 'd', weight: 4 },
];

describe('path selection controls', () => {
    it('returns deterministic canonical candidates for a directed endpoint', () => {
        expect(getPathCandidates(['a'], nodes, links, true)).toEqual([
            { nodeId: 'b', label: 'Beta', direction: 'outgoing', linkId: 'a-b-light', weight: 2 },
            { nodeId: 'd', label: 'Delta', direction: 'outgoing', linkId: 'a-d', weight: 4 },
        ]);
    });

    it('includes incoming and outgoing candidates for an undirected path', () => {
        expect(getPathCandidates(['a'], nodes, links, false).map((candidate) => candidate.nodeId)).toEqual([
            'b',
            'd',
            'c',
        ]);
    });

    it('accepts only a direct unused candidate and reports invalid clicks', () => {
        expect(appendPathNode(['a'], 'b', links, true)).toEqual({ accepted: true, nodeIds: ['a', 'b'] });
        expect(appendPathNode(['a'], 'c', links, true)).toMatchObject({ accepted: false, nodeIds: ['a'] });
        expect(appendPathNode(['a', 'b'], 'a', links, true)).toMatchObject({ accepted: false, nodeIds: ['a', 'b'] });
    });

    it('truncates an existing path to an earlier selected node', () => {
        expect(truncatePath(['a', 'b', 'c'], 'b')).toEqual(['a', 'b']);
        expect(truncatePath(['a', 'b', 'c'], 'x')).toEqual(['a', 'b', 'c']);
    });

    it('rejects rectangle-style multi-selection and restores the last valid path', () => {
        expect(reconcilePathSelection(['a', 'b'], ['a', 'b', 'c', 'd'], links, true)).toEqual({
            accepted: false,
            nodeIds: ['a', 'b'],
            reason: 'multiple-selection',
        });
    });

    it('interprets removal of an existing node as truncation', () => {
        expect(reconcilePathSelection(['a', 'b', 'c'], ['a', 'c'], links, true)).toEqual({
            accepted: true,
            nodeIds: ['a', 'b'],
        });
    });
});
