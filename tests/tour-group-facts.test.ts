import { describe, expect, it } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { buildSubgraphComparisonLayers } from '../src/subgraph-comparison';
import { groupCaption, groupEligible, groupFacts, groupLayers } from '../src/tour/families/groups';
import { standaloneView } from '../src/tour/resolve-page';
import { createTourSession } from '../src/tour/session';
import { getSubgraphComparison } from '../src/tour-metrics';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id.toUpperCase() }));
const groups = { a: ['a', 'b'], b: ['c', 'd'] };

describe('group comparison facts', () => {
    it('counts links without measuring them and shares the scale across both sides', () => {
        let reads = 0;
        const links: LinkItem[] = [
            {
                id: 'ab',
                origin: 'a',
                dest: 'b',
                get weight() {
                    reads++;
                    return -8;
                },
            },
            { id: 'cd', origin: 'c', dest: 'd', weight: 5 },
            { id: 'bc', origin: 'b', dest: 'c', weight: 100 },
        ];
        const facts = getSubgraphComparison(nodes, links, groups, false)!;
        expect(facts.a.stats.density).toBe(1);
        const count = buildSubgraphComparisonLayers('number-of-links-a', nodes, links, groups, false);
        expect(count[0].links).toBe(facts.a.links);
        expect(reads).toBe(0);

        const average = buildSubgraphComparisonLayers('average-link-weight-comparison', nodes, links, groups, false);
        expect(facts.weightDomain).toEqual([0, 8]);
        expect(average[0].weightExtent).toBe(facts.weightDomain);
        expect(average[1].weightExtent).toBe(facts.weightDomain);
        expect(facts.cross.weightDomain).toEqual([0, 100]);
        expect(facts.a.stats.averageLinkWeight).toBe(-8);
        expect(reads).toBe(1);
    });

    it('uses the same eligible bridge evidence and direction for the caption and both endpoint roles', () => {
        const links = [
            { id: 'ac', origin: 'a', dest: 'c', weight: NaN },
            { id: 'db', origin: 'd', dest: 'b', weight: 7 },
        ];
        const view = standaloneView(nodes, links, false);
        const query = { ids: [], groups };
        const facts = groupFacts(view, groups)!;
        expect(facts).toBe(getSubgraphComparison(nodes, links, structuredClone(groups), false));
        expect(groupEligible('inter-subgraph-total-link-weight', view, query)).toBe(false);
        const page = 'inter-subgraph-strongest-link';
        expect(groupEligible(page, view, query)).toBe(true);
        expect(groupCaption(page, view, query)).toContain('connects D and B. Its weight is 7.');
        const layers = groupLayers(page, view, groups);
        expect(layers.map(({ role, nodeIds }) => [role, nodeIds])).toEqual([
            ['a', ['a', 'b']],
            ['b', ['c', 'd']],
            ['cross', []],
            ['a', ['b']],
            ['b', ['d']],
        ]);
        expect(layers[2].links).toBe(facts.cross.strongest.links);
        expect(layers[2].links[0]).toBe(links[1]);
        expect(layers[2].singlesOutLinks).toBe(true);
        const all = groupLayers('inter-subgraph-involved-nodes', view, groups);
        expect(all[2].links).toEqual(links);
        expect(all[2].singlesOutLinks).toBe(false);
    });

    it('breaks ties between parallel rows by original source ID even after filtering', () => {
        const hidden = Array.from({ length: 9 }, () => ({ origin: 'a', dest: 'c', weight: 100 }));
        const links = [
            ...hidden,
            { origin: 'a', dest: 'b', weight: 4, type: 'visible' },
            { origin: 'a', dest: 'b', weight: 4, type: 'visible' },
        ];
        const session = createTourSession(nodes, links, false);
        const full = session.view({ kind: 'visible', types: [] });
        const view = session.view({ kind: 'visible', types: ['visible'] });
        const strongest = groupFacts(view, groups)!.a.strongest;
        // Lexicographic ordering puts #10 before #9. Reindexing the filtered rows would choose #0.
        expect(strongest.tied).toBe(true);
        expect(strongest.links[0]).toBe(links[10]);
        expect(groupFacts(full, groups)!.a.strongest.links[0]).toBe(links[10]);
        expect(groupLayers('link-weight-outlier-top-a', view, groups)[1].links).toBe(strongest.links);
    });

    it('accepts a partial selection and drops stale roles when membership becomes invalid', () => {
        const view = standaloneView(nodes, [], false);
        const query = { ids: [], groups: { a: ['a', 'a'], b: [] as string[] } };
        expect(groupEligible('subgraph-selection', view, { ids: [] })).toBe(true);
        expect(groupEligible('subgraph-selection', view, query)).toBe(true);
        expect(groupLayers('subgraph-selection', view, query.groups)).toMatchObject([
            { role: 'a', nodeIds: ['a'], links: [] },
        ]);
        query.groups.b.push('a');
        expect(groupEligible('number-of-links-a', view, query)).toBe(false);
        expect(groupLayers('number-of-links-a', view, query.groups)).toEqual([]);
        expect(groupCaption('number-of-links-a', view, query)).toContain('resolve overlap');
    });
});
