import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { csvParse } from 'd3';
import { tourCatalog } from '../src/tour-catalog';
import { createTourPages } from '../src/tour-page-visibility';
import { createMoreAbout } from '../src/more-about';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { getTemporalSummary } from '../src/temporal-metrics';
import type { LinkItem, Slide, TourSelection, Walkthrough } from '../src/interfaces';
import library from '../assets/walkthroughs/library.json';

const ids = ['a', 'b', 'c', 'd', 'e'];
const nodes = ids.map((id, _nid) => ({ id, name: id.toUpperCase(), _nid }));
const edge = (origin: string, dest: string, weight: number): LinkItem => ({ origin, dest, weight });
const source = (name: string) => tourCatalog.find((t) => t.name === name)!;
const compare = 'two-nodes-comparison',
    possible = 'possible-paths-between-two-nodes',
    follow = 'follow-a-path',
    groups = 'two-subgraphs-comparison',
    temporal = 'temporal-network-exploration';
const recommend = createMoreAbout(tourCatalog, library.children[0].children as Slide[], 3);
const names = (tour: Walkthrough) => tour.children.flatMap((s) => s.children.map((p) => p.name));
const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'b'] };
const regions: TourSelection = { kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c', 'd'] } };
const walk: TourSelection = { kind: 'path', nodeIds: ['a', 'b', 'c'] };
function view(name: string, selection: TourSelection, links: LinkItem[], directed = true, previous?: Walkthrough) {
    const capabilities = analyzeDatasetCapabilities({ directed }, nodes, links);
    const { walkthrough, eligible } = createTourPages(
        source(name),
        { selection, nodes, links, capabilities },
        previous,
    );
    const options = (id: string) => {
        const section = walkthrough.children.find((s) => s.children.some((p) => p.name === id))!;
        const slide = section.children.find((p) => p.name === id)!;
        return recommend({ walkthrough, section, slide, capabilities, eligible });
    };
    return { walkthrough, main: names(walkthrough), options };
}

describe('conditional main pages and More about use the same selection', () => {
    it('distinguishes a single-hop route from a missing route and keeps shared neighbors in the comparison', () => {
        const links = [edge('a', 'b', 2), edge('c', 'd', 3)];
        expect(view(compare, pair, links).main).toEqual([
            'direct-connection',
            'node-a-degree',
            'node-b-degree',
            'node-a-in-out-balance',
            'node-b-in-out-balance',
            'common-neighbors',
        ]);
        expect(view(possible, pair, links).main).toEqual(['node-a-summary', 'node-b-summary', 'direct-connection']);
        const reversed = [edge('b', 'a', 2)];
        expect(view(possible, pair, reversed).walkthrough.children.map((s) => s.name)).toEqual([
            'endpoints',
            'shortest-paths',
        ]);
        expect(view(possible, pair, reversed, false).options('node-a-summary').section).toEqual([]);
        expect(view(compare, pair, reversed, false).main).toEqual([
            'direct-connection',
            'node-a-degree',
            'node-b-degree',
            'common-neighbors',
        ]);
    });
    it('permits only existing alternatives, and separates a varied route from equal-hop counts', () => {
        const route = [edge('a', 'c', 1), edge('c', 'b', 3)];
        expect(
            view(compare, pair, route)
                .options('shortest-path-summary')
                .slide.map((s) => s.name),
        ).toEqual(['shortest-path-minimum-weight']);
        expect(view(compare, pair, route).options('direct-connection').section).toEqual([]);
        const two = [...route, edge('a', 'd', 1), edge('d', 'b', 1)];
        expect(view(compare, pair, two).options('shortest-path-summary').slide).toEqual([]);
        expect(
            view(compare, pair, two)
                .options('direct-connection')
                .section.map((s) => s.name),
        ).toEqual(['shortest-path-count']);
        expect(view(possible, pair, two).options('alternative-path-1').slide).toEqual([]);
        const three = [...two, edge('a', 'e', 5), edge('e', 'b', 2)];
        expect(
            view(possible, pair, three)
                .options('alternative-path-1')
                .slide.map((s) => s.name),
        ).toEqual(['alternative-path-2']);
    });
    it('reports zero internal and cross-group links even if all selected nodes are isolated', () => {
        expect(view(groups, regions, []).main).toEqual([
            'number-of-nodes-a',
            'number-of-nodes-b',
            'number-of-links-a',
            'number-of-links-b',
            'average-node-degree-comparison',
            'inter-subgraph-link-number',
        ]);
    });
    it('removes unsupported internal metrics and omits the total for a single crossing', () => {
        const internal = [edge('a', 'b', 1), edge('b', 'a', 2)];
        const empty = view(groups, regions, internal);
        expect(empty.main).not.toContain('most-connected-node-b');
        expect(empty.main).not.toContain('average-link-weight-comparison');
        expect(empty.main.at(-1)).toBe('inter-subgraph-link-number');
        const one = [...internal, edge('b', 'c', 4)];
        expect(view(groups, regions, one).options('inter-subgraph-link-number').slide).toEqual([]);
        const two = view(groups, regions, [...one, edge('c', 'a', 3)]);
        expect(two.options('inter-subgraph-link-number').slide.map((s) => s.name)).toEqual([
            'inter-subgraph-total-link-weight',
        ]);
    });
    it('keeps the second leg on unweighted routes, skips the last next-link and does not invent a one-node tour', () => {
        const unweighted = [edge('a', 'b', 1), edge('b', 'c', 1)];
        const route = view(follow, walk, unweighted);
        expect(route.main).toHaveLength(9);
        expect(route.main.slice(-3)).toEqual([
            'path-node-b-next-link',
            'path-node-2-degree',
            'path-node-2-outside-neighbors',
        ]);
        expect(route.walkthrough.children[1].children[5].title).toContain('B → C');
        expect(view(follow, { kind: 'path', nodeIds: ['a'] }, unweighted).main).toEqual([]);
        expect(
            view(follow, walk, [...unweighted, edge('c', 'd', 2)]).options('path-average-weight-comparison').slide,
        ).toEqual([]);
    });
    it('accepts numeric strings but requires a real weight on every leg of a route', () => {
        const first = (value: unknown) => [edge('a', 'c', value as number), edge('c', 'b', 4), edge('d', 'e', 5)];
        const eligible = (value: unknown) =>
            view(compare, pair, first(value))
                .options('shortest-path-summary')
                .slide.map((s) => s.name);
        expect(eligible('2')).toEqual(['shortest-path-minimum-weight']);
        expect(eligible('6')).toEqual(['shortest-path-minimum-weight']);
        for (const missing of [NaN, null, ' ']) expect(eligible(missing)).toEqual([]);
    });
    it('suppresses a broken, cyclic or unknown path even if the filtered graph still has links', () => {
        expect(view(follow, walk, [edge('b', 'c', 2)]).main).toEqual([]);
        const both = [edge('a', 'b', 2), edge('b', 'a', 4), edge('a', 'unknown', 3)];
        expect(view(follow, { kind: 'path', nodeIds: ['a', 'b', 'a'] }, both).main).toEqual([]);
        expect(view(follow, { kind: 'path', nodeIds: ['a', 'unknown'] }, both).main).toEqual([]);
    });
    it('restores expanded facts only while still supported, and never mutates the originals', () => {
        const initial = structuredClone(source(follow));
        const links = [edge('a', 'b', 2), edge('b', 'c', 4), edge('c', 'd', 4)];
        const route = view(follow, walk, links);
        const avg = route.walkthrough.children[0].children[1];
        avg.children = route.options(avg.name).slide;
        expect(avg.children.map((s) => s.name)).toEqual(['path-strongest-link', 'path-weakest-link']);
        const extended = view(follow, { kind: 'path', nodeIds: ['a', 'b', 'c', 'd'] }, links, true, route.walkthrough);
        expect(extended.walkthrough.children[0].children[1].children).toHaveLength(2);
        const short = view(follow, { kind: 'path', nodeIds: ['a', 'b'] }, links, true, extended.walkthrough);
        expect(short.walkthrough.children[0].children[1].children?.length ?? 0).toBe(0);
        expect(source(follow)).toEqual(initial);
    });
    it('uses the number of observed timestamps, suppresses tied extremes, and distinguishes a first event from its period', () => {
        function timeline(n: number) {
            const links = Array.from({ length: n }, (_, i) => ({ ...edge('a', 'b', 1), time: new Date(i * 86400000) }));
            const summary = getTemporalSummary({
                nodeArrays: { id: ['a', 'b'] },
                timeArrays: { unixTime: links.map((l) => +l.time!), links: links.map((_, i) => [i]) },
                linkArrays: { source: links.map(() => 0), target: links.map(() => 1) },
            });
            return createTourPages(source(temporal), {
                nodes,
                links,
                selection: { kind: 'none', nodeIds: [] },
                capabilities: analyzeDatasetCapabilities({ directed: true }, nodes, links),
                temporal: summary,
            });
        }
        expect(names(timeline(1).walkthrough)).toHaveLength(3);
        const two = timeline(2);
        expect(names(two.walkthrough)).toHaveLength(9);
        expect(two.eligible('temporal-initial-link-number')).toBe(false);
        const six = timeline(6);
        expect(six.eligible('temporal-initial-link-number')).toBe(true);
        expect(names(six.walkthrough)).not.toContain('temporal-most-dense-period');
        expect(six.walkthrough.children[2].children[1].title).toBe('Events per 100 node pairs');
    });
    it('replays the original commuter selections including all the optional facts', () => {
        const csv = (file: string) =>
            csvParse(
                readFileSync(new URL('../assets/data/commuters/' + file + '-commuters.csv', import.meta.url), 'utf8'),
            );
        const nodes = csv('locations').map(({ id, name }, _nid) => ({ id: id!, name: name!, _nid }));
        const keys = new Set(nodes.map((n) => n.id));
        const links = csv('flows')
            .filter((r) => keys.has(r.origin!) && keys.has(r.dest!))
            .map((r) => edge(r.origin!, r.dest!, Number(r.weight)));
        const capabilities = analyzeDatasetCapabilities({ directed: true }, nodes, links);
        const run = (tour: string, selection: TourSelection) => {
            const { walkthrough, eligible } = createTourPages(source(tour), { nodes, links, selection, capabilities });
            let slideCount = 0,
                sectionCount = 0;
            for (const section of walkthrough.children) {
                for (const slide of section.children)
                    slideCount += recommend({ walkthrough, section, slide, capabilities, eligible }).slide.length;
                sectionCount += recommend({ walkthrough, section, slide: section.children[0], capabilities, eligible })
                    .section.length;
            }
            return [names(walkthrough).length, slideCount, sectionCount];
        };
        const ab: TourSelection = { kind: 'two-nodes', nodeIds: ['0363', '0014'] };
        expect(
            run(groups, {
                kind: 'two-subgraphs',
                groups: {
                    a: ['0005', '0053', '0056', '0024', '0014', '0017', '1663', '0040', '0022', '0009'],
                    b: ['0267', '0279', '0307', '0308', '0313', '0317', '0327', '0342', '0351', '0355'],
                },
            }),
        ).toEqual([13, 1, 0]);
        expect(run(compare, ab)).toEqual([6, 0, 0]);
        expect(run(possible, ab)).toEqual([4, 2, 3]);
        expect(run(follow, { kind: 'path', nodeIds: ['0363', '0014', '0005'] })).toEqual([10, 2, 0]);
        expect(run(compare, { kind: 'two-nodes', nodeIds: ['0363', '0005'] })).toEqual([7, 1, 0]);
        expect(run(compare, { kind: 'two-nodes', nodeIds: ['0005', '0363'] })).toEqual([7, 0, 1]);
    });
});
