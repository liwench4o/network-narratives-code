import type { LinkItem, NodeItem } from './interfaces';
import { indexEdges, type EdgeIndex, type GraphView } from './tour/graph-view';

export { getEdgeId } from './tour/graph-view';
export { isPairSlide } from './tour/selection-slides';

export interface WeightedPath {
    nodeIds: string[];
    edgeIds: string[];
    hopCount: number;
    totalWeight: number;
    minimumWeight: number;
    averageWeight: number;
}

export interface PairRoute {
    readonly path: WeightedPath;
    readonly links: LinkItem[];
    readonly weights: {
        readonly complete: boolean;
        readonly varied: boolean;
        readonly minimum?: LinkItem;
        readonly ties: number;
    };
}

export type DirectedOption = boolean | { directed?: boolean } | undefined;

export type CommonNeighborDirection = 'both' | 'outgoing' | 'incoming';

export interface CommonNeighborOptions {
    /** Explicit relation direction; defaults to outgoing for directed graphs. */
    direction?: CommonNeighborDirection;
    directed?: boolean;
}

export interface ShortestPathUnion {
    count: number;
    hopCount: number;
    nodeIds: string[];
    edgeIds: string[];
}

interface PathEdge {
    from: string;
    to: string;
    edgeId: string;
    weight: number;
    measured: boolean;
    order: number;
    link: LinkItem;
}

interface CandidatePath {
    nodeIds: string[];
    edges: PathEdge[];
}

type NodeIndex = ReadonlyMap<string, NodeItem>;

interface GraphIndex {
    nodes: NodeIndex;
    outgoing(from: string): readonly PathEdge[];
}

interface SearchOptions {
    bannedNodes?: Set<string>;
    bannedEdges?: Set<string>;
}

function isDirected(option: DirectedOption): boolean {
    return typeof option === 'boolean' ? option : Boolean(option?.directed);
}

function edgeKey(from: string, to: string): string {
    return from + '\u0000' + to;
}

function compareNodeIds(left: string[], right: string[]): number {
    const leftKey = left.join('\u0000');
    const rightKey = right.join('\u0000');
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}

function compareEdges(left: PathEdge, right: PathEdge): number {
    return (
        left.to.localeCompare(right.to) ||
        left.weight - right.weight ||
        left.edgeId.localeCompare(right.edgeId) ||
        left.order - right.order
    );
}

function pathEdge(index: EdgeIndex, from: string, to: string): PathEdge | undefined {
    const edgeId = index.canonical(from, to);
    if (edgeId === undefined) return;
    const weight = index.weight(edgeId);
    return {
        from,
        to,
        edgeId: index.originalIds?.get(edgeId) ?? edgeId,
        weight: weight ?? 0,
        measured: weight !== undefined,
        order: index.sourceOrder(edgeId),
        link: index.edgeById.get(edgeId)!,
    };
}

function nodeIndex(nodes: readonly NodeItem[]): NodeIndex {
    return new Map(nodes.map((node) => [node.id, node]));
}

/** Materialize hops only when BFS reaches their source. Raw callers may supply a subset of nodes. */
function buildIndex(nodes: NodeIndex, index: EdgeIndex): GraphIndex {
    const adjacency = new Map<string, PathEdge[]>();
    return {
        nodes,
        outgoing(from) {
            const cached = adjacency.get(from);
            if (cached) return cached;
            const edges: PathEdge[] = [];
            for (const to of index.destinations(from)) {
                if (nodes.has(to)) edges.push(pathEdge(index, from, to)!);
            }
            adjacency.set(from, edges);
            return edges;
        },
    };
}

function pathWeight(path: CandidatePath): number {
    return path.edges.reduce((sum, edge) => sum + edge.weight, 0);
}

function compareCandidates(left: CandidatePath, right: CandidatePath): number {
    if (left.edges.length !== right.edges.length) return left.edges.length - right.edges.length;
    const weightDifference = pathWeight(left) - pathWeight(right);
    if (weightDifference !== 0) return weightDifference;
    const nodeOrder = compareNodeIds(left.nodeIds, right.nodeIds);
    if (nodeOrder !== 0) return nodeOrder;
    return left.edges
        .map((edge) => edge.edgeId)
        .join('\u0000')
        .localeCompare(right.edges.map((edge) => edge.edgeId).join('\u0000'));
}

function pathToResult(path: CandidatePath): WeightedPath {
    const weights = path.edges.map((edge) => edge.weight);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    return {
        nodeIds: [...path.nodeIds],
        edgeIds: path.edges.map((edge) => edge.edgeId),
        hopCount: path.edges.length,
        totalWeight,
        minimumWeight: weights.length === 0 ? 0 : Math.min(...weights),
        averageWeight: weights.length === 0 ? 0 : totalWeight / weights.length,
    };
}

function emptyShortestPathUnion(): ShortestPathUnion {
    return { count: 0, hopCount: 0, nodeIds: [], edgeIds: [] };
}

/**
 * Record every predecessor on the next BFS layer, including equal-hop ties.
 * Once the target layer is reached all its incoming steps are known. Walking
 * these lists backwards needs neither a reversed graph nor a second search.
 */
function searchDistances(index: GraphIndex, sourceId: string, targetId: string, options: SearchOptions = {}) {
    if (!index.nodes.has(sourceId) || !index.nodes.has(targetId)) return;
    if (options.bannedNodes?.has(sourceId) || options.bannedNodes?.has(targetId)) return;
    const distance = new Map([[sourceId, 0]]);
    const predecessors = new Map<string, PathEdge[]>();
    const order = [sourceId];
    for (let head = 0; head < order.length; head++) {
        const current = order[head];
        const layer = distance.get(current)!;
        if (layer === distance.get(targetId)) break;
        for (const edge of index.outgoing(current)) {
            if (options.bannedNodes?.has(edge.to) || options.bannedEdges?.has(edgeKey(edge.from, edge.to))) continue;
            const known = distance.get(edge.to);
            if (known === undefined) {
                distance.set(edge.to, layer + 1);
                predecessors.set(edge.to, [edge]);
                order.push(edge.to);
            } else if (known === layer + 1) predecessors.get(edge.to)!.push(edge);
        }
    }
    const hopCount = distance.get(targetId);
    if (hopCount === undefined) return;
    return { index, sourceId, targetId, order, predecessors, hopCount };
}

type Search = ReturnType<typeof searchDistances>;

function bestPath(search: Search): CandidatePath | undefined {
    if (!search) return;
    const { sourceId, targetId, order, predecessors } = search;
    const minWeight = new Map([[targetId, 0]]);
    const next = new Map<string, PathEdge>();
    for (let i = order.length - 1; i > 0; i--) {
        const suffix = minWeight.get(order[i]);
        if (suffix === undefined) continue;
        for (const edge of predecessors.get(order[i])!) {
            const value = edge.weight + suffix;
            const best = minWeight.get(edge.from);
            if (
                best === undefined ||
                value < best ||
                (value === best && compareEdges(edge, next.get(edge.from)!) < 0)
            ) {
                minWeight.set(edge.from, value);
                next.set(edge.from, edge);
            }
        }
    }
    const nodeIds = [sourceId];
    const edges: PathEdge[] = [];
    for (let current = sourceId; current !== targetId; ) {
        const edge = next.get(current)!;
        edges.push(edge);
        current = edge.to;
        nodeIds.push(current);
    }
    return { nodeIds, edges };
}

// Standalone find* helpers still accept arrays that callers edit in place.
function searchRows(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    option: DirectedOption,
) {
    const byId = nodeIndex(nodes);
    if (!byId.has(sourceId) || !byId.has(targetId)) return;
    const index = buildIndex(byId, indexEdges(links, isDirected(option)));
    return searchDistances(index, sourceId, targetId);
}

export function findShortestPath(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    directedOrOptions?: DirectedOption,
): WeightedPath | undefined {
    const result = bestPath(searchRows(nodes, links, sourceId, targetId, directedOrOptions));
    return result ? pathToResult(result) : undefined;
}

/** Yen-style loopless K shortest node-sequence paths. */
export function findKShortestPaths(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    k: number,
    directedOrOptions?: DirectedOption,
): WeightedPath[] {
    if (k <= 0) return [];
    const search = searchRows(nodes, links, sourceId, targetId, directedOrOptions);
    return alternatives(search, k).map(pathToResult);
}

function alternatives(search: Search, k: number): CandidatePath[] {
    if (!search) return [];
    const { index, sourceId, targetId } = search;
    const first = bestPath(search);
    if (!first) return [];
    if (sourceId === targetId) return [first];
    const accepted: CandidatePath[] = [first];
    const candidates: CandidatePath[] = [];
    const seenCandidates = new Set([first.nodeIds.join('\u0000')]);
    for (let rank = 1; rank < k; rank += 1) {
        const previous = accepted[rank - 1];
        for (let spurIndex = 0; spurIndex < previous.nodeIds.length - 1; spurIndex += 1) {
            const rootNodes = previous.nodeIds.slice(0, spurIndex + 1);
            const rootEdges = previous.edges.slice(0, spurIndex);
            const bannedNodes = new Set(rootNodes.slice(0, -1));
            const bannedEdges = new Set<string>();
            accepted.forEach((path) => {
                if (
                    path.nodeIds.length > spurIndex &&
                    rootNodes.every((id, index) => path.nodeIds[index] === id) &&
                    path.edges[spurIndex]
                )
                    bannedEdges.add(edgeKey(path.edges[spurIndex].from, path.edges[spurIndex].to));
            });
            const spur = bestPath(
                searchDistances(index, rootNodes[rootNodes.length - 1], targetId, {
                    bannedNodes,
                    bannedEdges,
                }),
            );
            if (!spur) continue;
            const candidate: CandidatePath = {
                nodeIds: [...rootNodes.slice(0, -1), ...spur.nodeIds],
                edges: [...rootEdges, ...spur.edges],
            };
            const key = candidate.nodeIds.join('\u0000');
            if (!seenCandidates.has(key)) {
                seenCandidates.add(key);
                candidates.push(candidate);
            }
        }
        candidates.sort(compareCandidates);
        const next = candidates.shift();
        if (!next) break;
        accepted.push(next);
    }
    return accepted.slice(0, k);
}

/**
 * Return the union of every equal-hop shortest path between two nodes.
 *
 * Paths are represented by node sequences and parallel links are canonicalised
 * by buildIndex, matching findShortestPath/countShortestPaths. The union is
 * computed from the shortest-path DAG rather than enumerating paths, so a
 * highly branching graph remains bounded by its node and edge counts.
 */
export function findShortestPathUnion(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    directedOrOptions?: DirectedOption,
): ShortestPathUnion {
    return collectUnion(searchRows(nodes, links, sourceId, targetId, directedOrOptions));
}

function collectUnion(search: Search): ShortestPathUnion {
    if (!search) return emptyShortestPathUnion();
    const { sourceId, targetId, order, predecessors, hopCount } = search;
    const counts = new Map([[targetId, 1]]);
    const edgeIds = new Set<string>();
    for (let i = order.length - 1; i > 0; i--) {
        const suffixes = counts.get(order[i]);
        if (suffixes === undefined) continue;
        for (const edge of predecessors.get(order[i])!) {
            edgeIds.add(edge.edgeId);
            counts.set(edge.from, (counts.get(edge.from) ?? 0) + suffixes);
        }
    }
    return {
        count: counts.get(sourceId)!,
        hopCount,
        nodeIds: Array.from(counts.keys()).sort((left, right) => left.localeCompare(right)),
        edgeIds: Array.from(edgeIds).sort((left, right) => left.localeCompare(right)),
    };
}

/** Resolve an ordered node sequence to the same canonical links used by path search. */
export function resolveOrderedPath(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    nodeIds: string[],
    directedOrOptions?: DirectedOption,
): WeightedPath | undefined {
    if (!nodeIds.length || new Set(nodeIds).size !== nodeIds.length) return undefined;
    const known = nodeIndex(nodes);
    if (nodeIds.some((id) => !known.has(id))) return undefined;
    const index = routeLinkIndex(links, directedOrOptions);
    const edges: PathEdge[] = [];
    for (let position = 1; position < nodeIds.length; position += 1) {
        const edge = index.edge(nodeIds[position - 1], nodeIds[position]);
        if (!edge) return undefined;
        edges.push(edge);
    }
    return pathToResult({ nodeIds: [...nodeIds], edges });
}

/** Count shortest node sequences; parallel links are intentionally collapsed. */
export function countShortestPaths(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    directedOrOptions?: DirectedOption,
): number {
    return findShortestPathUnion(nodes, links, sourceId, targetId, directedOrOptions).count;
}

// Link-only compatibility calls have no node table. Reuse a single index per immutable input and direction.
interface RouteIndex {
    edge(a: string, b: string): PathEdge | undefined;
    canonical(a: string, b: string): string | undefined;
    edgeById: ReadonlyMap<string, LinkItem>;
}
const rawRoutes = new WeakMap<readonly LinkItem[], Map<boolean, RouteIndex>>();

export function routeLinkIndex(links: readonly LinkItem[], option?: DirectedOption): RouteIndex {
    const directed = isDirected(option);
    let versions = rawRoutes.get(links);
    if (!versions) rawRoutes.set(links, (versions = new Map()));
    const previous = versions.get(directed);
    if (previous) return previous;
    const index = indexEdges(links, directed);
    const { originalIds } = index;
    const result = {
        edgeById: originalIds
            ? new Map([...index.edgeById].map(([key, edge]) => [originalIds.get(key) ?? key, edge]))
            : index.edgeById,
        edge: (a: string, b: string) => pathEdge(index, a, b),
        canonical(a: string, b: string) {
            const id = index.canonical(a, b);
            return id === undefined ? undefined : originalIds?.get(id) ?? id;
        },
    };
    versions.set(directed, result);
    return result;
}

/** A missing leg invalidates the entire route. Never shift a later link into the missing position. */
export function getPathLinks(
    links: readonly LinkItem[],
    path: WeightedPath | string[],
    directedOrOptions?: DirectedOption,
): LinkItem[] {
    const ids = Array.isArray(path) ? path : path.nodeIds;
    const explicit = Array.isArray(path) ? undefined : path.edgeIds;
    if (ids.length < 2 || new Set(ids).size !== ids.length || (explicit && explicit.length !== ids.length - 1))
        return [];
    const directed = isDirected(directedOrOptions);
    const index = routeLinkIndex(links, directed);
    const result: LinkItem[] = [];
    for (let i = 1; i < ids.length; i++) {
        const from = ids[i - 1],
            to = ids[i];
        const id = explicit ? explicit[i - 1] : index.canonical(from, to);
        const link = id === undefined ? undefined : index.edgeById.get(id);
        if (
            !link ||
            !((link.origin === from && link.dest === to) || (!directed && link.origin === to && link.dest === from))
        )
            return [];
        result.push(link);
    }
    return result;
}

/** Return links directly connecting the supplied pair under the requested direction policy. */
export function getDirectLinks(
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    directedOrOptions?: DirectedOption,
): LinkItem[] {
    const directed = isDirected(directedOrOptions);
    return links.filter(
        (link) =>
            (link.origin === sourceId && link.dest === targetId) ||
            (!directed && link.origin === targetId && link.dest === sourceId),
    );
}

/** Gather only incident candidates, preserving the original order of parallel and reciprocal events. */
function commonNeighbors(links: Iterable<LinkItem>, a: string, b: string, options: CommonNeighborOptions = {}) {
    const direction = options.direction ?? (options.directed ? 'outgoing' : 'both');
    const first = new Set<string>();
    const second = new Set<string>();
    const candidates: { neighbor: string; link: LinkItem }[] = [];
    for (const link of links) {
        const { origin, dest } = link;
        const fromPair = origin === a || origin === b;
        const toPair = dest === a || dest === b;
        if (fromPair === toPair) continue;
        if (fromPair ? direction === 'incoming' : direction === 'outgoing') continue;
        const endpoint = fromPair ? origin : dest;
        const neighbor = fromPair ? dest : origin;
        if (endpoint === a) first.add(neighbor);
        if (endpoint === b) second.add(neighbor);
        candidates.push({ neighbor, link });
    }
    return {
        ids: [...first].filter((id) => second.has(id)).sort((x, y) => x.localeCompare(y)),
        get links() {
            return candidates
                .filter(({ neighbor }) => first.has(neighbor) && second.has(neighbor))
                .map(({ link }) => link);
        },
    };
}

export function getCommonNeighbors(
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    options: CommonNeighborOptions = {},
): string[] {
    return commonNeighbors(links, sourceId, targetId, options).ids;
}

export function getCommonNeighborLinks(
    links: readonly LinkItem[],
    sourceId: string,
    targetId: string,
    options: CommonNeighborOptions = {},
): LinkItem[] {
    return commonNeighbors(links, sourceId, targetId, options).links;
}

/** Merge two source-ordered buckets without sorting or visiting the rest of the graph. */
function* incidentLinks(index: EdgeIndex, a: string, b: string) {
    const first = index.incident(a);
    const second = index.incident(b);
    let i = 0;
    let j = 0;
    while (i < first.length || j < second.length) {
        const left = i < first.length ? index.sourceOrder(first[i]) : Infinity;
        const right = j < second.length ? index.sourceOrder(second[j]) : Infinity;
        const id = left <= right ? first[i] : second[j];
        if (left <= right) i++;
        if (right <= left) j++;
        yield index.edgeById.get(id)!;
    }
}

/** A loop contributes both an incoming and outgoing incidence. Rank once for all endpoint choices. */
function degreeStats(nodes: NodeIndex, index: EdgeIndex) {
    const total = (id: string) => index.incoming(id).length + index.outgoing(id).length;
    const counts = new Map<number, number>();
    for (const id of nodes.keys()) {
        const degree = total(id);
        counts.set(degree, (counts.get(degree) ?? 0) + 1);
    }
    const ranks = new Map<number, number>();
    let rank = 1;
    for (const degree of [...counts.keys()].sort((a, b) => b - a)) {
        ranks.set(degree, rank);
        rank += counts.get(degree)!;
    }
    return (id: string) => {
        const degree = nodes.has(id) ? total(id) : 0;
        const incoming = index.incoming(id).length;
        return {
            degree,
            incoming,
            outgoing: degree - incoming,
            rank: ranks.get(degree) ?? rank,
            tied: (counts.get(degree) ?? 0) > Number(nodes.has(id)),
            hasLoop: index.between(id, id).length > 0,
        };
    };
}

function routeEvidence(path: WeightedPath, candidate: CandidatePath): PairRoute {
    const links = candidate.edges.map((edge) => edge.link);
    const complete = links.length > 0 && candidate.edges.every((edge) => edge.measured);
    // For tied minima use the same stable event ID order as the other weight highlights.
    const minima = complete ? candidate.edges.filter((edge) => edge.weight === path.minimumWeight) : [];
    const varied = complete && minima.length < links.length;
    minima.sort((a, b) => a.edgeId.localeCompare(b.edgeId));
    return { path, links, weights: { complete, varied, minimum: minima[0]?.link, ties: minima.length } };
}

/** Only raw callers need to build an event index. Tour pages borrow the scoped view's buckets. */
function pairGraph(nodes: readonly NodeItem[], links: readonly LinkItem[], directed: boolean, view?: GraphView) {
    let byId = view?.nodeById;
    let events: EdgeIndex | undefined = view;
    let search: GraphIndex | undefined;
    let stats: ReturnType<typeof degreeStats> | undefined;
    return {
        get nodes() {
            return (byId ??= nodeIndex(nodes));
        },
        get events() {
            return (events ??= indexEdges(links, directed));
        },
        get search() {
            return (search ??= buildIndex(this.nodes, this.events));
        },
        get stats() {
            return (stats ??= degreeStats(this.nodes, this.events));
        },
    };
}

/** The display limit on alternatives must never limit the equal-hop count or its highlight. */
function analyzePair(graph: ReturnType<typeof pairGraph>, a: string, b: string) {
    // Cache a failed search as well. Only alternatives with spur bans need another BFS.
    let search: Search | null = null;
    function distances() {
        if (search === null) search = searchDistances(graph.search, a, b);
        return search;
    }
    let candidates: CandidatePath[] | undefined;
    const routes: PairRoute[] = [];
    let paths: WeightedPath[] | undefined;
    let union: ShortestPathUnion | undefined;
    let neighbors: ReturnType<typeof commonNeighbors> | undefined;
    const shared = () => (neighbors ??= commonNeighbors(incidentLinks(graph.events, a, b), a, b));
    let commonLinks: LinkItem[] | undefined;
    let direct: LinkItem[] | undefined;
    let source: ReturnType<typeof graph.stats> | undefined;
    let target: ReturnType<typeof graph.stats> | undefined;
    return {
        node: (id: string) => graph.nodes.get(id),
        get source() {
            return (source ??= graph.stats(a));
        },
        get target() {
            return (target ??= graph.stats(b));
        },
        get paths() {
            if (!paths) {
                candidates = alternatives(distances(), 4);
                paths = candidates.map(pathToResult);
            }
            return paths;
        },
        route(rank = 0): PairRoute | undefined {
            const path = this.paths[rank];
            return path && (routes[rank] ??= routeEvidence(path, candidates![rank]));
        },
        get union() {
            return (union ??= collectUnion(distances()));
        },
        get count() {
            return this.union.count;
        },
        get common() {
            return shared().ids;
        },
        get commonLinks() {
            return (commonLinks ??= shared().links);
        },
        get direct() {
            const { between, edgeById } = graph.events;
            return (direct ??= between(a, b).map((id) => edgeById.get(id)!));
        },
        get directWeight() {
            const ids = graph.events.between(a, b);
            return ids.length === 1 ? graph.events.weight(ids[0]) : undefined;
        },
    };
}

// Each immutable graph and direction owns one active selection, never a table of all ordered pairs.
interface PairCache {
    graph: ReturnType<typeof pairGraph>;
    active?: { a: string; b: string; analysis: ReturnType<typeof analyzePair> };
}
const pairIndexes = new WeakMap<readonly LinkItem[], WeakMap<readonly NodeItem[], Map<boolean, PairCache>>>();

export function getPairAnalysis(
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    a: string,
    b: string,
    directed: boolean,
) {
    return pairAnalysis({ nodes, edges: links, directed }, a, b);
}

export type PairInput = GraphView | Pick<GraphView, 'nodes' | 'edges' | 'directed'>;

export function pairAnalysis(graph: PairInput, a: string, b: string) {
    const { nodes, edges: links, directed } = graph;
    const view = 'nodeById' in graph ? graph : undefined;
    let byNodes = pairIndexes.get(links);
    if (!byNodes) pairIndexes.set(links, (byNodes = new WeakMap()));
    let byDirection = byNodes.get(nodes);
    if (!byDirection) byNodes.set(nodes, (byDirection = new Map()));
    let cache = byDirection.get(directed);
    if (!cache) byDirection.set(directed, (cache = { graph: pairGraph(nodes, links, directed, view) }));
    if (cache.active?.a === a && cache.active.b === b) return cache.active.analysis;
    const analysis = analyzePair(cache.graph, a, b);
    cache.active = { a, b, analysis };
    return analysis;
}
