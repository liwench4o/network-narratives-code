import { describe, expect, it } from 'vitest';
import community from '../assets/walkthroughs/community-exploration.json';
import network from '../assets/walkthroughs/network-overview.json';
import type { Section, Slide, SlideTopic, Walkthrough } from '../src/interfaces';
import { createSectionIndex, sectionKey } from '../src/section-similarity';

function slide(name: string, ...topic: SlideTopic[]): Slide {
    return {
        name,
        title: name,
        walkthrough: 'slide',
        scope: 'overall',
        linkType: 'both',
        weightType: 'both',
        topic,
        text: '',
        extensible: false,
        extension: null,
    };
}

function section(name: string, ...children: Slide[]): Section {
    return { name, title: name, walkthrough: 'section', sectionType: 'statistics', children };
}

function tour(name: string, ...children: Section[]): Walkthrough {
    return { name, title: name, abstract: '', walkthrough: 'walkthrough', walkthroughType: 'overall', children };
}

describe('section topic similarity', () => {
    it('keeps the two registered cluster sections distinct and excludes only the requested section', () => {
        const index = createSectionIndex([network as Walkthrough, community as Walkthrough]);
        const first = sectionKey(network.name, 'cluster-info-overall');
        const second = sectionKey(community.name, 'cluster-info-overall');
        expect(first).toBe('network-overview/cluster-info-overall');
        const matches = index.rank(first);
        expect(matches.map((match) => match.key)).not.toContain(first);
        expect(matches[0].key).toBe(second);
        expect(matches[0].section).toEqual(community.children.find((item) => item.name === 'cluster-info-overall'));
        expect(matches[0].score).toBeCloseTo(1, 12);
        expect(index.rank(second)[0].key).toBe(first);
    });

    it('counts each topic once per root slide, weights by section frequency and ignores nested extensions', () => {
        const source = section(
            'source',
            { ...slide('one', 'nodes', 'nodes', 'links'), children: [slide('extra', 'weight')] },
            slide('two', 'nodes'),
        );
        const tours = [
            tour(
                'sample',
                source,
                section('links', slide('three', 'links')),
                section('nodes-b', slide('four', 'nodes')),
                section('nodes-a', slide('five', 'nodes')),
                section('weight', slide('six', 'weight')),
            ),
        ];
        const original = JSON.stringify(tours);
        const index = createSectionIndex(tours);
        const matches = index.rank('sample/source');
        const nodes = 2 * (1 + Math.log(6 / 4));
        const links = 1 + Math.log(6 / 3);
        const length = Math.hypot(nodes, links);
        expect(matches.map((match) => match.key)).toEqual(['sample/nodes-a', 'sample/nodes-b', 'sample/links']);
        expect(matches[0].score).toBeCloseTo(nodes / length, 12);
        expect(matches[1].score).toBe(matches[0].score);
        expect(matches[2].score).toBeCloseTo(links / length, 12);
        expect(index.rank('sample/links')[0].score).toBeCloseTo(matches[2].score, 12);
        expect(JSON.stringify(tours)).toBe(original);
    });

    it('returns no matches for empty, unknown or disjoint documents', () => {
        const index = createSectionIndex([tour('sample', section('empty'), section('alone', slide('one', 'links')))]);
        expect(index.rank('sample/empty')).toEqual([]);
        expect(index.rank('sample/alone')).toEqual([]);
        expect(index.rank('sample/missing')).toEqual([]);
        expect(createSectionIndex([]).rank('missing')).toEqual([]);
    });
});
