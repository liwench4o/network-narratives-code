import netClustering from 'netclustering';
import type { GraphView } from '../graph-view';

type Mode = GraphView['policy']['clustering'];
type GroupIds = ReadonlyMap<string, readonly string[]>;

export interface Partition {
    readonly clusterByNode: ReadonlyMap<string, string>;
    readonly membersByCluster: GroupIds;
    readonly clusterOrder: readonly string[];
    readonly inside: GroupIds;
    readonly crossing: GroupIds;
}

const empty: Partition = {
    clusterByNode: new Map(),
    membersByCluster: new Map(),
    clusterOrder: [],
    inside: new Map(),
    crossing: new Map(),
};
const cache = new WeakMap<GraphView, Partial<Record<Mode, Partition>>>();

interface ClusterEdge {
    source: number;
    target: number;
    count: number;
}

function flowEdges(view: GraphView, local: ReadonlyMap<string, number>) {
    const edges: ClusterEdge[] = [];
    for (const [id, { origin, dest }] of view.edgeById) {
        const count = view.weight(id);
        if (count !== undefined) edges.push({ source: local.get(origin)!, target: local.get(dest)!, count });
    }
    return edges;
}

function eventEdges(view: GraphView, local: ReadonlyMap<string, number>) {
    const edges: ClusterEdge[] = [];
    for (const [origin, source] of local) {
        // Preserve the legacy order, including ascending integer keys before other destination IDs.
        const counts: Record<string, number> = Object.create(null);
        for (const id of view.outgoing(origin)) {
            const { dest } = view.edgeById.get(id)!;
            counts[dest] = counts[dest] === undefined ? 1 : counts[dest] + (view.weight(id) || 1);
        }
        for (const [dest, count] of Object.entries(counts)) {
            edges.push({ source, target: local.get(dest)!, count });
        }
    }
    return edges;
}

function buildPartition(view: GraphView, mode: Mode): Partition {
    if (view.nodes.length < 2 || !view.edges.length) return empty;

    // netClustering writes cluster IDs on its node array and addresses endpoints by array index.
    const working = view.nodes.map(({ id }, _nid) => ({ id, _nid, cluster: undefined as string | undefined }));
    const local = new Map(working.map(({ id, _nid }) => [id, _nid]));
    const edges = mode === 'flow' ? flowEdges(view, local) : eventEdges(view, local);
    if (!edges.some(({ source, target }) => source !== target)) return empty;

    // Flows use their actual weight. Event counts retain the legacy ordered-pair metadata,
    // while the library's default missing "value" gives each pair unit weight. Weighting
    // those pairs by count would change Marie Boucher's third community and its 40 crossings.
    netClustering.cluster(working, edges, 'cluster', mode === 'flow' ? 'count' : 'value');

    const clusterByNode = new Map<string, string>();
    const membersByCluster = new Map<string, string[]>();
    const inside = new Map<string, string[]>();
    const crossing = new Map<string, string[]>();
    for (const { id, cluster } of working) {
        if (!cluster) return empty;
        clusterByNode.set(id, cluster);
        if (!membersByCluster.has(cluster)) {
            membersByCluster.set(cluster, []);
            inside.set(cluster, []);
            crossing.set(cluster, []);
        }
        membersByCluster.get(cluster)!.push(id);
    }

    // Read evidence from the scoped rows so parallel events and loops keep their original IDs.
    for (const [id, edge] of view.edgeById) {
        const from = clusterByNode.get(edge.origin)!;
        const to = clusterByNode.get(edge.dest)!;
        if (from === to) inside.get(from)!.push(id);
        else {
            crossing.get(from)!.push(id);
            crossing.get(to)!.push(id);
        }
    }
    return { clusterByNode, membersByCluster, clusterOrder: [...membersByCluster.keys()], inside, crossing };
}

export function partition(view: GraphView, mode: Mode = view.policy.clustering): Partition {
    let byMode = cache.get(view);
    if (!byMode) cache.set(view, (byMode = {}));
    return (byMode[mode] ??= buildPartition(view, mode));
}
