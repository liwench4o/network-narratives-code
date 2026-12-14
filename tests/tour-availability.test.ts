import { describe, expect, it } from 'vitest';
import { createEmptyDatasetCapabilities } from '../src/tour-capabilities';
import {
    appendRecentSubgraph,
    getTourAvailability,
    inferTourSelectionRequirement,
    selectionForRequirement,
    type SelectionSnapshot,
    type TourAvailabilityContext,
} from '../src/tour-availability';
import type { WalkthroughListItem } from '../src/interfaces';

const readyCapabilities = {
    ...createEmptyDatasetCapabilities(),
    hasNodes: true,
    hasLinks: true,
    canComputeDegree: true,
    canComputeDensity: true,
};

const baseItem: WalkthroughListItem = {
    name: 'two-nodes-comparison',
    title: 'Compare Two Nodes',
    type: 'two-nodes',
    abstract: '',
};

const emptySnapshot: SelectionSnapshot = {
    latestNodeIds: [],
    latestSelectionSource: 'click',
    recentSubgraphs: [],
    pathDraftNodeIds: [],
    recentSelections: [],
};

function context(overrides: Partial<TourAvailabilityContext> = {}): TourAvailabilityContext {
    return {
        datasetStatus: 'ready',
        capabilities: readyCapabilities,
        hasVisibleSlides: true,
        snapshot: emptySnapshot,
        directed: false,
        links: [],
        ...overrides,
    };
}

describe('tour availability', () => {
    it('disables every tour before a dataset is ready', () => {
        const result = getTourAvailability(baseItem, context({ datasetStatus: 'idle' }));

        expect(result).toEqual({
            enabled: false,
            reason: 'dataset-not-ready',
            message: 'Please load a dataset to enable tours.',
        });
    });

    it('reports an unsupported tour after dataset capability filtering removes every slide', () => {
        const result = getTourAvailability(baseItem, context({ hasVisibleSlides: false }));

        expect(result.reason).toBe('unsupported-dataset');
        expect(result.message).toBe('This tour is not supported by the current dataset.');
        expect(result.enabled).toBe(false);
    });

    it.each([
        ['subgraph-overview', 'Subgraph Overview', 'subgraph'],
        ['two-subgraphs-comparison', 'Subgraph Comparison', 'two-subgraphs'],
    ])('explains why %s is unavailable in network-only Vistorian, even with saved regions', (name, title, type) => {
        const item = { name, title, type };
        const snapshot: SelectionSnapshot = {
            ...emptySnapshot,
            latestNodeIds: ['c', 'd'],
            latestSelectionSource: 'lasso',
            recentSubgraphs: [
                ['a', 'b'],
                ['c', 'd'],
            ],
        };
        for (const selection of [emptySnapshot, snapshot]) {
            const result = getTourAvailability(item, context({ networkOnly: true, snapshot: selection }));
            expect(result).toEqual({
                enabled: false,
                reason: 'unsupported-dataset',
                message: expect.stringMatching(/region selection.*network-only Vistorian.*map dataset/i),
            });
        }
        expect(getTourAvailability(item, context({ networkOnly: false, snapshot })).enabled).toBe(true);
        expect(getTourAvailability(item, context({ networkOnly: true, datasetStatus: 'loading' })).reason).toBe(
            'dataset-not-ready',
        );
    });

    it.each(['graph', 'two-subgraphs'] as const)(
        'disables imported tours requiring %s without a region tool',
        (selectionRequirement) => {
            const item = { name: 'custom', title: 'Regions', type: 'custom', selectionRequirement };
            const snapshot: SelectionSnapshot = {
                ...emptySnapshot,
                latestNodeIds: ['a', 'b'],
                latestSelectionSource: 'lasso',
                recentSubgraphs: [
                    ['a', 'b'],
                    ['c', 'd'],
                ],
            };
            expect(getTourAvailability(item, context({ networkOnly: true, snapshot })).reason).toBe(
                'unsupported-dataset',
            );
            expect(getTourAvailability(item, context({ networkOnly: false, snapshot })).enabled).toBe(true);
        },
    );

    it('keeps two-node and custom tours available in network-only Vistorian', () => {
        const ready = context({
            networkOnly: true,
            snapshot: { ...emptySnapshot, latestNodeIds: ['a', 'b'] },
        });
        expect(getTourAvailability(baseItem, ready).enabled).toBe(true);
        expect(getTourAvailability({ name: 'custom', title: 'Custom', type: 'custom' }, ready).enabled).toBe(true);
    });

    it('requires exactly two nodes for a two-node tour', () => {
        const result = getTourAvailability(baseItem, context({ snapshot: { ...emptySnapshot, latestNodeIds: ['a'] } }));

        expect(result).toEqual({
            enabled: false,
            reason: 'selection-count',
            message: 'Compare Two Nodes requires exactly 2 nodes (currently 1 selected).',
        });
        expect(
            getTourAvailability(baseItem, context({ snapshot: { ...emptySnapshot, latestNodeIds: ['a', 'b'] } }))
                .enabled,
        ).toBe(true);
    });

    it('accepts a graph selection with at least two nodes', () => {
        const item: WalkthroughListItem = {
            ...baseItem,
            name: 'subgraph-overview',
            title: 'Subgraph Overview',
            type: 'subgraph',
        };

        expect(
            getTourAvailability(
                item,
                context({
                    snapshot: { ...emptySnapshot, latestNodeIds: ['a', 'b'], latestSelectionSource: 'lasso' },
                }),
            ).enabled,
        ).toBe(true);
        expect(
            getTourAvailability(item, context({ snapshot: { ...emptySnapshot, latestNodeIds: ['a', 'b'] } })).enabled,
        ).toBe(false);
    });

    it('requires two disjoint recent subgraphs for comparison', () => {
        const item: WalkthroughListItem = {
            ...baseItem,
            name: 'two-subgraphs-comparison',
            title: 'Subgraph Comparison',
            type: 'two-subgraphs',
        };
        const overlapping = getTourAvailability(
            item,
            context({
                snapshot: {
                    ...emptySnapshot,
                    recentSubgraphs: [
                        ['a', 'b'],
                        ['b', 'c'],
                    ],
                },
            }),
        );
        expect(overlapping).toEqual({
            enabled: false,
            reason: 'selection-overlap',
            message: 'Subgraph Comparison requires two non-overlapping subgraph selections.',
        });

        expect(
            getTourAvailability(item, context({ snapshot: { ...emptySnapshot, recentSubgraphs: [['a'], ['b', 'c']] } }))
                .enabled,
        ).toBe(true);
    });

    it('requires an ordered connected path', () => {
        const item: WalkthroughListItem = { ...baseItem, name: 'follow-a-path', title: 'Follow a Path', type: 'path' };
        const disconnected = getTourAvailability(
            item,
            context({
                snapshot: { ...emptySnapshot, pathDraftNodeIds: ['a', 'c'] },
                links: [{ origin: 'a', dest: 'b', weight: 1 }],
            }),
        );
        expect(disconnected.reason).toBe('path-invalid');
        expect(disconnected.message).toBe('Follow a Path requires at least 2 connected nodes in order.');

        expect(
            getTourAvailability(
                item,
                context({
                    snapshot: { ...emptySnapshot, pathDraftNodeIds: ['a', 'b'] },
                    links: [{ origin: 'a', dest: 'b', weight: 1 }],
                }),
            ).enabled,
        ).toBe(true);
    });

    it('maps a valid snapshot into the selection shape required by a tour', () => {
        expect(selectionForRequirement('two-nodes', { ...emptySnapshot, latestNodeIds: ['a', 'b'] })).toEqual({
            kind: 'two-nodes',
            nodeIds: ['a', 'b'],
        });
        expect(
            selectionForRequirement('two-subgraphs', {
                ...emptySnapshot,
                recentSubgraphs: [['a'], ['b']],
            }),
        ).toEqual({ kind: 'two-subgraphs', groups: { a: ['a'], b: ['b'] } });
    });

    it('keeps only the latest two distinct subgraph selections', () => {
        expect(appendRecentSubgraph([['a'], ['b']], ['a'])).toEqual([['b'], ['a']]);
        expect(appendRecentSubgraph([['a']], ['b', 'c'])).toEqual([['a'], ['b', 'c']]);
    });

    it('prefers explicit requirements and infers legacy tour types', () => {
        expect(inferTourSelectionRequirement({ ...baseItem, selectionRequirement: 'graph' })).toBe('graph');
        expect(inferTourSelectionRequirement({ ...baseItem, type: 'subgraph', name: 'legacy' })).toBe('graph');
        expect(inferTourSelectionRequirement({ ...baseItem, type: 'unknown', name: 'custom' })).toBe('dataset');
    });
});
