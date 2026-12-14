import distance from '@turf/distance';
import { TOUR_PALETTE } from '../../tour-palette';
import { metric, unavailable, type Content, type Family } from '../family';
import type { GraphView } from '../graph-view';
import { copy, noun, type Copy } from '../terminology';
import {
    formatNumber,
    nodeFacts,
    positionLabel,
    rankedIds,
    rankedNodes,
    rankOf,
    slidePosition,
    type NodeFacts,
} from './connectivity';
import { measuredOrEmpty, observations } from '../weight-observations';
import { coordinates } from './geography';
import { observationCount, rankedEdges, weightTotal } from './weights';

interface EgoFacts {
    readonly center: string;
    readonly incident: readonly string[];
    readonly neighbors: readonly string[];
    readonly rankedNeighbors: readonly NodeFacts[];
    readonly farthest: string | undefined;
    readonly between: readonly string[];
    readonly outsideNodes: readonly string[];
    readonly outsideEdges: readonly string[];
}

const egos = new WeakMap<GraphView, EgoFacts>();

function neighborhood(view: GraphView, center: string, neighbors: Set<string>) {
    const outside = new Set<string>();
    const outsideEdges: string[] = [];
    const between: string[] = [];
    for (const neighbor of neighbors) {
        for (const id of view.incident(neighbor)) {
            const { origin, dest } = view.edgeById.get(id)!;
            const other = origin === neighbor ? dest : origin;
            if (other === center || other === neighbor) continue;
            if (neighbors.has(other)) {
                // The event is in both adjacency buckets. Record it at its original source.
                if (origin === neighbor) between.push(id);
            } else {
                outside.add(other);
                outsideEdges.push(id);
            }
        }
    }
    return { outsideNodes: [...outside], outsideEdges, between };
}

export function egoFacts(view: GraphView, center: string): EgoFacts {
    const previous = egos.get(view);
    if (previous?.center === center) return previous;
    const incident = view.incident(center);
    const neighbors = new Set<string>();
    for (const id of incident) {
        const { origin, dest } = view.edgeById.get(id)!;
        const other = origin === center ? dest : origin;
        if (other !== center) neighbors.add(other);
    }

    let ranked: readonly NodeFacts[] | undefined;
    let farthest: string | null | undefined;
    let second: ReturnType<typeof neighborhood> | undefined;
    const expand = () => (second ??= neighborhood(view, center, neighbors));
    const facts: EgoFacts = {
        center,
        incident,
        neighbors: [...neighbors],
        get rankedNeighbors() {
            return (ranked ??= rankedNodes(view, view.policy.connectivity).filter((node) => neighbors.has(node.id)));
        },
        get farthest() {
            if (farthest === undefined) farthest = farthestNeighbor(view, center, neighbors);
            return farthest ?? undefined;
        },
        get between() {
            return expand().between;
        },
        get outsideNodes() {
            return expand().outsideNodes;
        },
        get outsideEdges() {
            return expand().outsideEdges;
        },
    };
    egos.set(view, facts);
    return facts;
}

function farthestNeighbor(view: GraphView, center: string, neighbors: ReadonlySet<string>) {
    const origin = coordinates(view.nodeById.get(center)!);
    if (!origin) return null;
    let winner: string | null = null;
    let maximum = -1;
    for (const id of neighbors) {
        const target = coordinates(view.nodeById.get(id)!);
        if (!target) return null;
        const value = distance(origin, target);
        if (value > maximum) {
            maximum = value;
            winner = id;
        }
    }
    return winner;
}

function geographicPage(view: GraphView, center: string, farthest: boolean): Content {
    const selected = view.nodeById.get(center)!;
    const origin = coordinates(selected);
    if (!origin) return unavailable(copy`The selected node has no valid coordinates.`);
    if (!farthest) {
        return metric(view, copy`The selected node is located at [${origin[0].toFixed(2)}, ${origin[1].toFixed(2)}].`, {
            nodes: [center],
            emphasizedNodes: [center],
            background: 'weighted',
            style: 'nodes',
        });
    }
    const facts = egoFacts(view, center);
    if (!facts.neighbors.length) return unavailable(copy`The selected node has no direct neighbors.`);
    const winner = facts.farthest;
    if (winner === undefined) return unavailable('The coordinates of one or more neighbors are missing.');
    const edges = facts.incident.filter((id) => {
        const { origin, dest } = view.edgeById.get(id)!;
        return origin === winner || dest === winner;
    });
    return metric(view, copy`The farthest node that connects ${selected.name} is ${view.nodeById.get(winner)!.name}.`, {
        nodes: [center, winner],
        edges,
        emphasizedNodes: [winner],
    });
}

function neighborMarkers(view: GraphView, center: string, caption: Copy, nodes: readonly string[]) {
    const subject = { nodes: [center], edges: view.incident(center) };
    return metric(view, caption, {
        nodes: nodes.length ? nodes : subject.nodes,
        edges: subject.edges,
        emphasizedNodes: subject.nodes,
        subject,
        context: { ...subject, style: 'unit' },
        style: 'nodes',
        background: 'none',
    });
}

function neighborPage(view: GraphView, facts: EgoFacts, position: number): Content {
    if (position === 1 && !facts.neighbors.length) {
        const center = view.nodeById.get(facts.center)!;
        return metric(view, `${center.name} has no direct neighbors in this view.`, {
            nodes: [facts.center],
            emphasizedNodes: [facts.center],
            style: 'nodes',
        });
    }
    const row = facts.rankedNeighbors[position - 1];
    if (!row) return unavailable('No neighbor is available at this rank.');
    const field = view.policy.connectivity;
    const value = row[field];
    const { rank, tieCount } = rankOf(facts.rankedNeighbors, field, value);
    const tie = tieCount > 1 ? 'tied for ' : '';
    const name = view.nodeById.get(row.id)!.name;
    const unit =
        field === 'incidentEvents'
            ? noun('link', value)
            : (field === 'totalDegree' ? 'connection' : 'neighbor') + (value === 1 ? '' : 's');
    const caption = copy`${name} is ${tie}the ${positionLabel(rank)}most connected neighbor, with ${formatNumber(
        value,
    )} ${unit} in the entire network.`;
    return neighborMarkers(view, row.id, caption, [row.id]);
}

function linkPage(view: GraphView, facts: EgoFacts, strongest: boolean, position: number): Content {
    const rows = rankedEdges(view, strongest ? 'desc' : 'asc', facts.incident);
    const item = rows[position - 1];
    if (!item) return unavailable(copy`No incident link is available at this rank.`);
    const { origin, dest } = view.edgeById.get(item.id)!;
    const name = view.nodeById.get(facts.center)!.name;
    const other = view.nodeById.get(origin === facts.center ? dest : origin)!.name;
    const label = strongest ? 'strongest' : 'weakest';
    const { rank, tieCount } = rankOf(rows, 'weight', item.weight);
    let caption =
        origin === dest
            ? copy`${name}'s ${positionLabel(rank)}${label} link is a self-loop.`
            : `${name} has the ${positionLabel(rank)}${label} ties with its neighbor ${other}.`;
    if (tieCount > 1) caption = copy`${caption} ${formatNumber(tieCount)} links are tied for this rank.`;
    return metric(view, caption, {
        key: label + '-link-neighbor',
        style: 'weighted',
        edges: [item.id],
        emphasizedNodes: origin === dest ? [origin] : [origin, dest],
        emphasizedEdges: [item.id],
    });
}

const proportion = (length: number, size: number) =>
    copy`These neighboring nodes include ${((100 * length) / size).toFixed(2)}% of all nodes in the dataset.`;
const geography = (id: string) => id === 'node-geography' || id === 'farthest-node-neighbor';

export const ego: Family = {
    ids: [
        'node-name',
        'node-geography',
        'link-weight-sum-node',
        'connectivity-ranking-node',
        'neighboring-node-node',
        'neighboring-node-proportion',
        'farthest-node-neighbor',
        'neighboring-link-number',
        'neighboring-link-weight-proportion',
        'neighboring-node-neighbor',
        'neighboring-node-proportion-neighbor',
        'neighboring-link-number-neighbor',
        ...rankedIds('most-connected-node-neighbor'),
        ...rankedIds('largest-link-neighbor'),
        ...rankedIds('smallest-link-neighbor'),
    ],
    support(id) {
        return { geo: 'focus', network: geography(id) ? 'unsupported' : 'focus' };
    },
    eligible(id, view, query) {
        const position = slidePosition(id);
        const center = query.ids[query.ids.length - 1];
        const selected = view.nodeById.get(center);
        if (!selected) return false;
        if (id === 'node-geography') return coordinates(selected) !== undefined;
        if (id === 'farthest-node-neighbor') return egoFacts(view, center).farthest !== undefined;
        if (id.startsWith('most-connected-')) return position <= egoFacts(view, center).neighbors.length;
        if (id === 'link-weight-sum-node' || id === 'neighboring-link-weight-proportion')
            return (
                measuredOrEmpty(view, view.incident(center)) &&
                (id === 'link-weight-sum-node' || weightTotal(view) !== 0)
            );
        if (!id.startsWith('largest-link-neighbor') && !id.startsWith('smallest-link-neighbor')) return true;
        return position <= observationCount(view, view.incident(center));
    },
    resolve(id, view, query) {
        const center = query.ids[query.ids.length - 1];
        const selected = view.nodeById.get(center);
        if (!selected) return unavailable(copy`Select a node to explore its neighborhood.`);
        const name = selected.name;
        const nodes = [center];
        if (id === 'node-name') {
            return metric(view, copy`The selected node is ${name}.`, {
                nodes,
                emphasizedNodes: nodes,
                background: 'weighted',
                style: 'nodes',
            });
        }
        if (geography(id)) return geographicPage(view, center, id === 'farthest-node-neighbor');

        const facts = egoFacts(view, center);
        const { incident: edges, neighbors } = facts;
        const local = { nodes, edges, emphasizedNodes: nodes };
        switch (id) {
            case 'link-weight-sum-node': {
                if (!measuredOrEmpty(view, edges)) return unavailable(copy`No incident link weights are available.`);
                const row = nodeFacts(view, center);
                const amount = (direction: 'incoming' | 'outgoing') => {
                    const ids = view[direction](center);
                    const sample = observations(view, ids);
                    return !ids.length || sample.rows.length
                        ? copy`${formatNumber(sample.total)} ${direction} link weight`
                        : copy`no measured ${direction} link weight`;
                };
                const amounts = view.directed
                    ? copy`${amount('incoming')} and ${amount('outgoing')}`
                    : copy`${formatNumber(row.incidentWeight)} incident link weight`;
                return metric(view, copy`The node (${name}) has ${amounts}.`, {
                    ...local,
                    edges: observations(view, edges).edgeIds,
                    style: 'weighted',
                });
            }
            case 'connectivity-ranking-node': {
                const field = view.policy.connectivity;
                const value = nodeFacts(view, center)[field];
                const { rank, tieCount } = rankOf(rankedNodes(view, field), field, value);
                const tie = tieCount > 1 ? 'tied for ' : '';
                return metric(
                    view,
                    copy`${name} is ${tie}the ${positionLabel(rank)}most connected node in the entire network.`,
                    local,
                );
            }
            case 'neighboring-node-node':
            case 'neighboring-node-proportion': {
                const n = neighbors.length;
                const caption =
                    id === 'neighboring-node-node'
                        ? `${name} has ${formatNumber(n)} direct neighbor${n === 1 ? '' : 's'}.`
                        : proportion(n, view.nodes.length);
                return neighborMarkers(view, center, caption, neighbors);
            }
            case 'neighboring-link-number':
                return metric(
                    view,
                    copy`${name} has ${formatNumber(edges.length)} incident ${noun('link', edges.length)}.`,
                    { ...local, background: 'none' },
                );
            case 'neighboring-link-weight-proportion': {
                if (!measuredOrEmpty(view, edges)) return unavailable(copy`No incident link weights are available.`);
                const total = weightTotal(view);
                if (!total) return unavailable(copy`The total link weight is zero.`);
                const percent = ((100 * nodeFacts(view, center).incidentWeight) / total).toFixed(2);
                return metric(
                    view,
                    copy`The neighboring links include ${percent}% of all link weights in the dataset.`,
                    {
                        ...local,
                        edges: observations(view, edges).edgeIds,
                        background: 'none',
                        style: 'weighted',
                    },
                );
            }
            case 'neighboring-node-neighbor':
            case 'neighboring-node-proportion-neighbor': {
                const outside = facts.outsideNodes;
                const caption =
                    id === 'neighboring-node-neighbor'
                        ? copy`The neighboring nodes have ${formatNumber(outside.length)} external neighbor${
                              outside.length === 1 ? '' : 's'
                          }.`
                        : proportion(outside.length, view.nodes.length);
                // With no matches the local neighborhood only sets the camera bounds.
                if (!outside.length) return metric(view, caption, { subject: { nodes, edges }, neutral: true });
                return metric(view, caption, {
                    nodes: outside,
                    edges: facts.outsideEdges,
                    emphasizedNodes: outside,
                    nodeColors: { emphasis: TOUR_PALETTE.primary, context: TOUR_PALETTE.primaryLight },
                    style: 'nodes',
                    background: 'none',
                });
            }
            case 'neighboring-link-number-neighbor': {
                const n = facts.between.length;
                return metric(
                    view,
                    copy`There ${n === 1 ? 'is' : 'are'} ${formatNumber(n)} ${noun(
                        'link',
                        n,
                    )} between the neighboring nodes.`,
                    { nodes: neighbors.length ? neighbors : nodes, edges: facts.between, background: 'none' },
                );
            }
            default:
                return id.startsWith('most-connected-')
                    ? neighborPage(view, facts, slidePosition(id))
                    : linkPage(view, facts, id.startsWith('largest'), slidePosition(id));
        }
    },
};
