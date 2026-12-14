import type { LinkItem, NodeItem } from './interfaces';
import { getPathLinks, routeLinkIndex } from './path-metrics';
import { routeCandidates, routeFacts } from './tour/families/route';
import type { GraphView } from './tour/graph-view';
import { standaloneView } from './tour/resolve-page';

export type PathCandidateDirection = 'outgoing' | 'incoming' | 'connected';

export interface PathCandidate {
    nodeId: string;
    label: string;
    direction: PathCandidateDirection;
    linkId?: string;
    weight?: number;
}

export interface PathAppendResult {
    accepted: boolean;
    nodeIds: string[];
    reason?: 'empty-node' | 'duplicate-node' | 'not-connected';
}

export interface PathReconcileResult {
    accepted: boolean;
    nodeIds: string[];
    reason?: 'multiple-selection' | 'invalid-selection' | 'empty-node' | 'duplicate-node' | 'not-connected';
}

/** Return the selectable direct neighbours of the current path endpoint. */
export function getPathCandidates(
    pathIds: string[],
    nodes: NodeItem[],
    links: LinkItem[],
    directed = false,
    view?: GraphView,
): PathCandidate[] {
    if (!pathIds.length) return [];
    return routeCandidates(view ?? standaloneView(nodes, links, directed), pathIds).candidates;
}

/** Append one node only when it is the next legal step of the path. */
export function appendPathNode(
    pathIds: string[],
    nextId: string,
    links: LinkItem[],
    directed = false,
    view?: GraphView,
): PathAppendResult {
    const current = [...pathIds];
    if (!nextId) return { accepted: false, nodeIds: current, reason: 'empty-node' };
    if (current.includes(nextId)) return { accepted: false, nodeIds: current, reason: 'duplicate-node' };
    // A filter can remove an earlier hop while the editor is still open.
    if (view && !view.nodeById.has(nextId)) return { accepted: false, nodeIds: current, reason: 'not-connected' };
    if (current.length > 1 && !(view ? routeFacts(view, current).valid : getPathLinks(links, current, directed).length))
        return { accepted: false, nodeIds: current, reason: 'not-connected' };
    if (current.length === 0) return { accepted: true, nodeIds: [nextId] };
    const endpoint = current[current.length - 1];
    if ((view ?? routeLinkIndex(links, directed)).canonical(endpoint, nextId) === undefined)
        return { accepted: false, nodeIds: current, reason: 'not-connected' };
    return { accepted: true, nodeIds: [...current, nextId] };
}

/** Truncate to an existing path node, leaving the path untouched for unknown IDs. */
export function truncatePath(pathIds: string[], nodeId: string): string[] {
    const index = pathIds.indexOf(nodeId);
    return index < 0 ? [...pathIds] : pathIds.slice(0, index + 1);
}

/** Reconcile a renderer selection event with the last valid ordered path. */
export function reconcilePathSelection(
    previousPathIds: string[],
    incomingIds: string[],
    links: LinkItem[],
    directed = false,
    view?: GraphView,
): PathReconcileResult {
    const previous = [...previousPathIds];
    const incoming = [...incomingIds];
    if (new Set(incoming).size !== incoming.length)
        return { accepted: false, nodeIds: previous, reason: 'multiple-selection' };
    if (previous.length === 0) {
        if (incoming.length === 1) return appendPathNode([], incoming[0], links, directed, view);
        return { accepted: false, nodeIds: previous, reason: 'multiple-selection' };
    }
    if (incoming.length === previous.length && incoming.every((id, index) => id === previous[index])) {
        return { accepted: true, nodeIds: previous };
    }

    const previousSet = new Set(previous);
    const incomingSet = new Set(incoming);
    const added = incoming.filter((id) => !previousSet.has(id));
    const removed = previous.filter((id) => !incomingSet.has(id));
    if (added.length === 1 && removed.length === 0) {
        return appendPathNode(previous, added[0], links, directed, view);
    }
    if (added.length === 0 && removed.length === 1) {
        return { accepted: true, nodeIds: truncatePath(previous, removed[0]) };
    }
    return { accepted: false, nodeIds: previous, reason: 'multiple-selection' };
}
