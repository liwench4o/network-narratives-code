import { describe, expect, it } from 'vitest';
import { getCrossSubgraphLinks, getNodeDegree, getSubgraphStats } from '../src/tour-metrics';
import { LinkItem, NodeItem } from '../src/interfaces';

const nodes: NodeItem[] = [
    { _nid: 0, id: 'a', name: 'A' },
    { _nid: 1, id: 'b', name: 'B' },
    { _nid: 2, id: 'c', name: 'C' },
    { _nid: 3, id: 'd', name: 'D' },
];
const links: LinkItem[] = [
    { origin: 'a', dest: 'b', weight: 2, id: 'ab' },
    { origin: 'b', dest: 'a', weight: 1, id: 'ba' },
    { origin: 'c', dest: 'd', weight: 3, id: 'cd' },
    { origin: 'b', dest: 'c', weight: 4, id: 'bc' },
];

describe('tour graph metrics', () => {
    it('returns zero density for empty and one-node subgraphs', () => {
        expect(getSubgraphStats(nodes, links, [], false)).toMatchObject({
            nodeCount: 0,
            linkCount: 0,
            density: 0,
            averageDegree: 0,
        });
        expect(getSubgraphStats(nodes, links, ['a'], false)).toMatchObject({
            nodeCount: 1,
            linkCount: 0,
            density: 0,
            averageDegree: 0,
        });
    });

    it('uses the existing directed and undirected density conventions', () => {
        const flowMap = getSubgraphStats(nodes, links, ['a', 'b'], false);
        expect(flowMap).toMatchObject({ nodeCount: 2, linkCount: 2, density: 1 });
        const vistorian = getSubgraphStats(nodes, links, ['a', 'b'], true);
        expect(vistorian).toMatchObject({ nodeCount: 2, linkCount: 2, density: 2 });
    });

    it('computes cross-group links and node degree', () => {
        const cross = getCrossSubgraphLinks(links, ['a', 'b'], ['c', 'd']);
        expect(cross.map((link) => link.id)).toEqual(['bc']);
        expect(getNodeDegree(nodes, links, 'b')).toBe(3);
        expect(getNodeDegree(nodes, links, 'd')).toBe(1);
    });

    it('deduplicates repeated selections and drops unknown or isolated IDs', () => {
        expect(getSubgraphStats(nodes, links, ['a', 'a', 'missing', 'isolated'], false)).toMatchObject({
            nodeCount: 1,
            linkCount: 0,
            density: 0,
            averageDegree: 0,
        });
        expect(getSubgraphStats(nodes, links, ['a', 'b', 'a'], false).linkCount).toBe(2);
    });

    it('counts self-loops as two incident ends and sanitizes non-finite weights', () => {
        const edgeCases = [
            { id: 'aa', origin: 'a', dest: 'a', weight: 'not-a-number' },
            { id: 'bb', origin: 'b', dest: 'b', weight: Number.POSITIVE_INFINITY },
            { id: 'ab-invalid', origin: 'a', dest: 'b', weight: Number.NaN },
        ] as unknown as LinkItem[];
        expect(getNodeDegree(nodes, edgeCases, 'a')).toBe(3);
        expect(getNodeDegree(nodes, edgeCases, 'missing')).toBe(0);
        expect(getSubgraphStats(nodes, edgeCases, ['a', 'b'], false)).toMatchObject({
            linkCount: 3,
            totalLinkWeight: 0,
            averageLinkWeight: 0,
        });
    });

    it('preserves parallel links in link count and cross-group reporting', () => {
        const parallel = [...links, { id: 'bc-2', origin: 'b', dest: 'c', weight: 1 }];
        expect(getSubgraphStats(nodes, parallel, ['a', 'b', 'c'], false).linkCount).toBe(4);
        expect(getCrossSubgraphLinks(parallel, ['a', 'b'], ['c', 'd']).map((link) => link.id)).toEqual(['bc', 'bc-2']);
    });
});
