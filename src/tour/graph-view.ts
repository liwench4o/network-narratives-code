import type { LinkItem, NodeItem } from '../interfaces';
import type { TemporalGraphLike, TemporalSummary } from '../temporal-metrics';
import { parseFiniteNumber } from '../tour-capabilities';
import type { Scope } from './scope';

export interface AnalysisPolicy {
    readonly connectivity: 'uniquePairs' | 'incidentEvents' | 'totalDegree' | 'distinctNeighbors';
    readonly density: 'orderedPairs' | 'unorderedPairs';
    readonly clustering: 'flow' | 'events';
    /** The event-rate unit belongs to the data source, independent of weighting and clustering. */
    readonly eventNetwork?: boolean;
}

type Ids = readonly string[];
export interface GraphView extends EdgeIndex {
    readonly scope: Scope;
    readonly policy: AnalysisPolicy;
    readonly eventNetwork: boolean;
    readonly directed: boolean;
    readonly nodes: readonly NodeItem[];
    readonly edges: readonly LinkItem[];
    readonly nodeById: ReadonlyMap<string, NodeItem>;
    readonly history?: TemporalSummary;
    readonly temporalGraph?: TemporalGraphLike;
    idOf(edge: LinkItem): string;
    temporalId(edge: LinkItem): string;
    readonly filtered: boolean;
}

export interface EdgeIndex {
    readonly edgeById: ReadonlyMap<string, LinkItem>;
    /** Only raw, unvalidated input can contain repeated event IDs. */
    readonly originalIds?: ReadonlyMap<string, string>;
    weight(id: string): number | undefined;
    sourceOrder(id: string): number;
    readonly connectedNodeCount: number;
    destinations(id: string): Iterable<string>;
    incoming(id: string): Ids;
    outgoing(id: string): Ids;
    incident(id: string): Ids;
    between(a: string, b: string): Ids;
    canonical(a: string, b: string): string | undefined;
}

// Array identity scopes the fallback to one dataset, even when different sessions reuse the same rows.
const sourceIds = new WeakMap<readonly LinkItem[], ReadonlyMap<LinkItem, string>>();

export function registerEdgeIds(links: readonly LinkItem[], ids: ReadonlyMap<LinkItem, string>) {
    sourceIds.set(links, ids);
}

export function getEdgeId(link: LinkItem, index: number, links?: readonly LinkItem[]): string {
    if (link.id !== undefined && link.id !== '') return String(link.id);
    if (link._lid !== undefined) return String(link._lid);
    return (links && sourceIds.get(links)?.get(link)) ?? link.origin + '->' + link.dest + '#' + index;
}

/** Prefer a measured parallel hop. A missing-only pair remains traversable for topology. */
function prefersPathEdge(
    weight: number | undefined,
    id: string,
    previousWeight: number | undefined,
    previousId: string,
): boolean {
    const next = weight ?? Infinity;
    const previous = previousWeight ?? Infinity;
    return next < previous || (next === previous && id < previousId);
}

type Pair = { ids: string[]; canonical?: string };
type Adjacency = { incoming: string[]; outgoing: string[]; incident: string[]; pairs: Map<string, Pair> };
const empty: Ids = Object.freeze([]);

export function indexView(
    graph: Pick<GraphView, 'scope' | 'policy' | 'directed' | 'nodes' | 'nodeById' | 'history' | 'temporalGraph'> & {
        edges: LinkItem[];
        weight?: GraphView['weight'];
    },
    sourceId: ReadonlyMap<LinkItem, string>,
    temporalIds?: ReadonlyMap<LinkItem, string>,
): GraphView {
    // An induced graph can contain every row in its local sourceId map and still need IDs from the parent.
    registerEdgeIds(graph.edges, sourceId);
    const index = indexEdges(graph.edges, graph.directed, sourceId, graph.weight);
    function idOf(edge: LinkItem) {
        const id = sourceId.get(edge);
        if (id === undefined || !index.edgeById.has(id)) throw new Error('Event is outside the active graph');
        return id;
    }
    return {
        ...graph,
        ...index,
        eventNetwork: graph.policy.eventNetwork ?? graph.policy.clustering === 'events',
        idOf,
        temporalId: (edge) => temporalIds?.get(edge) ?? idOf(edge),
        filtered: index.edgeById.size !== sourceId.size,
    };
}

/** Pair helpers on raw arrays and full tour views share the same lazy canonical edge selection. */
export function indexEdges(
    edges: readonly LinkItem[],
    directed: boolean,
    sourceId?: ReadonlyMap<LinkItem, string>,
    parentWeight?: EdgeIndex['weight'],
): EdgeIndex {
    const edgeById = new Map<string, LinkItem>();
    let originalIds: Map<string, string> | undefined;
    const original = (key: string) => originalIds?.get(key) ?? key;
    const order = new Map<string, number>();
    const neighbors = new Map<string, Adjacency>();
    const adjacency = (id: string): Adjacency => {
        let bucket = neighbors.get(id);
        if (!bucket) {
            bucket = { incoming: [], outgoing: [], incident: [], pairs: new Map() };
            neighbors.set(id, bucket);
        }
        return bucket;
    };
    function recordPair(from: Adjacency, to: string, id: string) {
        const pair = from.pairs.get(to);
        if (pair) pair.ids.push(id);
        else from.pairs.set(to, { ids: [id] });
    }

    // Borrow the parent reader for induced graphs. Missing observations are cached too.
    const values = new Map<string, number | undefined>();
    const weight =
        parentWeight ??
        ((id: string) => {
            if (!values.has(id)) values.set(id, parseFiniteNumber(edgeById.get(id)?.weight));
            return values.get(id);
        });

    function canonical(a: string, b: string): string | undefined {
        const pair = neighbors.get(a)?.pairs.get(b);
        if (!pair) return;
        if (pair.canonical !== undefined) return pair.canonical;
        // A count, density or membership page never needs to inspect weights.
        let chosen = pair.ids[0];
        for (let i = 1; i < pair.ids.length; i++) {
            const id = pair.ids[i];
            if (prefersPathEdge(weight(id), original(id), weight(chosen), original(chosen))) chosen = id;
        }
        return (pair.canonical = chosen);
    }

    // The full source map already contains each row in input order.
    const rows = edges.length === sourceId?.size ? sourceId.keys() : edges;
    for (const edge of rows) {
        let id = sourceId?.get(edge) ?? getEdgeId(edge, edgeById.size, edges);
        if (!sourceId && edgeById.has(id)) {
            const originalId = id;
            id += '\u0000' + edgeById.size;
            while (edgeById.has(id)) id += '\u0000';
            (originalIds ??= new Map()).set(id, originalId);
        }
        order.set(id, edgeById.size);
        edgeById.set(id, edge);
        const from = adjacency(edge.origin);
        const to = adjacency(edge.dest);
        from.outgoing.push(id);
        to.incoming.push(id);
        from.incident.push(id);
        recordPair(from, edge.dest, id);
        if (from !== to) {
            to.incident.push(id);
            if (!directed) recordPair(to, edge.origin, id);
        }
    }
    return {
        edgeById,
        originalIds,
        weight,
        destinations: (id) => neighbors.get(id)?.pairs.keys() ?? empty,
        sourceOrder: (id) => order.get(id) ?? Infinity,
        connectedNodeCount: neighbors.size,
        incoming: (id: string) => neighbors.get(id)?.incoming ?? empty,
        outgoing: (id: string) => neighbors.get(id)?.outgoing ?? empty,
        incident: (id: string) => neighbors.get(id)?.incident ?? empty,
        between: (a: string, b: string) => neighbors.get(a)?.pairs.get(b)?.ids ?? empty,
        canonical,
    };
}
