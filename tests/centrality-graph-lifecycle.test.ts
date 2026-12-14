import { describe, expect, it } from 'vitest';
import { buildCentralityGraph } from '../src/vistorian/centrality-graph';

describe('centrality graph lifecycle', () => {
    it('creates an isolated graph for every dataset/time window', () => {
        const first = buildCentralityGraph([
            { origin: 'alpha', dest: 'beta', weight: 1 },
            { origin: 'beta', dest: 'gamma', weight: 1 },
        ]);
        const second = buildCentralityGraph([{ origin: 'sparse-17', dest: 'node-x', weight: 1 }]);

        expect(first.getNodesCount()).toBe(3);
        expect(first.getLinksCount()).toBe(2);
        expect(second.getNodesCount()).toBe(2);
        expect(second.getLinksCount()).toBe(1);
        expect(second.getNode('alpha')).toBeUndefined();
        expect(first.getNode('sparse-17')).toBeUndefined();
    });

    it('retains repeated events as separate input links', () => {
        const graph = buildCentralityGraph([
            { origin: 'sender', dest: 'receiver', weight: 1 },
            { origin: 'sender', dest: 'receiver', weight: 1 },
        ]);

        expect(graph.getNodesCount()).toBe(2);
        expect(graph.getLinksCount()).toBe(2);
        expect(graph.getLink('sender', 'receiver')).toBeTruthy();
    });
});
