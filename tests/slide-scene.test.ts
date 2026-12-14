import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourMap } from './helpers/tour-map';
import type { LinkItem, NodeItem } from '../src/interfaces';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd', 'outside', 'context'].map((id, index) => ({
    _nid: index,
    id,
    name: id,
    lon: 4 + index,
    lat: 52,
}));
const links: LinkItem[] = [
    { _lid: 0, origin: 'a', dest: 'b', weight: 3 },
    { _lid: 1, origin: 'b', dest: 'c', weight: 10 },
    { _lid: 2, origin: 'c', dest: 'd', weight: 5 },
    { _lid: 3, origin: 'b', dest: 'outside', weight: 2 },
    { _lid: 4, origin: 'outside', dest: 'context', weight: 1 },
];

const scene = tourMap(nodes, links);

describe('semantic camera geometry', () => {
    beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
    afterEach(() => vi.restoreAllMocks());

    it('frames the complete dataset on an overview including isolated nodes', () => {
        expect(scene('node-number').focus?.nodeIds.sort()).toEqual(nodes.map((node) => node.id).sort());
    });

    it('frames a featured link without its global background', () => {
        const result = scene('strongest-link');
        expect(result.layers).toHaveLength(2);
        expect(result.focus?.nodeIds.sort()).toEqual(['b', 'c']);
        expect(result.focus?.links).toEqual([links[1]]);
    });

    it('includes incident links used to explain a subgraph node even when drawn as a faint background', () => {
        const result = scene('most-connected-node-regional', { kind: 'subgraph', nodeIds: ['a', 'b', 'c'] });
        expect(result.focus?.nodeIds.sort()).toEqual(['a', 'b', 'c']);
        expect(result.focus?.links).toEqual([links[0], links[1]]);
    });

    it('includes external endpoints highlighted on a subgraph connection-ranking page', () => {
        const result = scene('most-connected-node-regional-ranking', { kind: 'subgraph', nodeIds: ['a', 'b', 'c'] });
        expect(result.focus?.nodeIds.sort()).toEqual(['a', 'b', 'c', 'outside']);
        expect(result.focus?.links).toEqual([links[0], links[1], links[3]]);
    });

    it.each([
        ['path-node-1-name', ['b'], []],
        ['path-node-1-next-link', ['b', 'c'], [links[1]]],
        ['path-strongest-link', ['b', 'c'], [links[1]]],
        ['path-node-1-outside-neighbors', ['b', 'outside'], [links[3]]],
    ])('frames the current detail on %s while the entire route remains visible', (slide, ids, flows) => {
        const result = scene(slide as string, { kind: 'path', nodeIds: ['a', 'b', 'c', 'd'] });
        const visible = result.layers.map(({ props }) =>
            Array.isArray(props.locations) ? props.locations.map((node) => node.id) : [],
        );
        expect(visible).toContainEqual(['a', 'b', 'c', 'd']);
        expect(result.focus?.nodeIds.sort()).toEqual(ids);
        expect(result.focus?.links).toEqual(flows);
    });

    it('frames the route overview as a whole', () => {
        const result = scene('path-node-count', { kind: 'path', nodeIds: ['a', 'b', 'c', 'd'] });
        expect(result.focus?.nodeIds.sort()).toEqual(['a', 'b', 'c', 'd']);
        expect(result.focus?.links).toEqual(links.slice(0, 3));
    });

    it('frames a minimum-weight path link without the remaining route or pair markers', () => {
        const result = scene('shortest-path-minimum-weight', { kind: 'two-nodes', nodeIds: ['a', 'd'] });
        expect(result.focus?.nodeIds.sort()).toEqual(['a', 'b']);
        expect(result.focus?.links).toEqual([links[0]]);
    });

    it('frames a compared node summary without the other endpoint used for orientation', () => {
        const result = scene('node-a-summary', { kind: 'two-nodes', nodeIds: ['a', 'context'] });
        expect(result.focus?.nodeIds).toEqual(['a']);
    });

    it('frames a compared node neighborhood including incident endpoints', () => {
        const result = scene('node-a-degree', { kind: 'two-nodes', nodeIds: ['b', 'context'] });
        expect(result.focus?.nodeIds.sort()).toEqual(['a', 'b', 'c', 'outside']);
    });

    it('frames a crossing-link metric while both full group colors remain visible', () => {
        const result = scene('inter-subgraph-strongest-link', {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        });
        expect(result.layers.some((layer) => layer.props.id === 'geo-flow-subgraph-a-layer')).toBe(true);
        expect(result.focus?.nodeIds.sort()).toEqual(['b', 'c']);
        expect(result.focus?.links).toEqual([links[1]]);
    });

    it('frames both groups for their overall comparison', () => {
        const result = scene('average-node-degree-comparison', {
            kind: 'two-subgraphs',
            groups: { a: ['a', 'b'], b: ['c', 'd'] },
        });
        expect(result.focus?.nodeIds.sort()).toEqual(['a', 'b', 'c', 'd']);
    });

    it.each(['temporal-time-span', 'unknown-slide'])('requests overview fallback for %s', (slide) => {
        expect(scene(slide).focus).toBeUndefined();
    });

    it('requests overview fallback when a crossing metric has no matching links', () => {
        expect(
            scene('inter-subgraph-strongest-link', {
                kind: 'two-subgraphs',
                groups: { a: ['a'], b: ['context'] },
            }).focus,
        ).toBeUndefined();
    });
});
