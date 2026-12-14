import { observations, type Observation } from '../weight-observations';
import { metric, unavailable, type Family } from '../family';
import type { GraphView } from '../graph-view';
import { copy, type Copy } from '../terminology';
import {
    countEvents,
    formatNumber,
    nodeFacts,
    positionLabel,
    rankedIds,
    rankedNodes,
    rankOf,
    slidePosition,
    type NodeFacts,
} from './connectivity';

/** Eligibility needs a count, not a sorted ranking. */
export function observationCount(view: GraphView, ids?: readonly string[]) {
    return observations(view, ids).rows.length;
}

export function weightTotal(view: GraphView) {
    return observations(view).total;
}

/** Reverse runs of equal weight as units so both rankings preserve original event order. */
export function rankedEdges(view: GraphView, order: 'asc' | 'desc' = 'asc', ids?: readonly string[]) {
    const data = observations(view, ids);
    const rows = (data.ascending ??= data.rows.slice().sort((a, b) => a.weight - b.weight));
    if (order === 'asc') return rows;
    if (data.descending) return data.descending;
    const descending: Observation[] = [];
    for (let end = rows.length; end > 0; ) {
        let first = end - 1;
        while (first && rows[first - 1].weight === rows[end - 1].weight) first--;
        for (let i = first; i < end; i++) descending.push(rows[i]);
        end = first;
    }
    data.descending = descending;
    return data.descending;
}

export function medianFact(view: GraphView) {
    const rows = rankedEdges(view);
    if (!rows.length) return undefined;
    const lo = rows[Math.floor((rows.length - 1) / 2)];
    const hi = rows[Math.floor(rows.length / 2)];
    return { value: (lo.weight + hi.weight) / 2, edgeIds: lo === hi ? [lo.id] : [lo.id, hi.id] };
}

function observationPage(view: GraphView, caption: Copy, key: string, edges: readonly string[]) {
    const endpoints = new Set<string>();
    for (const id of edges) {
        const edge = view.edgeById.get(id)!;
        endpoints.add(edge.origin);
        endpoints.add(edge.dest);
    }
    return metric(view, caption, {
        key,
        style: 'weighted',
        edges,
        emphasizedNodes: [...endpoints],
        emphasizedEdges: edges,
    });
}

function edgeRank(id: string, view: GraphView) {
    const highest = id.startsWith('strongest');
    const rows = rankedEdges(view, highest ? 'desc' : 'asc');
    const position = slidePosition(id);
    const item = rows[position - 1];
    if (!item) return unavailable(copy`No link with a finite weight is available at this rank.`);
    const edge = view.edgeById.get(item.id)!;
    const origin = view.nodeById.get(edge.origin)!.name;
    const dest = view.nodeById.get(edge.dest)!.name;
    const { rank, tieCount } = rankOf(rows, 'weight', item.weight);
    const label = positionLabel(rank) + (highest ? 'highest' : 'lowest');
    let caption = copy`The link with the ${label} link weight (${formatNumber(
        item.weight,
    )}) connects ${origin} and ${dest}.`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} links are tied for this rank.`;
    return observationPage(view, caption, highest ? 'strongest-flow' : 'weakest-flow', [item.id]);
}

type Direction = 'incoming' | 'outgoing';
interface Endpoints {
    ids: Set<string>;
    high?: readonly NodeFacts[];
    lowCount?: number;
}
const endpoints = new WeakMap<GraphView, Map<string, Endpoints>>();

/** Highest ranks use the first measured appearance. Event counts include every event. */
function directionalEndpoints(view: GraphView, direction: Direction, byCount: boolean) {
    let cache = endpoints.get(view);
    if (!cache) endpoints.set(view, (cache = new Map()));
    const key = direction + (byCount ? 'Count' : 'Weight');
    const cached = cache.get(key);
    if (cached) return cached;
    const ids = new Set<string>();
    const field = direction === 'incoming' ? 'dest' : 'origin';
    const edges = byCount ? view.edgeById.keys() : observations(view).edgeIds;
    for (const id of edges) ids.add(view.edgeById.get(id)![field]);
    const result: Endpoints = { ids };
    cache.set(key, result);
    return result;
}

const directionOf = (id: string): Direction =>
    id.includes('-incoming-') || id.endsWith('-gain') ? 'incoming' : 'outgoing';

function directionalRank(id: string, view: GraphView, byCount: boolean) {
    const direction = directionOf(id);
    const field = `${direction}${byCount ? 'Count' : 'Weight'}` as const;
    const low = id.startsWith('node-least-');
    const position = slidePosition(id);
    let rows: readonly NodeFacts[];
    if (low) {
        rows = rankedNodes(view, field, 'asc');
    } else {
        const candidates = directionalEndpoints(view, direction, byCount);
        rows = candidates.high ??= Array.from(candidates.ids, (node) => nodeFacts(view, node)).sort(
            (a, b) => b[field] - a[field],
        );
    }
    const node = rows[position - 1];
    if (!node) return unavailable(copy`No node is available at this directional rank.`);
    const name = view.nodeById.get(node.id)!.name;
    const { rank, tieCount } = rankOf(rows, field, node[field]);
    const label = positionLabel(rank) + (low ? 'lowest' : 'highest');
    const unit = node[field] === 1 ? 'event' : 'events';
    // The two legacy "largest" pages rank gross totals. Net differences belong to node-link-gain/loss.
    let caption = byCount
        ? copy`${name} has ${formatNumber(node[field])} ${direction} ${unit}, the ${label} count in the network.`
        : copy`${name} is the node with the ${label} total ${direction} link weight (${formatNumber(node[field])}).`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} nodes are tied for this rank.`;
    return metric(view, caption, {
        nodes: [node.id],
        edges: byCount ? view[direction](node.id) : observations(view, view[direction](node.id)).edgeIds,
        emphasizedNodes: [node.id],
        key: `${low ? 'least' : 'most'}-${direction === 'incoming' ? 'in' : 'out'}-flow-node`,
        style: id.startsWith('largest-') ? 'weighted' : 'unit',
        background: 'weighted',
    });
}

function netFlow(view: GraphView, gain: boolean) {
    const nodes = view.nodes
        .map(({ id }) => nodeFacts(view, id))
        .filter((row) => (gain ? row.netWeight > 0 : row.netWeight < 0))
        .map(({ id }) => id);
    const percentage = view.nodes.length ? (nodes.length / view.nodes.length) * 100 : 0;
    const count = copy`${formatNumber(nodes.length)} of ${formatNumber(view.nodes.length)} nodes (${percentage.toFixed(
        1,
    )}%)`;
    const balance = gain ? copy`more incoming than outgoing weight` : copy`more outgoing than incoming weight`;
    const caption = copy`${count} ${nodes.length === 1 ? 'has' : 'have'} a net flow ${
        gain ? 'gain' : 'loss'
    } (${balance}).`;
    return metric(view, caption, { nodes, emphasizedNodes: nodes, style: 'nodes', background: 'weighted' });
}

const overviews = ['total-link-weight', 'average-link-weight'];
const extremes = [...rankedIds('strongest-link'), ...rankedIds('weakest-link')];
const net = ['node-link-gain', 'node-link-loss'];
const directional = [
    ...net,
    'largest-link-gain',
    'largest-link-loss',
    ...rankedIds('node-most-incoming-link'),
    ...rankedIds('node-least-incoming-link'),
    ...rankedIds('node-most-outgoing-link'),
    ...rankedIds('node-least-outgoing-link'),
];

export const weights: Family = {
    ids: [...overviews, 'median-link-weight', ...extremes, ...directional],
    support(id) {
        return overviews.includes(id) ? { geo: 'overview', network: 'overview' } : { geo: 'focus', network: 'focus' };
    },
    eligible(id, view, query) {
        if (overviews.includes(id)) return !view.nodes.length || observationCount(view) > 0;
        if (id === 'median-link-weight' || extremes.includes(id)) return observationCount(view) >= slidePosition(id);
        if (!view.directed || !view.edges.length) return false;
        if (net.includes(id)) return observationCount(view) > 0;
        const direction = directionOf(id);
        const byCount = id.startsWith('node-') && countEvents(view, query);
        const population = directionalEndpoints(view, direction, byCount);
        if (!population.ids.size) return false;
        if (!id.startsWith('node-least-')) return population.ids.size >= slidePosition(id);
        // The lowest ranks also include nodes with no events in this direction.
        population.lowCount ??= population.ids.size + view.nodes.filter((n) => !view[direction](n.id).length).length;
        return population.lowCount >= slidePosition(id);
    },
    resolve(id, view, query) {
        if (overviews.includes(id)) {
            const { total, mean, edgeIds } = observations(view);
            if (mean === undefined && view.nodes.length) return unavailable(copy`No link weights are available.`);
            const complete = edgeIds.length === view.edges.length;
            const caption =
                id === 'total-link-weight'
                    ? copy`The sum of all link weights is ${formatNumber(total)}.`
                    : copy`The average link weight in this network is ${(mean ?? 0).toFixed(2)}.`;
            return metric(view, caption, {
                nodes: complete ? [...view.nodeById.keys()] : [],
                edges: edgeIds,
                neutral: complete,
                style: 'links',
                background: 'none',
            });
        }
        if (id === 'median-link-weight') {
            const fact = medianFact(view);
            if (!fact) return unavailable(copy`No link weights are available.`);
            const caption = copy`The median link weight of all the flow is ${formatNumber(fact.value)}.`;
            return observationPage(view, caption, 'median-flow', fact.edgeIds);
        }
        if (extremes.includes(id)) return edgeRank(id, view);
        if (!view.directed) return unavailable(copy`This metric requires directed links.`);
        if (!view.edges.length) return unavailable(copy`There are no links in the current view.`);
        const byCount = id.startsWith('node-') && !net.includes(id) && countEvents(view, query);
        if (!byCount && !observationCount(view)) return unavailable(copy`No link weights are available.`);
        if (net.includes(id)) return netFlow(view, id === 'node-link-gain');
        return directionalRank(id, view, byCount);
    },
};
