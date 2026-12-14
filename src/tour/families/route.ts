import type { LinkItem } from '../../interfaces';
import type { PathCandidate } from '../../path-selection';
import { observations } from '../weight-observations';
import type { GraphView } from '../graph-view';

type Ids = readonly string[];

/** Keep one ordered selection per scope. Mutating a draft must not change a previously resolved page. */
function bySelection<T>(resolve: (view: GraphView, ids: Ids) => T) {
    const active = new WeakMap<GraphView, { ids: Ids; value: T }>();
    return (view: GraphView, selection: Ids): T => {
        const previous = active.get(view);
        if (previous && previous.ids.length === selection.length && previous.ids.every((id, i) => id === selection[i]))
            return previous.value;
        const ids = [...selection];
        const value = resolve(view, ids);
        active.set(view, { ids, value });
        return value;
    };
}

interface Extreme {
    id: string;
    link: LinkItem;
    weight: number;
    ties: number;
}

function summarize(view: GraphView, links: LinkItem[], edgeIds: string[]) {
    let strongest: Extreme | undefined;
    let weakest: Extreme | undefined;
    let total = 0;
    function extreme(previous: Extreme | undefined, row: Extreme, high: boolean): Extreme {
        if (!previous || (high ? row.weight > previous.weight : row.weight < previous.weight)) return row;
        if (row.weight !== previous.weight) return previous;
        // Match the existing single-event weight highlight for tied extrema.
        const selected = row.id.localeCompare(previous.id) < 0 ? row : previous;
        return { ...selected, ties: previous.ties + 1 };
    }
    for (const [index, link] of links.entries()) {
        const weight = view.weight(edgeIds[index]);
        if (weight === undefined) return undefined;
        const row = { id: edgeIds[index], link, weight, ties: 1 };
        strongest = extreme(strongest, row, true);
        weakest = extreme(weakest, row, false);
        total += weight;
    }
    if (!strongest || !weakest) return undefined;
    return { strongest, weakest, mean: total / links.length, varied: strongest.weight !== weakest.weight };
}

function stopFacts(view: GraphView, ids: ReadonlySet<string>, nodeId: string, nextEdgeId?: string) {
    const incidentEdgeIds = view.incident(nodeId);
    const outside = new Set<string>();
    const outsideEdgeIds: string[] = [];
    let loops = 0;
    for (const id of incidentEdgeIds) {
        const edge = view.edgeById.get(id)!;
        const other = edge.origin === nodeId ? edge.dest : edge.origin;
        if (other === nodeId) loops++;
        if (ids.has(other)) continue;
        outside.add(other);
        outsideEdgeIds.push(id);
    }
    return {
        nodeId,
        degree: incidentEdgeIds.length + loops,
        hasLoop: loops > 0,
        incidentEdgeIds,
        outsideNodeIds: [...outside],
        outsideEdgeIds,
        nextEdgeId,
    };
}

export const routeFacts = bySelection((view, ids) => {
    const members = new Set(ids);
    const edgeIds: string[] = [];
    let valid = ids.length >= 2 && members.size === ids.length && ids.every((id) => view.nodeById.has(id));
    for (let i = 1; valid && i < ids.length; i++) {
        const id = view.canonical(ids[i - 1], ids[i]);
        if (id === undefined) {
            valid = false;
            edgeIds.length = 0;
        } else edgeIds.push(id);
    }
    const links = edgeIds.map((id) => view.edgeById.get(id)!);
    const stops = new Map<number, ReturnType<typeof stopFacts>>();
    let context: string[] | undefined;
    let weights: ReturnType<typeof summarize> | null = null;
    function summary() {
        if (weights === null) weights = summarize(view, links, edgeIds);
        return weights;
    }
    return {
        valid,
        edgeIds,
        links,
        get complete() {
            return !!summary();
        },
        get varied() {
            return summary()?.varied ?? false;
        },
        get strongest() {
            return summary()?.strongest;
        },
        get weakest() {
            return summary()?.weakest;
        },
        get mean() {
            return summary()?.mean;
        },
        get networkMean() {
            return observations(view).mean;
        },
        get contextEdgeIds(): Ids {
            if (!context) {
                context = [];
                if (valid)
                    for (const node of ids) {
                        for (const id of view.outgoing(node)) {
                            if (members.has(view.edgeById.get(id)!.dest)) context.push(id);
                        }
                    }
                context.sort((a, b) => view.sourceOrder(a) - view.sourceOrder(b));
            }
            return context;
        },
        stop(index: number) {
            if (!valid || ids[index] === undefined) return undefined;
            let facts = stops.get(index);
            if (!facts) {
                facts = stopFacts(view, members, ids[index], edgeIds[index]);
                stops.set(index, facts);
            }
            return facts;
        },
    };
});

/** Every eligible event is pickable. The editor lists one canonical representative per destination. */
export const routeCandidates = bySelection((view, ids) => {
    const endpoint = ids[ids.length - 1];
    const candidates: PathCandidate[] = [];
    const edgeIds: string[] = [];
    if (endpoint && view.nodeById.has(endpoint) && (ids.length === 1 || routeFacts(view, ids).valid)) {
        const used = new Set(ids);
        const events = view.directed ? view.outgoing(endpoint) : view.incident(endpoint);
        const seen = new Set<string>();
        for (const id of events) {
            const edge = view.edgeById.get(id)!;
            const nodeId = edge.origin === endpoint ? edge.dest : edge.origin;
            if (!nodeId || used.has(nodeId)) continue;
            edgeIds.push(id);
            if (seen.has(nodeId)) continue;
            seen.add(nodeId);
            const linkId = view.canonical(endpoint, nodeId)!;
            candidates.push({
                nodeId,
                label: view.nodeById.get(nodeId)?.name || nodeId,
                direction: view.directed ? 'outgoing' : 'connected',
                linkId,
                weight: view.weight(linkId),
            });
        }
        candidates.sort((a, b) => a.label.localeCompare(b.label) || a.nodeId.localeCompare(b.nodeId));
    }
    return { nodes: candidates.map((c) => c.nodeId), edgeIds, candidates };
});
