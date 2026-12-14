import type { LinkItem, NodeItem } from '../interfaces';
import { hasTemporalData, historyScope, type TemporalGraphLike, type TemporalSummary } from '../temporal-metrics';
import { getEdgeId, registerEdgeIds, indexView, type AnalysisPolicy, type GraphView } from './graph-view';
import { normalizeScope, scopedEdges, type Scope } from './scope';

export interface TourSession {
    readonly nodes: NodeItem[];
    readonly edges: LinkItem[];
    readonly nodeById: ReadonlyMap<string, NodeItem>;
    readonly directed: boolean;
    readonly temporalGraph?: TemporalGraphLike;
    history(types: readonly string[]): TemporalSummary | undefined;
    view(scope: Scope): GraphView;
    /** Legacy consumers need the original row references but not the adjacency index. */
    links(scope: Scope): LinkItem[];
}

interface CachedScope {
    key: string;
    scope: Scope;
    links: LinkItem[];
    history?: TemporalSummary;
    view?: GraphView;
}

/** One session per immutable data version. A brush replaces only the last visible scope. */
export function createTourSession(
    nodes: NodeItem[],
    edges: LinkItem[],
    directed: boolean,
    policy: AnalysisPolicy = {
        connectivity: 'totalDegree',
        density: directed ? 'orderedPairs' : 'unorderedPairs',
        clustering: 'flow',
    },
    graph?: TemporalGraphLike,
): TourSession {
    const cache = new Map<Scope['kind'], CachedScope>();
    const temporalGraph = graph && hasTemporalData(graph) ? graph : undefined;
    let nodeIndex: ReadonlyMap<string, NodeItem> | undefined;
    function indexNodes() {
        const nodeById = new Map<string, NodeItem>();
        for (const node of nodes) {
            const { id } = node;
            if (nodeById.has(id)) throw new Error(`Duplicate tour node ID: ${id}`);
            nodeById.set(id, node);
        }
        return nodeById;
    }

    let dataset: ReturnType<typeof indexDataset> | undefined;
    function indexDataset() {
        const nodeById = (nodeIndex ??= indexNodes());
        const sourceId = new Map<LinkItem, string>();
        const temporalIds = temporalGraph && new Map<LinkItem, string>();
        const ids = new Set<string>();
        edges.forEach((edge, index) => {
            const id = getEdgeId(edge, index, edges);
            if (ids.has(id) || sourceId.has(edge)) throw new Error(`Duplicate tour edge ID: ${id}`);
            for (const endpoint of [edge.origin, edge.dest]) {
                if (!nodeById.has(endpoint)) throw new Error(`Unknown tour endpoint: ${endpoint}`);
            }
            ids.add(id);
            sourceId.set(edge, id);
            const row = edge._lid ?? index;
            temporalIds?.set(edge, String(temporalGraph?.linkArrays?.id?.[row] ?? row));
        });
        return { nodeById, sourceId, temporalIds };
    }
    function resolve(input: Scope): CachedScope {
        const scope = normalizeScope(input);
        const key = JSON.stringify(scope);
        const previous = cache.get(scope.kind);
        if (previous?.key === key) return previous;
        const timeline =
            scope.kind === 'history' && temporalGraph ? historyScope(temporalGraph, scope.types, edges) : undefined;
        const links = timeline?.links ?? scopedEdges(edges, scope);
        const result: CachedScope = {
            key,
            scope,
            history: timeline?.summary.totalLinkCount ? timeline.summary : undefined,
            links: links.length === edges.length ? edges : links,
        };
        if (result.links !== edges) registerEdgeIds(result.links, (dataset ??= indexDataset()).sourceId);
        cache.set(scope.kind, result);
        return result;
    }
    return {
        nodes,
        edges,
        directed,
        temporalGraph: graph,
        get nodeById() {
            return (nodeIndex ??= indexNodes());
        },
        history: (types) => resolve({ kind: 'history', types }).history,
        links: (scope) => resolve(scope).links,
        view(scope) {
            const entry = resolve(scope);
            if (!entry.view) {
                const { nodeById, sourceId, temporalIds } = (dataset ??= indexDataset());
                entry.view = indexView(
                    {
                        scope: entry.scope,
                        nodes,
                        edges: entry.links,
                        directed,
                        policy,
                        nodeById,
                        history: entry.history,
                        temporalGraph: entry.scope.kind === 'history' ? temporalGraph : undefined,
                    },
                    sourceId,
                    temporalIds,
                );
            }
            return entry.view;
        },
    };
}
