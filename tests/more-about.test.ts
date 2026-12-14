import { describe, expect, it } from 'vitest';
import { tourCatalog } from '../src/tour-catalog';
import { createMoreAbout, pairEligibility } from '../src/more-about';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import type { Slide, Walkthrough } from '../src/interfaces';
import library from '../assets/walkthroughs/library.json';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id, _nid }));
const links = [
    { origin: 'a', dest: 'b', weight: 2 },
    { origin: 'b', dest: 'd', weight: 4 },
    { origin: 'a', dest: 'c', weight: 1 },
    { origin: 'c', dest: 'd', weight: 3 },
];
const capabilities = analyzeDatasetCapabilities({ directed: true }, nodes, links);
const compare = 'two-nodes-comparison',
    routes = 'possible-paths-between-two-nodes';
const get = (name: string) => structuredClone(tourCatalog.find((t) => t.name === name)!);
const facts = library.children[0].children as Slide[];
const recommend = createMoreAbout(tourCatalog, facts, 3);
const names = (xs: Slide[]) => xs.map((s) => s.name);
function request(walkthrough: Walkthrough, sectionIdx = 0, slideIdx = 0) {
    const section = walkthrough.children[sectionIdx];
    return {
        walkthrough,
        section,
        slide: section.children[slideIdx],
        capabilities,
        eligible: pairEligibility(nodes, links, ['a', 'd'], true),
    };
}

describe('More about with the current tours', () => {
    it('never repeats degree and ranking after merging them into the endpoint summaries', () => {
        const tour = get(routes);
        const first = request(tour);
        expect(recommend(first).slide).toEqual([]);
        expect(recommend(request(tour, 0, 1)).slide).toEqual([]);
        expect(names(recommend(first).section)).toEqual([
            'node-a-in-out-balance',
            'node-b-in-out-balance',
            'common-neighbors',
        ]);
        expect(names(recommend(request(tour, 1)).section)).toEqual([]);
    });
    it('keeps the surviving pair together and never recommends one unsupported direction', () => {
        const req = request(get(routes));
        req.capabilities = { ...capabilities, hasDirectedLinks: false };
        expect(names(recommend(req).section)).toEqual(['common-neighbors']);
        req.capabilities = capabilities;
        req.slide.children = [facts.find((s) => s.name === 'node-b-in-out-balance')!];
        expect(names(recommend(req).section)).toEqual(['common-neighbors']);
        expect(names(recommend({ ...req, topics: ['statistics'] }).slide)).toEqual([]);
        expect(names(recommend({ ...req, topics: ['statistics'] }).section)).toEqual([]);
    });
    it('checks shared neighbors and alternative shortest-path counts on the selected pair, with the dataset direction', () => {
        const req = request(get(compare));
        expect(names(recommend(req).section)).toEqual(['shortest-path-count']);
        for (const pair of [
            ['d', 'a'],
            ['a', 'b'],
        ] as const) {
            expect(recommend({ ...req, eligible: pairEligibility(nodes, links, pair, true) }).section).toEqual([]);
        }
        expect(
            names(recommend({ ...req, eligible: pairEligibility(nodes, links, ['d', 'a'], false) }).section),
        ).toEqual(['shortest-path-count']);
        expect(
            recommend({
                ...request(get(routes)),
                eligible: pairEligibility(nodes, links, ['a', 'b'], true),
            }).section.map((s) => s.name),
        ).not.toContain('common-neighbors');
        expect(recommend(request(get(compare), 1)).section).toEqual([]);
        expect(recommend(request(get(compare), 2)).section).toEqual([]);
    });
    it('respects disabled and ordered explicit lists, filters duplicates and invalid scope, and falls back for legacy pages', () => {
        const req = request(get('network-overview'), 1, 1);
        expect(names(recommend(req).slide)).toEqual(['median-link-weight']);
        req.slide.moreAbout = [];
        expect(recommend(req).slide).toEqual([]);
        req.slide.moreAbout = [
            'weakest-link-3',
            'weakest-link-3',
            'strongest-link',
            'node-a-ranking',
            'unknown',
            'median-link-weight',
        ];
        expect(names(recommend(req).slide)).toEqual(['weakest-link-3', 'median-link-weight']);
        expect(recommend({ ...req, capabilities: { ...capabilities, hasMeaningfulLinkWeights: false } }).slide).toEqual(
            [],
        );
        expect(recommend({ ...req, topics: [] }).slide).toEqual([]);
    });
    it('separates the two cluster sections and exhausts their eligible results', () => {
        const req = request(get('network-overview'), 3);
        const next = recommend(req).section;
        expect(names(next)).toEqual(['largest-cluster', 'smallest-cluster']);
        req.section.children.push(...next);
        expect(recommend(req).section).toEqual([]);
        expect(recommend(request(get('network-overview'), 3)).section).toHaveLength(2);
    });
    it('keeps period slides free of static facts and restricts whole-history suggestions to the overview', () => {
        const tour = get('temporal-network-exploration');
        const req = request(tour);
        req.capabilities = { ...capabilities, hasTime: true };
        expect(names(recommend(req).section)).toEqual(['average-degree-centrality']);
        expect(recommend({ ...req, topics: ['temporal'] }).section).toEqual([]);
        for (const index of [1, 2])
            expect(recommend({ ...request(tour, index), capabilities: req.capabilities }).section).toEqual([]);
    });
    it('returns no out-of-scope filler for single-template contexts', () => {
        for (const id of ['two-subgraphs-comparison', 'follow-a-path', 'subgraph-overview', 'ego-network-analysis']) {
            const tour = get(id);
            tour.children.forEach((_, i) => expect(recommend(request(tour, i)).section).toEqual([]));
        }
    });
    it('keeps gains and losses reachable on directed weighted data without forcing them into the corpus', () => {
        const req = request(get('network-overview'), 1);
        expect(names(recommend(req).slide)).toEqual(['node-link-gain', 'node-link-loss']);
        expect(recommend({ ...req, capabilities: { ...capabilities, hasDirectedLinks: false } }).slide).toEqual([]);
    });
    it('keeps cluster pages with Clusters, and degree outliers with Degree', () => {
        const network = get('network-overview');
        for (const i of [0, 2]) {
            expect(names(recommend(request(network, i)).section).some((name) => name.includes('cluster'))).toBe(false);
        }
        const centrality = get('centrality-exploration');
        expect(names(recommend(request(centrality, 1)).section)).toEqual(['node-degree-outlier-top']);
        for (const i of [0, 2, 3]) expect(recommend(request(centrality, i)).section).toEqual([]);
    });
    it('ranks an imported section with a compatible tour type without indexing its expanded pages', () => {
        const tour = get('network-overview');
        tour.name = 'custom';
        tour.children[3].name = 'imported-clusters';
        const req = request(tour, 3);
        expect(names(recommend(req).section)).toEqual(['largest-cluster', 'smallest-cluster']);
    });
    it('ranks the closest eligible section first even if another donor appears first in the catalog and library', () => {
        const req = request(get('centrality-exploration'), 2);
        delete req.section.moreAbout; // Exercise the default ranking without an author restriction.
        // Connectivity + nodes is an exact match to Community's most-connected-node-cluster.
        expect(names(recommend(req).section)[0]).toBe('most-connected-node-cluster');
        req.section.moreAbout = { exclude: ['most-connected-node-cluster'] };
        const second = recommend(req).section;
        expect(names(second)).not.toContain('most-connected-node-cluster');
        expect(second.length).toBeGreaterThan(0);
        expect(second.length).toBeLessThanOrEqual(3);
        expect(second.every((s) => s.scope === 'overall' && !s.name.startsWith('temporal-'))).toBe(true);
    });
});
