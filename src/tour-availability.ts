import type { DatasetCapabilities } from './tour-capabilities';
import { copy, formatTitle, plainText } from './tour/terminology';
import type { LinkItem, Terminology, TourSelection, TourSelectionRequirement, WalkthroughListItem } from './interfaces';
import { getPathLinks } from './path-metrics';
import { subgraphsOverlap } from './tour-selection';
import { routeFacts } from './tour/families/route';
import type { GraphView } from './tour/graph-view';

export type DatasetStatus = 'idle' | 'loading' | 'ready' | 'error';

export type SelectionSource = 'click' | 'lasso' | 'path';

export interface SelectionHistoryEntry {
    source: SelectionSource;
    nodeIds: string[];
}

export interface SelectionSnapshot {
    latestNodeIds: string[];
    latestSelectionSource: SelectionSource;
    recentSubgraphs: string[][];
    pathDraftNodeIds: string[];
    recentSelections: SelectionHistoryEntry[];
}

export function getSelectionHistoryLabel(source: SelectionSource): string {
    switch (source) {
        case 'lasso':
            return 'Lasso';
        case 'path':
            return 'Path';
        default:
            return 'Nodes';
    }
}

function sameMembers(ids: string[], members: ReadonlySet<string>) {
    const unique = new Set(ids);
    if (unique.size !== members.size) return false;
    for (const id of unique) if (!members.has(id)) return false;
    return true;
}

export function appendRecentSelection(
    history: SelectionHistoryEntry[],
    source: SelectionSource,
    nodeIds: string[],
): SelectionHistoryEntry[] {
    const members = new Set(nodeIds);
    const existing = history.slice(-2);
    if (members.size) {
        const different = existing.filter((entry) => entry.source !== source || !sameMembers(entry.nodeIds, members));
        return [
            ...different.slice(-1).map((entry) => ({ ...entry, nodeIds: [...entry.nodeIds] })),
            { source, nodeIds: [...members] },
        ];
    }
    return existing.map((entry) => ({ ...entry, nodeIds: [...entry.nodeIds] }));
}

/** Undo and reset change the live selection without writing a new history entry. */
export function visibleSelections(snapshot: SelectionSnapshot): SelectionHistoryEntry[] {
    if (!snapshot.latestNodeIds.length) return [];
    const { recentSelections, latestSelectionSource, latestNodeIds } = snapshot;
    return appendRecentSelection(recentSelections, latestSelectionSource, latestNodeIds).reverse();
}

export interface TourAvailabilityContext {
    datasetStatus: DatasetStatus;
    terminology?: Terminology;
    capabilities: DatasetCapabilities;
    networkOnly?: boolean;
    hasVisibleSlides: boolean;
    snapshot: SelectionSnapshot;
    links: LinkItem[];
    directed?: boolean;
    view?: GraphView;
}

export type TourAvailabilityReason =
    | 'ready'
    | 'dataset-not-ready'
    | 'unsupported-dataset'
    | 'selection-count'
    | 'selection-overlap'
    | 'path-invalid';

export interface TourAvailability {
    enabled: boolean;
    reason: TourAvailabilityReason;
    message: string;
}

function isConnectedPath({ snapshot, links, directed, view }: TourAvailabilityContext): boolean {
    const ids = snapshot.pathDraftNodeIds;
    if (ids.length < 2) return false;
    return view ? routeFacts(view, ids).valid : getPathLinks(links, ids, directed).length === ids.length - 1;
}

export function inferTourSelectionRequirement(
    item: Pick<WalkthroughListItem, 'type' | 'selectionRequirement'>,
): TourSelectionRequirement {
    if (item.selectionRequirement) return item.selectionRequirement;
    switch (item.type) {
        case 'one-node':
            return 'one-node';
        case 'two-nodes':
            return 'two-nodes';
        case 'subgraph':
        case 'graph':
            return 'graph';
        case 'two-subgraphs':
            return 'two-subgraphs';
        case 'path':
            return 'path';
        default:
            return 'dataset';
    }
}

function requiredSelectionMessage(
    title: string,
    requirement: TourSelectionRequirement,
    count: number,
    terms?: Terminology,
): string {
    switch (requirement) {
        case 'one-node':
            return plainText(copy`${title} requires exactly 1 node (currently ${count} selected).`, terms);
        case 'two-nodes':
            return plainText(copy`${title} requires exactly 2 nodes (currently ${count} selected).`, terms);
        case 'graph':
            return plainText(copy`${title} requires at least 2 selected nodes (currently ${count} selected).`, terms);
        case 'two-subgraphs':
            return plainText(copy`${title} requires two non-overlapping subgraph selections.`, terms);
        case 'path':
            return plainText(copy`${title} requires at least 2 connected nodes in order.`, terms);
        default:
            return plainText(copy`${title} requires a loaded dataset.`, terms);
    }
}

/** The network viewer supports node clicks and ordered paths, but has no region tool. */
export function isMapOnlyTour(item: Pick<WalkthroughListItem, 'type' | 'selectionRequirement'>): boolean {
    const requirement = inferTourSelectionRequirement(item);
    return requirement === 'graph' || requirement === 'two-subgraphs';
}

export function getTourAvailability(
    item: Pick<WalkthroughListItem, 'name' | 'title' | 'type' | 'selectionRequirement'>,
    context: TourAvailabilityContext,
): TourAvailability {
    if (context.datasetStatus !== 'ready') {
        return {
            enabled: false,
            reason: 'dataset-not-ready',
            message:
                context.datasetStatus === 'loading' ? 'Loading dataset…' : 'Please load a dataset to enable tours.',
        };
    }
    const { terminology } = context;
    const title = formatTitle(item.title, terminology, item.name === 'custom' || item.type === 'custom');
    if (context.networkOnly && isMapOnlyTour(item)) {
        return {
            enabled: false,
            reason: 'unsupported-dataset',
            message: plainText(
                copy`${title} requires region selection, which is unavailable in network-only Vistorian. Switch to a map dataset to use this tour.`,
                terminology,
            ),
        };
    }
    if (!context.hasVisibleSlides) {
        return {
            enabled: false,
            reason: 'unsupported-dataset',
            message: 'This tour is not supported by the current dataset.',
        };
    }

    const requirement = inferTourSelectionRequirement(item);
    const needsCount = requirement === 'one-node' || requirement === 'two-nodes' || requirement === 'graph';
    const count = needsCount ? new Set(context.snapshot.latestNodeIds).size : 0;
    if (
        (requirement === 'one-node' && count !== 1) ||
        (requirement === 'two-nodes' && count !== 2) ||
        (requirement === 'graph' && count < 2)
    ) {
        return {
            enabled: false,
            reason: 'selection-count',
            message: requiredSelectionMessage(title, requirement, count, terminology),
        };
    }
    if (requirement === 'graph' && context.snapshot.latestSelectionSource !== 'lasso') {
        return {
            enabled: false,
            reason: 'selection-count',
            message: plainText(
                copy`${title} requires a lasso selection of at least 2 nodes (currently ${count} selected).`,
                terminology,
            ),
        };
    }
    if (requirement === 'two-subgraphs') {
        if (context.snapshot.recentSubgraphs.length < 2) {
            return {
                enabled: false,
                reason: 'selection-count',
                message: requiredSelectionMessage(title, requirement, count, terminology),
            };
        }
        const [a, b] = context.snapshot.recentSubgraphs.slice(-2);
        if (subgraphsOverlap(a, b)) {
            return {
                enabled: false,
                reason: 'selection-overlap',
                message: requiredSelectionMessage(title, requirement, count, terminology),
            };
        }
    }
    if (requirement === 'path' && !isConnectedPath(context)) {
        return {
            enabled: false,
            reason: 'path-invalid',
            message: requiredSelectionMessage(title, requirement, count, terminology),
        };
    }
    return { enabled: true, reason: 'ready', message: '' };
}

export function selectionForRequirement(
    requirement: TourSelectionRequirement,
    snapshot: SelectionSnapshot,
): TourSelection | undefined {
    const ids = Array.from(new Set(snapshot.latestNodeIds));
    switch (requirement) {
        case 'one-node':
            return ids.length === 1 ? { kind: 'one-node', nodeIds: [ids[0]] } : undefined;
        case 'two-nodes':
            return ids.length === 2 ? { kind: 'two-nodes', nodeIds: [ids[0], ids[1]] } : undefined;
        case 'graph':
            return ids.length >= 2 ? { kind: 'subgraph', nodeIds: ids } : undefined;
        case 'two-subgraphs': {
            const groups = snapshot.recentSubgraphs.slice(-2);
            return groups.length === 2 && !subgraphsOverlap(groups[0], groups[1])
                ? { kind: 'two-subgraphs', groups: { a: [...groups[0]], b: [...groups[1]] } }
                : undefined;
        }
        case 'path':
            return snapshot.pathDraftNodeIds.length >= 2
                ? { kind: 'path', nodeIds: [...snapshot.pathDraftNodeIds] }
                : undefined;
        default:
            return { kind: 'none', nodeIds: [] };
    }
}

export function appendRecentSubgraph(history: string[][], ids: string[]): string[][] {
    const members = new Set(ids);
    if (!members.size) return history.slice(-2).map((group) => [...group]);
    const different = history.filter((group) => !sameMembers(group, members));
    return [...different.slice(-1).map((group) => [...group]), [...members]];
}
