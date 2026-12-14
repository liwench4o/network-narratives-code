import { copy, noun, type Copy } from '../terminology';
import { format } from 'd3';
import { density, eventUnitCopy, insufficientPairsCopy } from '../density';
import { measuredOrEmpty, netWeight, observations } from '../weight-observations';
import { metric, unavailable, type Family, type PageQuery } from '../family';
import type { GraphView } from '../graph-view';

const pluralize = require('pluralize');
export const formatNumber = format(',');

export function positionLabel(position: number) {
    if (position === 1) return '';
    const lastTwo = position % 100;
    const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][position % 10] || 'th';
    return position + suffix + ' ';
}

export interface NodeFacts {
    readonly id: string;
    readonly incidentEvents: number;
    readonly totalDegree: number;
    readonly uniquePairs: number;
    readonly distinctNeighbors: number;
    readonly incomingCount: number;
    readonly outgoingCount: number;
    readonly incomingWeight: number;
    readonly outgoingWeight: number;
    readonly incidentWeight: number;
    readonly netWeight: number;
}

const facts = new WeakMap<GraphView, Map<string, NodeFacts>>();
const rankings = new WeakMap<GraphView, Map<string, readonly NodeFacts[]>>();

/** The incident bucket contains each event exactly once, even when both ends are this node. */
export function nodeFacts(view: GraphView, id: string): NodeFacts {
    let cache = facts.get(view);
    if (!cache) facts.set(view, (cache = new Map()));
    const previous = cache.get(id);
    if (previous) return previous;

    const incident = view.incident(id);
    const incomingCount = view.incoming(id).length;
    const outgoingCount = view.outgoing(id).length;
    const neighbors = new Set<string>();
    let net: number | undefined;
    for (const edgeId of incident) {
        const edge = view.edgeById.get(edgeId)!;
        neighbors.add(edge.origin === id ? edge.dest : edge.origin);
    }
    const result = {
        id,
        incidentEvents: incident.length,
        totalDegree: incomingCount + outgoingCount,
        uniquePairs: neighbors.size,
        distinctNeighbors: neighbors.size - Number(neighbors.has(id)),
        incomingCount,
        outgoingCount,
        get incomingWeight() {
            return observations(view, view.incoming(id)).total;
        },
        get outgoingWeight() {
            return observations(view, view.outgoing(id)).total;
        },
        get incidentWeight() {
            return observations(view, incident).total;
        },
        get netWeight() {
            return (net ??= netWeight(view, id));
        },
    };
    cache.set(id, result);
    return result;
}

/** Stable sorting keeps the dataset's node order for ties in either direction. */
export function rankedNodes(view: GraphView, field: keyof Omit<NodeFacts, 'id'>, order: 'asc' | 'desc' = 'desc') {
    let cache = rankings.get(view);
    if (!cache) rankings.set(view, (cache = new Map()));
    const key = field + order;
    const previous = cache.get(key);
    if (previous) return previous;
    const sign = order === 'asc' ? 1 : -1;
    const bucket =
        field === 'incomingWeight'
            ? view.incoming
            : field === 'outgoingWeight'
            ? view.outgoing
            : field === 'incidentWeight' || field === 'netWeight'
            ? view.incident
            : undefined;
    const population = bucket ? view.nodes.filter((node) => measuredOrEmpty(view, bucket(node.id))) : view.nodes;
    const rows = population.map(({ id }) => nodeFacts(view, id)).sort((a, b) => sign * (a[field] - b[field]));
    cache.set(key, rows);
    return rows;
}

type Rank = { rank: number; tieCount: number };
const places = new WeakMap<readonly object[], Map<string, Map<number, Rank>>>();

/** The first display position of a tied group is its shared rank. */
export function rankOf<K extends string>(rows: readonly Record<K, number>[], field: K, value: number): Readonly<Rank> {
    let cache = places.get(rows);
    if (!cache) places.set(rows, (cache = new Map()));
    let byValue = cache.get(field);
    if (!byValue) {
        byValue = new Map();
        for (const [index, row] of rows.entries()) {
            const previous = byValue.get(row[field]);
            if (previous) previous.tieCount++;
            else byValue.set(row[field], { rank: index + 1, tieCount: 1 });
        }
        cache.set(field, byValue);
    }
    return byValue.get(value) ?? { rank: 0, tieCount: 0 };
}

/** Keep the dataset's units even when a filter leaves just one event. */
export function countEvents(view: GraphView, query: PageQuery) {
    return view.eventNetwork && query.hasMeaningfulLinkWeights === false;
}

function summary(id: string, view: GraphView, query: PageQuery) {
    const n = view.nodes.length;
    const m = view.edges.length;
    switch (id) {
        case 'node-number':
            return copy`This network contains ${formatNumber(n)} ${noun('node', n)}.`;
        case 'link-number':
            if (countEvents(view, query)) {
                const count = `${formatNumber(m)} recorded ${pluralize('event', m)}`;
                return copy`The network contains ${count}. Repeated events between the same nodes count separately.`;
            }
            return copy`The network contains ${formatNumber(m)} ${noun('link', m)}.`;
        case 'network-density': {
            const rate = density(view).toFixed(2);
            if (view.eventNetwork) {
                if (n < 2) return insufficientPairsCopy;
                return copy`The network averages ${rate} ${eventUnitCopy} across all ${formatNumber(n)} nodes.`;
            }
            return copy`The overall density of this network is ${rate}%.\n(Density = Actual links / Possible links)`;
        }
        default: {
            const timeline = view.history ?? query.timeline;
            if (query.tourName === 'temporal-network-exploration' && timeline) {
                const { totalLinkCount, totalNodeCount } = timeline;
                const mean = totalNodeCount ? (2 * totalLinkCount) / totalNodeCount : 0;
                const scope = totalNodeCount > 1 ? copy` across all ${formatNumber(totalNodeCount)} nodes` : '';
                return copy`Over the full timeline, the average total degree is ${mean.toFixed(2)}${scope}.`;
            }
            const mean = n ? (2 * m) / n : 0;
            return copy`On average, each node has a degree centrality of ${mean.toFixed(2)} (average number of links).`;
        }
    }
}

const overviews = ['node-number', 'link-number', 'network-density', 'average-degree-centrality'];

/** Share the noun only when both directions agree. Balance pages spell out each single link. */
export function directionalLinkCounts(incoming: number, outgoing: number, style: 'ranking' | 'balance'): Copy {
    const repeat = (incoming === 1 || outgoing === 1) && (incoming !== outgoing || style === 'balance');
    const incomingUnit = repeat ? copy` ${noun('link', incoming)}` : '';
    const first = copy`${formatNumber(incoming)} incoming${incomingUnit}`;
    return copy`${first} and ${formatNumber(outgoing)} outgoing ${noun('link', outgoing)}`;
}

function connectedCaption(view: GraphView, rows: readonly NodeFacts[], position: number, most: boolean) {
    const field = view.policy.connectivity;
    const row = rows[position - 1];
    const value = row[field];
    const { rank, tieCount } = rankOf(rows, field, value);
    const name = view.nodeById.get(row.id)!.name;
    const eventCount = field === 'incidentEvents';
    const label = most ? 'most' : 'least';
    const scope = most && eventCount ? copy` in this network` : '';
    const count = field === 'distinctNeighbors' ? 'neighbor' : 'link';
    const detail =
        view.directed && field === 'uniquePairs'
            ? directionalLinkCounts(row.incomingCount, row.outgoingCount, 'ranking')
            : copy`${formatNumber(value)} ${count === 'link' ? noun('link', value) : pluralize(count, value)}`;
    let text = copy`${name} is the ${positionLabel(rank)}${label} connected node${scope}, with ${
        most ? '' : 'only '
    }${detail}.`;
    if (tieCount > 1) text = copy`${text} ${formatNumber(tieCount)} nodes are tied for this rank.`;
    return text;
}

export function rankedIds(base: string) {
    return [base, base + '-2', base + '-3'];
}

export function slidePosition(id: string) {
    return id.endsWith('-3') ? 3 : id.endsWith('-2') ? 2 : 1;
}

export const connectivity: Family = {
    ids: [
        ...overviews,
        'node-degree-outlier-top',
        'node-degree-outlier-bottom',
        ...rankedIds('most-connected-node'),
        ...rankedIds('least-connected-node'),
    ],
    support(id) {
        return overviews.includes(id) ? { geo: 'overview', network: 'overview' } : { geo: 'focus', network: 'focus' };
    },
    eligible(id, view) {
        if (id.startsWith('node-degree-outlier-'))
            return view.nodes.length > 0 && (!view.filtered || view.edges.length > 0);
        return overviews.includes(id) || (view.edges.length > 0 && view.nodes.length >= slidePosition(id));
    },
    resolve(id, view, query) {
        if (overviews.includes(id)) {
            const nodesOnly = id === 'node-number';
            return metric(view, summary(id, view, query), {
                nodes: [...view.nodeById.keys()],
                edges: nodesOnly ? [] : [...view.edgeById.keys()],
                neutral: true,
                background: 'none',
                style: nodesOnly ? 'nodes' : 'links',
            });
        }
        const outliers = id.startsWith('node-degree-outlier-');
        if (!view.edges.length && (!outliers || view.filtered))
            return unavailable(copy`There are no links in the current view.`);
        const most = id.startsWith('most-') || id.endsWith('-top');
        const rows = rankedNodes(view, view.policy.connectivity, most ? 'desc' : 'asc');
        const position = slidePosition(id);
        if (!rows[position - 1]) return unavailable(copy`No node is available at this connectivity rank.`);
        const nodes = outliers
            ? rows.slice(0, Math.ceil(rows.length / 10)).map((row) => row.id)
            : [rows[position - 1].id];
        const edges = outliers ? [...new Set(nodes.flatMap((node) => view.incident(node)))] : view.incident(nodes[0]);
        let caption: Copy;
        if (outliers) {
            const count = nodes.length;
            const share = Number(((100 * count) / rows.length).toFixed(countEvents(view, query) ? 1 : 2));
            const field = view.policy.connectivity;
            const subject = copy`The ${formatNumber(count)} highlighted ${noun('node', count)} (${share}%)`;
            caption =
                field === 'incidentEvents'
                    ? copy`${subject} ${count === 1 ? 'has' : 'have'} the ${most ? 'most' : 'fewest'} incident events.`
                    : copy`${subject} ${count === 1 ? 'is' : 'are'} the ${
                          most ? 'most' : 'least'
                      } connected in this network.`;
            if (rows[count]?.[field] === rows[count - 1][field])
                caption = copy`${caption} Dataset order breaks ties at the cutoff.`;
        } else {
            caption = connectedCaption(view, rows, position, most);
        }
        return metric(view, caption, {
            nodes,
            edges,
            emphasizedNodes: nodes,
            key: outliers ? id.replace('degree', 'centrality') : undefined,
            background: 'none',
            style: 'outliers',
            context: { nodes, edges, style: 'unit' },
            subject: { nodes, edges },
        });
    },
};
