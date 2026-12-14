import { describe, expect, it } from 'vitest';
import { getTemporalSummary, hasTemporalData, summarizeTemporalGraph } from '../src/temporal-metrics';

const graph = {
    timeArrays: {
        unixTime: [0, 86_400_000, 172_800_000, 259_200_000, 345_600_000, 432_000_000],
        momentTime: [
            new Date(0),
            new Date(86_400_000),
            new Date(172_800_000),
            new Date(259_200_000),
            new Date(345_600_000),
            new Date(432_000_000),
        ],
        links: [[0], [0, 1], [1, 2], [2, 3], [3, 4], [4]],
    },
    nodeArrays: { id: ['0', '1', '2', '3'], label: ['A', 'B', 'C', 'D'] },
    linkArrays: {
        id: [0, 1, 2, 3, 4],
        source: ['0', '1', '2', '0', '1'],
        target: ['1', '2', '3', '2', '3'],
    },
};

describe('temporal tour metrics', () => {
    it('shares one full-history summary per graph, including observations and repeated link IDs', () => {
        const history = getTemporalSummary(graph);
        expect(getTemporalSummary(graph)).toBe(history);
        expect(getTemporalSummary({ ...graph })).not.toBe(history);
        expect(history.isEventNetwork).toBe(false);
        expect(history.periods.map((period) => period.observationCount)).toEqual([2, 2, 2]);
        expect(history.periods[0].linkIds).toEqual(new Set(['0', '1']));
        expect(history.periods[0].highestDegree).toBe(2);
        expect(history.periods[2].mostCentralNodeIds).toEqual(['0', '1', '2', '3']);
        expect(history.periods[2].highestDegree).toBe(1);
        expect(history.additionalTiedNodeCount).toBe(1);
        expect(history.linkIds).toEqual(new Set(['0', '1', '2', '3', '4']));
    });

    it('keeps distinct events, counts a loop twice in degree and skips undefined rates in extrema', () => {
        const history = summarizeTemporalGraph({
            timeArrays: { unixTime: [1, 2, 3], links: [['loop'], ['ab', 'ab', 'again'], ['ac']] },
            linkArrays: {
                id: ['loop', 'ab', 'again', 'ac'],
                source: ['a', 'a', 'a', 'a'],
                target: ['a', 'b', 'b', 'c'],
            },
        });
        expect(history.isEventNetwork).toBe(true);
        expect(history.totalLinkCount).toBe(4);
        expect(history.periods[0]).toMatchObject({ nodeCount: 1, linkCount: 1, highestDegree: 2 });
        expect(history.periods[1]).toMatchObject({ linkCount: 2, mostCentralNodeIds: ['a', 'b'], highestDegree: 2 });
        expect(history.mostDensePeriod).toBe(1);
        expect(history.leastDensePeriod).toBe(2);
    });

    it('uses event units for directed and parallel records, even without self-loops', () => {
        expect(summarizeTemporalGraph({ ...graph, directed: true }).isEventNetwork).toBe(true);
        const repeated = {
            timeArrays: { unixTime: [1, 2], links: [['ab'], ['again']] },
            linkArrays: { id: ['ab', 'again'], source: ['a', 'a'], target: ['b', 'b'] },
        };
        expect(summarizeTemporalGraph(repeated).isEventNetwork).toBe(true);
        expect(summarizeTemporalGraph(repeated).hasTimeOfDay).toBe(true);
        expect(summarizeTemporalGraph(graph).hasTimeOfDay).toBe(false);
    });

    it('omits inactive nodes from degree ties and leaves no comparable extrema for a sparse timeline', () => {
        const history = summarizeTemporalGraph({
            timeArrays: { unixTime: [1, 2], links: [[], ['ab']] },
            linkArrays: { id: ['ab'], source: ['a'], target: ['b'] },
        });
        expect(history.periods[0].mostCentralNodeIds).toEqual([]);
        expect(history.periods[0].mostCentralNodeId).toBeUndefined();
        expect(history.mostDensePeriod).toBe(history.leastDensePeriod);
    });

    it('splits a temporal graph into three deterministic periods', () => {
        const summary = summarizeTemporalGraph(graph);
        expect(summary.periods.map((period) => period.linkCount)).toEqual([2, 3, 2]);
        expect(summary.periods.map((period) => period.nodeCount)).toEqual([3, 4, 4]);
        expect(summary.densityTrend).toBe('decreases');
        expect(summary.connectedNodeTrend).toBe('increases');
        expect(summary.mostDensePeriod).toBe(0);
        expect(summary.leastDensePeriod).toBe(2);
        expect(summary.topConnectedNodeIds).toEqual(['1', '2', '0']);
    });

    it('sorts and merges timestamps and resolves noncontiguous external link IDs', () => {
        const unsorted = {
            timeArrays: {
                unixTime: [6, 2, 1, 2, 4, 3, 5].map((day) => day * 86_400_000),
                links: [[70], [30, 10], [10], [30, 30], [90], [50], [50]],
            },
            nodeArrays: { id: ['a', 'b', 'c', 'd'], label: ['A', 'B', 'C', 'D'] },
            linkArrays: {
                id: [10, 30, 50, 90, 70],
                source: ['a', 'b', 'c', 'd', 'd'],
                target: ['b', 'c', 'd', 'a', 'a'],
            },
        };
        const summary = summarizeTemporalGraph(unsorted);
        expect(summary.periods.map((period) => period.startUnix)).toEqual([86_400_000, 259_200_000, 432_000_000]);
        expect(summary.periods.map((period) => period.linkCount)).toEqual([2, 2, 2]);
        expect(summary.periods[2].mostCentralNodeId).toBe('d');
        expect(summary.totalLinkCount).toBe(5);
    });

    it('does not fabricate duplicate periods and handles empty graphs', () => {
        const short = {
            timeArrays: { unixTime: [86_400_000, 172_800_000], links: [[], []] },
            nodeArrays: { id: ['a'], label: ['A'] },
            linkArrays: { id: [], source: [], target: [] },
        };
        expect(summarizeTemporalGraph(short).periods).toHaveLength(2);
        expect(summarizeTemporalGraph({}).periods).toHaveLength(0);
        expect(summarizeTemporalGraph({}).totalLinkCount).toBe(0);
    });

    it('recognizes the DynamicGraph epoch sentinel as static data', () => {
        expect(hasTemporalData({ timeArrays: { unixTime: [0], momentTime: [new Date(0)], links: [[]] } })).toBe(false);
        expect(hasTemporalData({ timeArrays: { unixTime: [0, 0] } })).toBe(false);
        expect(hasTemporalData({ timeArrays: { unixTime: [86_400_000], momentTime: [new Date(86_400_000)] } })).toBe(
            true,
        );
        expect(hasTemporalData({ timeArrays: { unixTime: [0, 86_400_000] } })).toBe(true);
        expect(hasTemporalData({})).toBe(false);
    });

    it('does not treat invalid dates as temporal data', () => {
        const invalid = { timeArrays: { unixTime: [NaN], momentTime: [new Date(NaN)], links: [[]] } };
        expect(hasTemporalData(invalid)).toBe(false);
        expect(summarizeTemporalGraph(invalid).periods).toEqual([]);
    });

    it('keeps isolated nodes out of period connectivity while retaining them in totals', () => {
        const isolated = {
            timeArrays: { unixTime: [1, 2, 3].map((value) => value * 86_400_000), links: [['ab'], [], ['aa']] },
            nodeArrays: { id: ['a', 'b', 'isolated'], label: ['A', 'B', 'Isolated'] },
            linkArrays: {
                id: ['ab', 'aa'],
                source: ['a', 'a'],
                target: ['b', 'a'],
            },
        };
        const summary = summarizeTemporalGraph(isolated);
        expect(summary.totalNodeCount).toBe(3);
        expect(summary.periods.map((period) => period.nodeCount)).toEqual([2, 0, 1]);
        expect(summary.topConnectedNodeIds).toEqual(['a', 'b']);
    });

    it('deduplicates a link repeated within one timestamp but counts a self-loop once', () => {
        const selfLoop = {
            timeArrays: { unixTime: [86_400_000], links: [['loop', 'loop']] },
            nodeArrays: { id: ['a'], label: ['A'] },
            linkArrays: { id: ['loop'], source: ['a'], target: ['a'] },
        };
        const period = summarizeTemporalGraph(selfLoop).periods[0];
        expect(period.linkCount).toBe(1);
        expect(period.nodeCount).toBe(1);
        expect(period.density).toBe(0);
        expect(period.mostCentralNodeId).toBe('a');
    });

    it.each([
        [0, 'day'],
        [6, 'day'],
        [7, 'week'],
        [29, 'week'],
        [30, 'month'],
        [364, 'month'],
        [365, 'year'],
    ] as const)('uses inclusive duration unit boundary %s days', (days, unit) => {
        const summary = summarizeTemporalGraph({
            timeArrays: {
                unixTime: [0, days * 86_400_000],
                links: [[], []],
            },
            nodeArrays: { id: [], label: [] },
            linkArrays: { id: [], source: [], target: [] },
        });
        expect(summary.unit).toBe(unit);
        expect(summary.duration).toBe(days);
    });

    it('classifies stable, increasing, decreasing and alternating trends', () => {
        const make = (links: string[][]) =>
            summarizeTemporalGraph({
                timeArrays: { unixTime: links.map((_, index) => index + 1), links },
                nodeArrays: { id: ['a', 'b', 'c'], label: ['A', 'B', 'C'] },
                linkArrays: {
                    id: ['aa', 'ab', 'ac', 'bc'],
                    source: ['a', 'a', 'a', 'b'],
                    target: ['a', 'b', 'c', 'c'],
                },
            });
        expect(make([['ab'], ['ab'], ['ab']]).densityTrend).toBe('remains stable');
        expect(make([['aa'], ['aa', 'ab', 'ac'], ['aa', 'ab', 'ac', 'bc']]).densityTrend).toBe('increases');
        expect(make([['aa', 'ab', 'ac', 'bc'], ['aa', 'ab', 'ac'], ['aa']]).densityTrend).toBe('decreases');
        expect(make([['aa'], ['aa', 'ab', 'ac'], ['aa']]).densityTrend).toBe('alternates');
        expect(make([['ab'], ['ab'], ['ab']]).connectedNodeTrend).toBe('remains stable');
        expect(make([['aa'], ['aa', 'ab'], ['aa', 'ab', 'ac']]).connectedNodeTrend).toBe('increases');
        expect(make([['aa', 'ab', 'ac'], ['aa', 'ab'], ['aa']]).connectedNodeTrend).toBe('decreases');
        expect(make([['aa'], ['aa', 'ab'], ['aa']]).connectedNodeTrend).toBe('alternates');
    });

    it('preserves zero, one and two timestamp period cardinality', () => {
        const base = { nodeArrays: { id: ['a'], label: ['A'] }, linkArrays: { id: [], source: [], target: [] } };
        expect(summarizeTemporalGraph(base).periods).toHaveLength(0);
        expect(summarizeTemporalGraph({ ...base, timeArrays: { unixTime: [1], links: [[]] } }).periods).toHaveLength(1);
        expect(
            summarizeTemporalGraph({ ...base, timeArrays: { unixTime: [1, 2], links: [[], []] } }).periods,
        ).toHaveLength(2);
    });
});
