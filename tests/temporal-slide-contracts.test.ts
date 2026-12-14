import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { marieNetwork } from './helpers/marie-data';
import { registeredCaption } from './helpers/caption';
import { temporalCaption } from '../src/tour/families/temporal';
import { getTemporalSummary, type TemporalGraphLike } from '../src/temporal-metrics';

const walkthrough = JSON.parse(
    readFileSync(resolve(process.cwd(), 'assets/walkthroughs/temporal-network-exploration.json'), 'utf8'),
) as {
    children: Array<{
        children?: Array<{ walkthrough?: string; name: string; topic?: string[]; moreAbout?: string[] }>;
    }>;
};

const temporalSlides = walkthrough.children
    .flatMap((section) => section.children || [])
    .filter((slide) => slide.walkthrough === 'slide')
    .map((slide) => slide.name);

const graph = {
    timeArrays: {
        unixTime: [1, 2, 3, 4, 5, 6].map((day) => day * 86_400_000),
        momentTime: [1, 2, 3, 4, 5, 6].map((day) => new Date(day * 86_400_000)),
        links: [['ab'], ['ab', 'bc'], ['bc'], ['ac'], ['ab'], ['bc']],
    },
    nodeArrays: { id: ['a', 'b', 'c', 'isolated'], label: ['A', 'B', 'C', 'Isolated'] },
    linkArrays: {
        id: ['ab', 'bc', 'ac'],
        source: ['a', 'b', 'a'],
        target: ['b', 'c', 'c'],
    },
};

function tourCaption(name: string, data: TemporalGraphLike = graph) {
    const timeline = getTemporalSummary(data);
    if (name === 'average-degree-centrality') {
        return registeredCaption(name, [], [], {
            isVistorian: true,
            tourName: 'temporal-network-exploration',
            timeline,
        });
    }
    return temporalCaption(name, timeline, data, true);
}

describe('temporal walkthrough slide contracts', () => {
    it('offers the first timestamp under period 1 and places participation before density', () => {
        expect(temporalSlides).toHaveLength(13);
        expect(new Set(temporalSlides).size).toBe(13);
        expect(temporalSlides).not.toContain('temporal-initial-link-number');
        const first = walkthrough.children
            .flatMap((section) => section.children || [])
            .find((slide) => slide.name === 'temporal-node-link-first');
        expect(first?.moreAbout).toEqual(['temporal-initial-link-number']);
        expect(temporalSlides.slice(-4)).toEqual([
            'temporal-connected-node-trend',
            'temporal-network-density-trend',
            'temporal-most-dense-period',
            'temporal-least-dense-period',
        ]);
    });

    it('uses plural canonical topic labels for temporal node and link slides', () => {
        const nodeLinkSlide = walkthrough.children
            .flatMap((section) => section.children || [])
            .find((slide) => slide.name === 'temporal-node-link-number');

        expect(nodeLinkSlide?.topic).toEqual(['temporal', 'nodes', 'links', 'statistics']);
    });

    it.each(temporalSlides)('renders a non-empty caption for %s', (slideName) => {
        const caption = tourCaption(slideName);
        expect(caption).toEqual(expect.any(String));
        expect(caption.trim().length).toBeGreaterThan(0);
        expect(caption).not.toBe('No matching function found');
    });

    it('uses distinct link IDs and all nodes, including isolates, for the full-history average', () => {
        expect(tourCaption('temporal-node-link-number')).toMatch(/4 nodes and 3 links.*active.*at least one link/);
        expect(tourCaption('temporal-most-connected-node-top-three')).toMatch(
            /A, B and C.*top 3 by total degree.*Each link adds 1.*each end/,
        );
        expect(tourCaption('average-degree-centrality')).toBe(
            'Over the full timeline, the average total degree is 1.50 across all 4 nodes.',
        );
        expect(tourCaption('temporal-node-link-first')).toMatch(/2 links.*3 active nodes.*66.7%/);
        expect(tourCaption('temporal-node-link-second')).toContain('Density was 66.67%.');
        expect(tourCaption('temporal-network-density-trend')).toMatch(/stable at 66.67%/);
        expect(tourCaption('temporal-connected-node-trend')).toMatch(/stable at 3/);
    });

    it('uses only the recorded observation time on a one-point timeline and counts a loop twice in degree', () => {
        const single = {
            timeArrays: { unixTime: [Date.UTC(2024, 0, 5)], links: [['aa', 'aa']] },
            linkArrays: { id: ['aa'], source: ['a'], target: ['a'] },
            nodeArrays: graph.nodeArrays,
        };
        expect(tourCaption('temporal-time-span', single)).toMatch(/January 5, 2024\.$/);
        expect(tourCaption('temporal-most-connected-node-top-three', single)).toContain(
            'A had the highest total degree',
        );
        expect(tourCaption('temporal-most-connected-node-first', single)).toContain(
            'period 1 with a total degree of 2',
        );
        expect(tourCaption('temporal-node-link-number', single)).toBe(
            'This network contains 4 nodes and 1 recorded event.',
        );
        expect(tourCaption('temporal-most-connected-node-top-three', single)).toContain('Each event adds 1');
        expect(tourCaption('temporal-node-link-second', single)).toBe('');
    });

    it('reports two actual observations with tied leaders and no invented third period', () => {
        const times = [Date.UTC(2023, 8, 10, 9, 7), Date.UTC(2023, 8, 10, 10)];
        const pair = { ...graph, timeArrays: { unixTime: times, links: [['ab'], ['ab', 'bc']] } };
        expect(tourCaption('temporal-time-span', pair)).toMatch(/09:07.*10:00.*2 periods.*recorded times/);
        expect(tourCaption('temporal-initial-link-number', pair)).toMatch(/^At .*09:07.*1 link\./);
        expect(tourCaption('temporal-most-connected-node-first', pair)).toMatch(
            /A and B tied.*period 1.*degree of 1 each/,
        );
        expect(tourCaption('temporal-connected-node-trend', pair)).toMatch(/rose from 2 to 3\.$/);
        expect(tourCaption('temporal-network-density-trend', pair)).toMatch(/fell from 100.00% to 66.67%\.$/);
        expect(tourCaption('temporal-node-link-third', pair)).toBe('');
    });

    it('identifies all periods tied for a peak and the one shown', () => {
        const tied = {
            ...graph,
            timeArrays: { unixTime: graph.timeArrays.unixTime.slice(0, 3), links: [['ab'], ['ab', 'bc'], ['bc']] },
        };
        expect(tourCaption('temporal-most-dense-period', tied)).toMatch(
            /100.00%.*periods 1 and 3.*[Pp]eriod 1.*January 2, 1970/,
        );
        expect(tourCaption('temporal-least-dense-period', tied)).toMatch(
            /Period 2.*lowest density.*January 3, 1970.*66.67%/,
        );
    });

    it('distinguishes an empty period from one with active pairs', () => {
        const sparse = {
            ...graph,
            timeArrays: { unixTime: graph.timeArrays.unixTime.slice(0, 3), links: [['ab'], [], ['bc']] },
        };
        expect(tourCaption('temporal-node-link-second', sparse)).toMatch(/no links.*no active nodes/);
        expect(tourCaption('temporal-node-link-second', sparse)).not.toContain('%');
        expect(tourCaption('temporal-network-density-trend', sparse)).toMatch(/period 2.*fewer than two active nodes/i);
        expect(tourCaption('temporal-connected-node-trend', sparse)).toMatch(/fell from 2 to 0, then rose to 2/);
    });

    it('keeps ties and repeated events distinct from percentages and unique neighbors', () => {
        const repeated = {
            timeArrays: { unixTime: graph.timeArrays.unixTime.slice(0, 2), links: [['ab', 'again'], ['cd']] },
            nodeArrays: { id: ['a', 'b', 'c', 'd'], label: ['A', 'B', 'C', 'D'] },
            linkArrays: { id: ['ab', 'again', 'cd'], source: ['a', 'a', 'c'], target: ['b', 'b', 'd'] },
        };
        expect(tourCaption('temporal-most-connected-node-top-three', repeated)).toMatch(
            /A, B and C.*1 other node tied/,
        );
        expect(tourCaption('temporal-most-connected-node-first', repeated)).toMatch(/A and B tied.*degree of 2 each/);
        const rate = tourCaption('temporal-most-dense-period', repeated);
        expect(rate).toContain('200.00 events per 100 pairs of active nodes');
        expect(rate).not.toContain('%');
        for (const id of [
            'temporal-network-density-trend',
            'temporal-most-dense-period',
            'temporal-least-dense-period',
        ]) {
            const caption = temporalCaption(id, getTemporalSummary(repeated), repeated, false);
            expect(caption).toContain('events per 100 pairs of active nodes');
            expect(caption).not.toContain('%');
        }
    });

    it('uses the Marie Boucher event totals, degree leaders and rates without treating events as percentage density', () => {
        const { links, nodes } = marieNetwork();
        const marie = {
            directed: true,
            timeArrays: { unixTime: links.map((event) => +event.time), links: links.map((event) => [event.id]) },
            linkArrays: {
                id: links.map((event) => event.id),
                source: links.map((event) => event.source),
                target: links.map((event) => event.target),
            },
            nodeArrays: { id: nodes.map((node) => node.id), label: nodes.map((node) => node.label) },
        };
        const caption = (name: string) => tourCaption(name, marie);
        expect(caption('temporal-time-span')).toMatch(
            /December 13, 1660.*June 3, 1692.*3 periods.*same number of recorded dates/,
        );
        expect(caption('temporal-node-link-number')).toMatch(
            /188 nodes and 487 recorded events.*active.*at least one event/,
        );
        expect(caption('temporal-most-connected-node-top-three')).toMatch(
            /Hubert Antheaume, Marie Boucher and Eloy Antheaume.*incoming and outgoing events/,
        );
        expect(caption('average-degree-centrality')).toContain('average total degree is 5.18 across all 188 nodes.');
        expect(caption('temporal-initial-link-number')).toMatch(/On December 13, 1660.*1 event\./);
        expect(caption('temporal-node-link-first')).toMatch(
            /December 13, 1660.*May 1, 1668.*114 events.*67 active nodes.*23.4%/,
        );
        expect(caption('temporal-most-connected-node-first')).toMatch(/Marie Boucher.*period 1.*total degree of 62/);
        expect(caption('temporal-node-link-second')).toMatch(
            /July 11, 1668.*June 25, 1673.*253 events.*79 active nodes\.$/,
        );
        expect(caption('temporal-most-connected-node-second')).toMatch(
            /Hubert Antheaume.*period 2.*total degree of 45/,
        );
        expect(caption('temporal-node-link-third')).toMatch(
            /August 3, 1673.*June 3, 1692.*120 events.*62 active nodes\.$/,
        );
        expect(caption('temporal-most-connected-node-third')).toMatch(
            /Hubert Antheaume again.*period 3.*total degree of 54/,
        );
        expect(caption('temporal-connected-node-trend')).toMatch(/rose from 67 to 79, then fell to 62/);
        expect(caption('temporal-network-density-trend')).toMatch(
            /100 pairs of active nodes rose from 5.16 to 8.21, then fell to 6.35/,
        );
        expect(caption('temporal-most-dense-period')).toMatch(
            /Period 2.*highest event rate.*July 11, 1668.*8.21 events per 100 pairs of active nodes/,
        );
        expect(caption('temporal-least-dense-period')).toMatch(
            /Period 1.*lowest event rate.*May 1, 1668.*5.16 events per 100 pairs of active nodes/,
        );
    });

    it('uses the short temporal wording outside the guided tour', () => {
        const caption = (name: string) => temporalCaption(name, getTemporalSummary(graph), graph, false);

        expect(caption('temporal-node-link-number')).toBe(
            'The network has a total of 4 nodes and 3 links throughout its entire history.',
        );
        expect(caption('temporal-initial-link-number')).toBe('The network initially contains 1 link.');
        expect(caption('temporal-node-link-first')).toBe('The first period contains 2 links.');
        expect(caption('temporal-most-connected-node-first')).toBe('B is the most connected node in the first period.');
        expect(caption('temporal-node-link-second')).toBe('The second period contains 2 links.');
        expect(caption('temporal-most-connected-node-second')).toBe(
            'C is the most connected node in the second period.',
        );
        expect(caption('temporal-node-link-third')).toBe('The third period contains 2 links.');
        expect(caption('temporal-most-connected-node-third')).toBe('B is the most connected node in the third period.');
        expect(caption('temporal-network-density-trend')).toBe(
            'Network density remains stable across the three periods.',
        );
        expect(caption('temporal-connected-node-trend')).toBe(
            'The number of connected nodes remains stable across the three periods.',
        );
        expect(caption('temporal-most-dense-period')).toBe('The first period is the densest, with density 66.67%.');
        expect(caption('temporal-least-dense-period')).toBe(
            'The first period is the least dense, with density 66.67%.',
        );
        expect(caption('temporal-time-span')).toContain('contains 5 days.');
        expect(caption('temporal-most-connected-node-top-three')).toBe(
            'Across the full history, the most connected nodes are A, B, C.',
        );
    });
});
