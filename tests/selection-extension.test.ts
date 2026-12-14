import { describe, expect, it } from 'vitest';
import type { LinkItem, NodeItem } from '../src/interfaces';
import { pageRequest } from '../src/tour/request';
import { standaloneSession } from '../src/tour/resolve-page';
import { createTourPages } from '../src/tour-page-visibility';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { tourCatalog } from '../src/tour-catalog';
import { flows, locations } from './helpers/commuters';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id, _nid }));
const edge = (origin: string, dest: string): LinkItem => ({ origin, dest, weight: 1 });
const visible = { kind: 'visible', types: [] } as const;

function extensions(links: LinkItem[], ids: string[] = [], source: NodeItem[] = nodes) {
    const session = standaloneSession(source, links, true);
    return (id: string) => pageRequest(id, session, visible, { ids })!.canExpand();
}

describe('selection-dependent rank extensions', () => {
    it('checks unnumbered overall extensions even when no observations are visible', () => {
        const eligible = extensions([]);
        for (const id of [
            'node-least-incoming-link',
            'least-connected-node',
            'median-link-weight',
            'largest-cluster',
        ]) {
            expect(eligible(id), id).toBe(false);
        }
        expect(eligible('average-degree-centrality')).toBe(true);
    });

    it('checks incident links separately from distinct neighboring nodes', () => {
        const eligible = extensions(
            [edge('a', 'b'), edge('b', 'a'), edge('a', 'b'), edge('c', 'a'), edge('c', 'd')],
            ['a'],
        );
        expect(eligible('largest-link-neighbor-3')).toBe(true);
        expect(eligible('smallest-link-neighbor-3')).toBe(true);
        expect(eligible('most-connected-node-neighbor-2')).toBe(true);
        expect(eligible('most-connected-node-neighbor-3')).toBe(false);
    });

    it('counts valid selected nodes, internal links and crossing links independently', () => {
        const links = [edge('a', 'a'), edge('b', 'a'), edge('a', 'b'), edge('d', 'a'), edge('b', 'c'), edge('c', 'd')];
        const session = standaloneSession(nodes, links, true);
        // Region facts normalize duplicates and stale IDs. An actual extension must have a valid selection.
        const query = { ids: ['a', 'a', 'b', 'missing'] };
        const eligible = (id: string) => pageRequest(id, session, visible, query)!.eligible();
        expect(eligible('most-connected-node-regional-2')).toBe(true);
        expect(eligible('least-connected-node-regional-3')).toBe(false);
        expect(eligible('strongest-link-regional-3')).toBe(true);
        expect(eligible('weakest-link-outside-2')).toBe(true);
        expect(eligible('strongest-link-outside-3')).toBe(false);
        expect(pageRequest('strongest-link-regional-3', session, visible, query)?.canExpand()).toBe(false);
        expect(extensions(links, ['a', 'b'])('strongest-link-regional-3')).toBe(true);
    });

    it('limits global rankings to the entities their caption actually ranks', () => {
        const eligible = extensions([edge('a', 'b'), edge('a', 'b')]);
        expect(eligible('strongest-link-2')).toBe(true);
        expect(eligible('weakest-link-3')).toBe(false);
        expect(eligible('most-connected-node-3')).toBe(true);
        expect(eligible('node-most-incoming-link-2')).toBe(false);
        expect(eligible('node-most-outgoing-link-2')).toBe(false);
        expect(eligible('node-least-incoming-link-3')).toBe(true);
        expect(eligible('highest-closeness-centrality-2')).toBe(true);
        expect(eligible('highest-closeness-centrality-3')).toBe(false);
        expect(extensions([])('highest-closeness-centrality')).toBe(false);
        expect(eligible('highest-betweenness-centrality-3')).toBe(false);
        expect(extensions([], [], nodes.slice(0, 2))('most-connected-node-cluster-3')).toBe(false);
    });

    it('keeps the ego outline permissive without reading rows, then checks evidence for each detail', () => {
        const untouched = {
            get: () => {
                throw new Error('unexpected graph access');
            },
        };
        const ego = tourCatalog.find(({ name }) => name === 'ego-network-analysis')!;
        const { eligible } = createTourPages(ego, {
            selection: { kind: 'one-node', nodeIds: ['a'] },
            nodes: new Proxy(nodes, untouched),
            links: new Proxy([], untouched),
            capabilities: analyzeDatasetCapabilities({ directed: true }, nodes, []),
        });
        const canExpand = extensions([], ['a']);
        for (const id of [
            'strongest-link-regional-2',
            'smallest-link-neighbor',
            'largest-cluster-3',
            'alternative-path-2',
        ]) {
            expect(eligible(id)).toBe(true);
            expect(canExpand(id)).toBe(false);
        }
    });

    it('offers only the two alternatives to the direct route and rejects an incomplete pair', () => {
        const links = [edge('a', 'd'), edge('a', 'b'), edge('b', 'd'), edge('a', 'c'), edge('c', 'd')];
        const eligible = extensions(links, ['a', 'd']);
        expect(eligible('alternative-path-2')).toBe(true);
        expect(eligible('alternative-path-3')).toBe(false);
        expect(extensions(links, ['a'])('alternative-path-2')).toBe(false);
    });

    it('skips missing ranks for Schiermonnikoog and the Bedum–Groningen subgraph', () => {
        const ego = extensions(flows, ['0088'], locations);
        expect(ego('smallest-link-neighbor-2')).toBe(false);
        expect(ego('largest-link-neighbor-3')).toBe(false);
        const region = extensions(flows, ['0005', '0014'], locations);
        expect(region('strongest-link-regional-2')).toBe(true);
        expect(region('weakest-link-regional-3')).toBe(false);
    });
});
