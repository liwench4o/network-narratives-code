import { describe, expect, it } from 'vitest';
import { communities } from '../src/tour/families/communities';
import { connectivity } from '../src/tour/families/connectivity';
import { ego } from '../src/tour/families/ego';
import { region } from '../src/tour/families/region';
import { weights } from '../src/tour/families/weights';
import { standaloneView } from '../src/tour/resolve-page';
import { createTourSession } from '../src/tour/session';
import { formatCaption } from '../src/tour/terminology';

const terms = { node: 'city', link: 'flow', network: 'dataset', weight: 'cost', subgraph: 'region' };
const nodes = ['Node', 'Link Network', 'Weight', 'Subgraph', 'A'].map((name, _nid) => ({
    id: String(_nid),
    name,
    _nid,
}));
const edges = ['01', '12', '20', '23', '34'].map((id) => ({ id, origin: id[0], dest: id[1], weight: 1 }));
const scope = { kind: 'visible', types: [] } as const;
const view = createTourSession(nodes, edges, true).view(scope);
const selection = { ids: ['0', '1'] };

describe('local tour terminology', () => {
    it('preserves data labels inside selected-node and nested weight captions', () => {
        const selected = ego.resolve('node-name', view, selection);
        expect(formatCaption(selected, terms)).toBe('The selected city is Link Network.');
        expect(selected.caption).toBe('The selected node is Link Network.');
        const amounts = ego.resolve('link-weight-sum-node', view, selection);
        expect(formatCaption(amounts, terms)).toBe(
            'The city (Link Network) has 1 incoming flow cost and 1 outgoing flow cost.',
        );
    });

    it('inflects regional counts and leaves the original endpoint names in tied rankings', () => {
        const counts = region.resolve('node-number-regional', view, selection);
        expect(formatCaption(counts, terms)).toBe(
            'The region has 2 cities. This corresponds to 40.00% of all the cities in this dataset.',
        );
        const external = region.resolve('outside-connection-regional', view, selection);
        expect(formatCaption(external, terms)).toBe(
            'This region has 2 flows with cities outside this region (compared to 1 flow inside).',
        );
        const highest = weights.resolve('strongest-link', view, selection);
        expect(formatCaption(highest, terms)).toBe(
            'The flow with the highest flow cost (1) connects Node and Link Network. 5 flows are tied for this rank.',
        );
    });

    it('preserves cluster leaders and the singular bridge count across compound sentences', () => {
        const leader = communities.resolve('most-connected-node-cluster', view, selection);
        expect(formatCaption(leader, terms)).toContain('most connected city (by degree) in this dataset is Weight');
        const bridge = communities.resolve('link-number-clusters', view, selection);
        expect(formatCaption(bridge, terms)).toMatch(/^There is 1 flow connecting .*20.00% of all the flows\./);
    });

    it('uses the right unit for each direction in global and regional rankings', () => {
        const graph = standaloneView(nodes, edges, true);
        const top = connectivity.resolve('most-connected-node', graph, selection);
        const second = connectivity.resolve('most-connected-node-2', graph, selection);
        const local = region.resolve('most-connected-node-regional', graph, selection);
        expect(formatCaption(top, terms)).toContain('1 incoming flow and 2 outgoing flows.');
        expect(formatCaption(second, terms)).toContain('1 incoming and 1 outgoing flow.');
        expect(formatCaption(local, terms)).toContain('0 incoming flows and 1 outgoing flow.');
        expect(local.caption).toContain('0 incoming links and 1 outgoing link.');
    });

    it('formats both event rates and insufficient-pair notices', () => {
        const events = createTourSession(nodes, edges, false, {
            connectivity: 'incidentEvents',
            density: 'unorderedPairs',
            clustering: 'events',
        }).view(scope);
        const rate = region.resolve('subgraph-density', events, selection);
        expect(formatCaption(rate, terms)).toBe('The region averages 100.00 events per 100 city pairs.');
        const comparison = region.resolve('subgraph-density-comparison', events, { ids: ['0'] });
        expect(formatCaption(comparison, terms)).toBe(
            'At least two cities are needed to calculate events per 100 city pairs.',
        );
        const missing = ego.resolve('node-name', view, { ids: [] });
        expect(formatCaption(missing, terms)).toBe('Select a city to explore its neighborhood.');
    });
});
