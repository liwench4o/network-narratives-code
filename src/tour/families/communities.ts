import { type Content, type Family, unavailable } from '../family';
import type { GraphView } from '../graph-view';
import type { Mark, TourScene } from '../scene';
import { captionFields, copy, noun, type Copy } from '../terminology';
import { formatNumber, positionLabel, rankedIds, rankedNodes, rankOf, slidePosition } from './connectivity';
import { partition, type Partition } from './partition';
import { regionFacts } from './region';

const pluralize = require('pluralize');
interface GroupRow {
    readonly group: string;
    readonly value: number;
}
const rankings = new WeakMap<Partition, Map<string, readonly GroupRow[]>>();

interface CommunityScope {
    readonly graph: GraphView;
    readonly community: NonNullable<TourScene['community']>;
    readonly activeOnly?: boolean;
}
const activeScopes = new WeakMap<GraphView, CommunityScope>();

/** Filter inside the requested region. A link to an unselected neighbor cannot qualify a regional member. */
function communityScope(view: GraphView, ids?: readonly string[]): CommunityScope {
    const source = ids ? regionFacts(view, ids).graph : view;
    if (!view.filtered || view.policy.clustering !== 'events') {
        return { graph: source, community: { partition: partition(source), inactive: [] } };
    }
    const previous = activeScopes.get(source);
    if (previous) return previous;

    // The clustering library can group all isolates together. Keep those people in the viewer only.
    const active = new Set<string>();
    for (const { origin, dest } of source.edges) {
        if (origin === dest) continue;
        active.add(origin);
        active.add(dest);
    }
    const inactive = source.nodes.filter(({ id }) => !active.has(id)).map(({ id }) => id);
    const graph = inactive.length ? regionFacts(source, [...active]).graph : source;
    const scope = { graph, community: { partition: partition(graph), inactive }, activeOnly: true };
    activeScopes.set(source, scope);
    return scope;
}

function edgeUnit(view: GraphView, count: number): Copy {
    return view.eventNetwork ? pluralize('event', count) : noun('link', count);
}

/** Both ascending and descending ties keep the partition's original member order. */
function rankedGroups(groups: Partition, by: 'size' | 'outside', ascending: boolean) {
    let cache = rankings.get(groups);
    if (!cache) rankings.set(groups, (cache = new Map()));
    const key = by + (ascending ? '-asc' : '-desc');
    const previous = cache.get(key);
    if (previous) return previous;
    const buckets = by === 'size' ? groups.membersByCluster : groups.crossing;
    const sign = ascending ? 1 : -1;
    const order = groups.clusterOrder
        .map((group) => ({ group, value: buckets.get(group)?.length ?? 0 }))
        .sort((a, b) => sign * (a.value - b.value));
    cache.set(key, order);
    return order;
}

interface Evidence {
    readonly groups: readonly string[];
    readonly edges?: readonly string[];
    readonly leader?: string;
    readonly overview?: 'network' | 'regional';
}

function page(scope: CommunityScope, caption: Copy, evidence: Evidence): Content {
    const { graph: view, community } = scope;
    const data = community.partition;
    const { groups, edges = [], leader, overview } = evidence;
    const nodes = groups.flatMap((group) => data.membersByCluster.get(group)!);
    const clusterByNode = overview ? data.clusterByNode : new Map(nodes.map((id) => [id, data.clusterByNode.get(id)!]));
    const marks: Mark[] = groups.map((group) => ({
        key: overview === 'regional' ? 'regional-cluster' : 'cluster',
        role: 'metric',
        group,
        style: 'nodes',
        nodes: data.membersByCluster.get(group)!,
        edges: [],
    }));

    // External endpoints locate links on the map. They are not members of the focused community.
    const endpoints = new Set<string>();
    for (const id of edges) {
        const edge = view.edgeById.get(id)!;
        endpoints.add(edge.origin);
        endpoints.add(edge.dest);
    }
    if (leader !== undefined) {
        marks.push(
            { key: 'context', role: 'context', style: 'unit', nodes: [...endpoints], edges },
            { key: 'most-connected-node-cluster', role: 'metric', style: 'nodes', nodes: [leader], edges: [] },
        );
    } else if (edges.length) {
        marks.unshift({ key: 'metric', role: 'metric', style: 'unit', nodes: [...endpoints], edges });
    }
    const subject = { nodes, edges };
    return {
        kind: 'ready',
        ...captionFields(caption),
        scene: {
            community,
            clusterByNode,
            clusterOrder: data.clusterOrder,
            background: overview ? 'weighted' : leader !== undefined ? 'none' : 'unit',
            marks,
            subject,
            picking: 'marks',
            focus: overview === 'network' ? 'neutral' : subject,
            emphasis: leader !== undefined ? { nodes: [leader], edges: [] } : { nodes: [], edges },
        },
    };
}

function sizePage(scope: CommunityScope, smallest: boolean, position: number): Content {
    const { graph: view, community } = scope;
    const rows = rankedGroups(community.partition, 'size', smallest);
    const { group, value: size } = rows[position - 1];
    const { rank, tieCount } = rankOf(rows, 'value', size);
    const percent = ((100 * size) / view.nodes.length).toFixed(2);
    const label = positionLabel(rank) + (smallest ? 'smallest' : 'largest');
    const name = rank >= 3 ? 'cluster-' + group : 'cluster ' + group;
    const population = scope.activeOnly
        ? copy`the ${formatNumber(view.nodes.length)} active nodes`
        : copy`all nodes in the network`;
    const members = copy`${formatNumber(size)} ${noun('node', size)}`;
    let caption = copy`The ${label} cluster is ${name} with ${members} (${percent}% of ${population}).`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} clusters are tied for this rank.`;
    return page(scope, caption, { groups: [group] });
}

function outsidePage(scope: CommunityScope, least: boolean, position: number): Content {
    const { graph: view, community } = scope;
    const data = community.partition;
    const rows = rankedGroups(data, 'outside', least);
    const { group, value } = rows[position - 1];
    const { rank, tieCount } = rankOf(rows, 'value', value);
    const edges = data.crossing.get(group) ?? [];
    const count = formatNumber(edges.length);
    const links = edgeUnit(view, edges.length);
    const label = positionLabel(rank);
    const relative = least ? 'fewest' : 'most';
    let caption = copy`Cluster-${group} has the ${label}${relative} connections to other clusters (${count} ${links}).`;
    if (scope.activeOnly)
        caption = copy`${caption} The analysis covers ${formatNumber(view.nodes.length)} active nodes.`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} clusters are tied for this rank.`;
    return page(scope, caption, { groups: [group], edges });
}

function bridgePage(scope: CommunityScope): Content {
    const { graph: view, community } = scope;
    const data = community.partition;
    const largest = rankedGroups(data, 'size', false)[0].group;
    const ascending = rankedGroups(data, 'size', true);
    // With equal sizes both pages show the same first group. Compare two distinct representatives.
    const equal = largest === ascending[0].group;
    const smallest = ascending[equal ? 1 : 0].group;
    const edges = (data.crossing.get(largest) ?? []).filter((id) => {
        const { origin, dest } = view.edgeById.get(id)!;
        return data.clusterByNode.get(origin) === smallest || data.clusterByNode.get(dest) === smallest;
    });
    const count = formatNumber(edges.length);
    const percent = ((100 * edges.length) / view.edges.length).toFixed(2);
    const links = copy`${count} ${edgeUnit(view, edges.length)}`;
    const summary = equal
        ? copy`All clusters are the same size. Clusters ${largest} and ${smallest} share ${links}.`
        : copy`There ${edges.length === 1 ? 'is' : 'are'} ${links} connecting the largest and smallest clusters.`;
    const population = scope.activeOnly ? copy` among ${formatNumber(view.nodes.length)} active nodes` : '';
    const unit = edgeUnit(view, view.edges.length);
    const caption = copy`${summary} This corresponds to ${percent}% of all the ${unit}${population}.`;
    return page(scope, caption, { groups: [largest, smallest], edges });
}

function leaderPage(scope: CommunityScope, position: number): Content {
    const { graph: view, community } = scope;
    const field = view.policy.connectivity;
    const rows = rankedNodes(view, field);
    const row = rows[position - 1];
    const group = row && community.partition.clusterByNode.get(row.id);
    if (group === undefined) return unavailable(copy`No node is available at this connectivity rank.`);
    const { rank, tieCount } = rankOf(rows, field, row[field]);
    const name = view.nodeById.get(row.id)!.name;
    const n = row.incidentEvents;
    const detail = field === 'incidentEvents' ? copy` with ${formatNumber(n)} ${edgeUnit(view, n)}` : '';
    const population = scope.activeOnly
        ? copy`among ${formatNumber(view.nodes.length)} active nodes`
        : copy`in this network`;
    let caption = copy`The ${positionLabel(
        rank,
    )}most connected node (by degree) ${population} is ${name}${detail}, located in cluster-${group}.`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} nodes are tied for this rank.`;
    return page(scope, caption, { groups: [group], leader: row.id, edges: view.incident(row.id) });
}

const minimumGroups = (id: string) => (id === 'link-number-clusters' ? 2 : slidePosition(id));
const nodeRank = (id: string) => id.startsWith('most-connected-node-cluster');

export const communities: Family = {
    ids: [
        'node-cluster',
        'node-cluster-regional',
        'link-number-clusters',
        ...rankedIds('largest-cluster'),
        ...rankedIds('smallest-cluster'),
        ...rankedIds('most-connected-outside-cluster'),
        ...rankedIds('least-connected-outside-cluster'),
        ...rankedIds('most-connected-node-cluster'),
    ],
    support: (id) =>
        id === 'node-cluster' ? { geo: 'overview', network: 'overview' } : { geo: 'focus', network: 'focus' },
    eligible(id, view, query) {
        const { graph, community } = communityScope(view, id === 'node-cluster-regional' ? query.ids : undefined);
        const count = community.partition.clusterOrder.length;
        return nodeRank(id) ? graph.nodes.length >= slidePosition(id) && count > 0 : count >= minimumGroups(id);
    },
    resolve(id, view, query) {
        const regional = id === 'node-cluster-regional';
        const scope = communityScope(view, regional ? query.ids : undefined);
        const groups = scope.community.partition.clusterOrder;
        const n = groups.length;
        const subject = noun(regional ? 'subgraph' : 'network');
        if (!n && scope.activeOnly)
            return unavailable(copy`No visible events connect different nodes in this ${subject}.`);
        if (!n) return unavailable('No clusters are available in this graph.');
        const position = slidePosition(id);
        if (nodeRank(id)) return leaderPage(scope, position);
        const count = `${n} ${pluralize('cluster', n)}`;
        if (id === 'link-number-clusters' && n < 2)
            return unavailable('Only one cluster is available. This comparison needs at least two clusters.');
        if (n < minimumGroups(id)) return unavailable(`Only ${count} available for this ranking.`);
        if (regional || id === 'node-cluster') {
            const caption = scope.activeOnly
                ? copy`The Clauset-Newman-Moore method finds ${count} among the ${formatNumber(
                      scope.graph.nodes.length,
                  )} active nodes in this ${subject}.`
                : !regional
                ? copy`This network can be divided into ${count}, using the Clauset-Newman-Moore clustering method.`
                : view.policy.clustering === 'events'
                ? copy`This subgraph can be divided into ${count}.`
                : copy`This subgraph contains ${count}.`;
            return page(scope, caption, { groups, overview: regional ? 'regional' : 'network' });
        }
        if (id === 'link-number-clusters') return bridgePage(scope);
        if (id.includes('-outside-')) return outsidePage(scope, id.startsWith('least'), position);
        return sizePage(scope, id.startsWith('smallest'), position);
    },
};
