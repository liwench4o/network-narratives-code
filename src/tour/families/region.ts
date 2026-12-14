import { metric, unavailable, type Content, type Family } from '../family';
import { indexView, type GraphView } from '../graph-view';
import { density, densityComparisonCopy, eventRateCaptionCopy } from '../density';
import { copy, noun } from '../terminology';
import {
    directionalLinkCounts,
    formatNumber,
    nodeFacts,
    positionLabel,
    rankedIds,
    rankedNodes,
    rankOf,
    slidePosition,
} from './connectivity';
import { observationCount, rankedEdges } from './weights';
import { measuredOrEmpty, observations } from '../weight-observations';

interface RegionFacts {
    readonly members: readonly string[];
    readonly inside: readonly string[];
    readonly crossing: readonly string[];
    readonly graph: GraphView;
}

const regions = new WeakMap<GraphView, RegionFacts>();

/** Keep graph order for ties, independent of the order in which the user picked members. */
export function regionFacts(view: GraphView, ids: readonly string[]): RegionFacts {
    const selected = new Set(ids.filter((id) => view.nodeById.has(id)));
    const previous = regions.get(view);
    if (previous && previous.members.length === selected.size && previous.members.every((id) => selected.has(id))) {
        return previous;
    }

    const nodes = view.nodes.filter((node) => selected.has(node.id));
    const inside: string[] = [];
    const crossing: string[] = [];
    for (const [id, edge] of view.edgeById) {
        const from = selected.has(edge.origin);
        const to = selected.has(edge.dest);
        if (from && to) inside.push(id);
        else if (from !== to) crossing.push(id);
    }

    // Preserve the original event IDs, including fallback IDs assigned before filtering.
    let graph: GraphView | undefined;
    const facts: RegionFacts = {
        members: nodes.map((node) => node.id),
        inside,
        crossing,
        get graph() {
            if (!graph) {
                const edges = inside.map((id) => view.edgeById.get(id)!);
                const source = new Map(edges.map((edge, i) => [edge, inside[i]]));
                const nodeById = new Map(nodes.map((node) => [node.id, node]));
                const { scope, policy, directed, weight } = view;
                graph = indexView({ scope, directed, policy, nodes, edges, nodeById, weight }, source);
            }
            return graph;
        },
    };
    regions.set(view, facts);
    return facts;
}

const nodeRanks = ['most-connected-node-regional', 'least-connected-node-regional'];
const edgeRanks = [
    'strongest-link-regional',
    'weakest-link-regional',
    'strongest-link-outside',
    'weakest-link-outside',
];
const count = (n: number, unit: 'node' | 'link' | 'connection') => {
    const label = unit === 'connection' ? (n === 1 ? 'connection' : 'connections') : noun(unit, n);
    return copy`${formatNumber(n)} ${label}`;
};
const percent = (n: number, total: number) => (total ? (100 * n) / total : 0).toFixed(2);

function regionEdges(view: GraphView, facts: RegionFacts, id: string) {
    const order = id.startsWith('strongest') ? 'desc' : 'asc';
    return id.includes('-outside') ? rankedEdges(view, order, facts.crossing) : rankedEdges(facts.graph, order);
}

function edgePage(view: GraphView, facts: RegionFacts, id: string, position: number): Content {
    const outside = id.includes('-outside');
    const rows = regionEdges(view, facts, id);
    const item = rows[position - 1];
    if (!item) {
        if (position === 1 && !(outside ? facts.crossing : facts.inside).length) {
            const caption = copy`This subgraph has no ${outside ? 'external' : 'internal'} links.`;
            return metric(view, caption, { nodes: facts.members, style: 'nodes', background: 'none' });
        }
        return unavailable(copy`No link is available at this rank.`);
    }
    const edge = view.edgeById.get(item.id)!;
    const nodes = [edge.origin, edge.dest];
    const [from, to] = nodes.map((node) => view.nodeById.get(node)!.name);
    const { rank, tieCount } = rankOf(rows, 'weight', item.weight);
    const label = positionLabel(rank) + (id.startsWith('strongest') ? 'strongest' : 'weakest');
    const external = facts.members.includes(edge.origin) ? to : from;
    let caption = outside
        ? copy`${external} is the node with the ${label} link to this subgraph.`
        : copy`The ${label} link is between ${from} and ${to} (${formatNumber(item.weight)} link weight).`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} links are tied for this rank.`;
    return metric(view, caption, {
        background: 'none',
        context: { nodes: facts.members, edges: facts.inside, style: 'weighted' },
        style: 'weighted',
        edges: [item.id],
        emphasizedNodes: edge.origin === edge.dest ? [edge.origin] : nodes,
        emphasizedEdges: [item.id],
    });
}

function nodePage(view: GraphView, facts: RegionFacts, id: string, position: number): Content {
    const field = view.policy.connectivity;
    const least = id.startsWith('least');
    const order = least ? 'asc' : 'desc';
    const localRows = rankedNodes(facts.graph, field, order);
    const local = localRows[position - 1];
    if (!local) return unavailable(copy`No node is available at this rank.`);

    const nodes = [local.id];
    const name = view.nodeById.get(local.id)!.name;
    const adjective = least ? 'least' : 'most';
    const unit = field === 'incidentEvents' ? 'link' : 'connection';
    if (!id.endsWith('-ranking')) {
        const { rank, tieCount } = rankOf(localRows, field, local[field]);
        const details =
            view.directed && field === 'uniquePairs'
                ? directionalLinkCounts(local.incomingCount, local.outgoingCount, 'ranking')
                : count(local[field], unit);
        const label = positionLabel(rank) + adjective;
        const tie = tieCount > 1 ? 'tied for ' : '';
        const caption = copy`${name} is ${tie}the ${label} connected node in this subgraph, with ${details}.`;
        const subject = { nodes, edges: facts.graph.incident(local.id) };
        return metric(view, caption, {
            ...subject,
            subject,
            emphasizedNodes: nodes,
            style: 'nodes',
            background: 'none',
            context: { ...subject, style: 'unit' },
        });
    }

    const weighted = id.endsWith('-link-weight-ranking');
    if (weighted && !measuredOrEmpty(view, view.incident(local.id)))
        return unavailable(copy`No incident link weights are available.`);
    const by = weighted ? 'incidentWeight' : field;
    const value = nodeFacts(view, local.id)[by];
    const { rank, tieCount } = rankOf(rankedNodes(view, by, order), by, value);
    const tie = tieCount > 1 ? 'tied for ' : '';
    const caption = weighted
        ? copy`The total weight of ${name}'s links is ${formatNumber(
              value,
          )}. This places the node at rank ${rank} in the entire network.`
        : copy`${name} has ${count(value, unit)} in total and is ${tie}the ${positionLabel(
              rank,
          )}${adjective} connected node in the entire network.`;
    const style = weighted ? 'weighted' : 'unit';
    return metric(view, caption, {
        background: 'none',
        context: { nodes: facts.members, edges: weighted ? observations(facts.graph).edgeIds : facts.inside, style },
        nodes,
        edges: weighted ? observations(view, view.incident(local.id)).edgeIds : view.incident(local.id),
        emphasizedNodes: nodes,
        style,
    });
}

export const region: Family = {
    ids: [
        'node-number-regional',
        'link-number-regional',
        'subgraph-density',
        'subgraph-density-comparison',
        'total-link-weight-regional',
        'outside-connection-regional',
        'most-connected-node-regional-ranking',
        'least-connected-node-regional-ranking',
        'most-connected-node-regional-link-weight-ranking',
        ...[...nodeRanks, ...edgeRanks].flatMap(rankedIds),
    ],
    eligible(id, view, query) {
        const position = slidePosition(id);
        const facts = regionFacts(view, query.ids);
        if (!facts.members.length) return false;
        if (id === 'total-link-weight-regional') return !facts.inside.length || observationCount(facts.graph) > 0;
        if (id === 'most-connected-node-regional-link-weight-ranking') {
            const leader = rankedNodes(facts.graph, view.policy.connectivity)[0];
            return !!leader && measuredOrEmpty(view, view.incident(leader.id));
        }
        if (id.includes('-connected-node-')) return facts.members.length >= position;
        if (edgeRanks.some((base) => id === base || id.startsWith(base + '-'))) {
            const count = id.includes('-outside')
                ? observationCount(view, facts.crossing)
                : observationCount(facts.graph);
            return count >= position;
        }
        return true;
    },
    resolve(id, view, query) {
        const facts = regionFacts(view, query.ids);
        const { members: nodes, inside: edges, crossing } = facts;
        const local = { nodes, edges, background: 'none' as const };
        switch (id) {
            case 'node-number-regional':
                return metric(
                    view,
                    copy`The subgraph has ${count(nodes.length, 'node')}. This corresponds to ${percent(
                        nodes.length,
                        view.nodes.length,
                    )}% of all the nodes in this network.`,
                    { nodes, style: 'nodes', background: 'none' },
                );
            case 'link-number-regional':
                return metric(
                    view,
                    copy`The subgraph has ${count(edges.length, 'link')}. This is ${percent(
                        edges.length,
                        view.edges.length,
                    )}% of all the links in the network.`,
                    local,
                );
            case 'subgraph-density': {
                const rate = density(facts.graph);
                const caption = view.eventNetwork
                    ? eventRateCaptionCopy(copy`The subgraph`, nodes.length, rate)
                    : copy`The subgraph has a link density of ${rate.toFixed(2)}%.`;
                return metric(view, caption, local);
            }
            case 'subgraph-density-comparison':
                return metric(view, densityComparisonCopy(facts.graph, view), { nodes, edges, background: 'unit' });
            case 'total-link-weight-regional': {
                const { total, edgeIds } = observations(facts.graph);
                if (edges.length && !edgeIds.length) return unavailable(copy`No internal link weights are available.`);
                return metric(
                    view,
                    copy`The sum of weight of all the links in the subgraph is ${formatNumber(total)}.`,
                    {
                        ...local,
                        edges: edgeIds,
                        style: 'weighted',
                    },
                );
            }
            case 'outside-connection-regional':
                return metric(
                    view,
                    copy`This subgraph has ${count(
                        crossing.length,
                        'link',
                    )} with nodes outside this subgraph (compared to ${count(edges.length, 'link')} inside).`,
                    {
                        background: 'none',
                        context: { nodes, edges, style: 'weighted' },
                        edges: crossing,
                        nodes,
                        style: 'weighted',
                    },
                );
            default: {
                const position = slidePosition(id);
                return id.includes('-connected-node-')
                    ? nodePage(view, facts, id, position)
                    : edgePage(view, facts, id, position);
            }
        }
    },
};
