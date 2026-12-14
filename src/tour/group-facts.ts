import type { LinkItem } from '../interfaces';
import type { GraphView } from './graph-view';
import { pairRatio } from './density';

export type Groups = { a: string[]; b: string[] };

export interface SubgraphStats {
    nodeCount: number;
    linkCount: number;
    density: number;
    averageDegree: number;
    averageLinkWeight: number;
    totalLinkWeight: number;
}

function subgraphStats(
    nodeCount: number,
    linkCount: number,
    directed: boolean,
    weights: { weightedLinks: LinkItem[]; totalLinkWeight: number },
): SubgraphStats {
    const density = pairRatio(nodeCount, linkCount, directed);

    return {
        nodeCount,
        linkCount,
        density,
        averageDegree: nodeCount === 0 ? 0 : (2 * linkCount) / nodeCount,
        get averageLinkWeight() {
            const count = weights.weightedLinks.length;
            return count ? weights.totalLinkWeight / count : 0;
        },
        get totalLinkWeight() {
            return weights.totalLinkWeight;
        },
    };
}

/** Rank internal degree by distinct neighbors, as in the most-connected caption. */
export function mostConnectedFocus(
    nodeIds: string[],
    links: LinkItem[],
): { nodeIds: string[]; links: LinkItem[]; focusNodeId?: string; neighborCount: number; tied: boolean } {
    const neighbors = new Map(nodeIds.map((id) => [id, new Set<string>()]));
    for (const { origin, dest } of links) {
        const from = neighbors.get(origin);
        const to = neighbors.get(dest);
        if (origin === dest || !from || !to) continue;
        from.add(dest);
        to.add(origin);
    }
    const [first, second] = [...neighbors].sort(
        ([a, left], [b, right]) => right.size - left.size || a.localeCompare(b),
    );
    if (!first?.[1].size) return { nodeIds: [], links: [], neighborCount: 0, tied: false };
    const [winner, adjacent] = first;
    const incident = links.filter(
        (link) =>
            (link.origin === winner && adjacent.has(link.dest)) || (link.dest === winner && adjacent.has(link.origin)),
    );
    return {
        nodeIds: nodeIds.filter((id) => id === winner || adjacent.has(id)),
        links: incident,
        focusNodeId: winner,
        neighborCount: adjacent.size,
        tied: adjacent.size === second?.[1].size,
    };
}

function measureLinks(links: LinkItem[], view: GraphView) {
    const weightedLinks: LinkItem[] = [];
    let totalLinkWeight = 0;
    let magnitude = 0;
    let winner: LinkItem | undefined;
    let maximum = -Infinity;
    let tied = false;
    for (const link of links) {
        const weight = view.weight(view.idOf(link));
        if (weight === undefined) continue;
        totalLinkWeight += weight;
        magnitude = Math.max(magnitude, Math.abs(weight));
        weightedLinks.push(link);
        if (weight < maximum) continue;
        tied = weight === maximum;
        if (tied && winner && view.idOf(link).localeCompare(view.idOf(winner)) >= 0) continue;
        winner = link;
        maximum = weight;
    }
    return {
        weightedLinks,
        totalLinkWeight,
        weightDomain: [0, magnitude] as [number, number],
        strongest: {
            links: winner ? [winner] : [],
            nodeIds: winner ? [winner.origin, winner.dest] : [],
            weight: winner ? maximum : undefined,
            tied,
        },
    };
}

/** Count pages and member previews need no weights. Each weighted page shares the same measurements. */
function comparisonLinks(links: LinkItem[], view: GraphView) {
    let cached: ReturnType<typeof measureLinks> | undefined;
    const measure = () => (cached ??= measureLinks(links, view));
    return {
        links,
        get weightedLinks() {
            return measure().weightedLinks;
        },
        get strongest() {
            return measure().strongest;
        },
        get weightDomain() {
            return measure().weightDomain;
        },
        get totalLinkWeight() {
            return measure().totalLinkWeight;
        },
    };
}

/** A simple-graph density would be misleading for loops or repeated pairs. */
function hasSimplePairs(links: LinkItem[], directed: boolean): boolean {
    const pairs = new Set<string>();
    for (const { origin, dest } of links) {
        if (origin === dest) return false;
        const pair = JSON.stringify(directed || origin < dest ? [origin, dest] : [dest, origin]);
        if (pairs.has(pair)) return false;
        pairs.add(pair);
    }
    return true;
}

function compareSubgraphs(view: GraphView, groups: Groups) {
    // Every event counts, but opposite directions share a pair for event rates.
    const directed = !view.eventNetwork && view.directed;
    const groupA = new Set(groups.a);
    const groupB = new Set(groups.b);
    const idsA = [...groupA];
    const idsB = [...groupB];
    if (idsA.some((id) => !view.nodeById.has(id) || groupB.has(id)) || idsB.some((id) => !view.nodeById.has(id)))
        return undefined;

    const internalA: LinkItem[] = [];
    const internalB: LinkItem[] = [];
    const bridges: LinkItem[] = [];
    const involved = new Set<string>();
    // Each row is indexed once in its original order, including loops and parallel events.
    for (const link of view.edgeById.values()) {
        const { origin, dest } = link;
        if (groupA.has(origin) && groupA.has(dest)) internalA.push(link);
        else if (groupB.has(origin) && groupB.has(dest)) internalB.push(link);
        else if ((groupA.has(origin) && groupB.has(dest)) || (groupB.has(origin) && groupA.has(dest))) {
            bridges.push(link);
            involved.add(origin);
            involved.add(dest);
        }
    }

    function side(nodeIds: string[], rows: LinkItem[]) {
        const internal = comparisonLinks(rows, view);
        let simple: boolean | undefined;
        let leader: ReturnType<typeof mostConnectedFocus> | undefined;
        return {
            nodeIds,
            links: rows,
            stats: subgraphStats(nodeIds.length, rows.length, directed, internal),
            get canShowDensity() {
                return (simple ??= nodeIds.length > 1 && hasSimplePairs(rows, directed));
            },
            get mostConnected() {
                return (leader ??= mostConnectedFocus(nodeIds, rows));
            },
            get weightedLinks() {
                return internal.weightedLinks;
            },
            get strongest() {
                return internal.strongest;
            },
            get weightDomain() {
                return internal.weightDomain;
            },
        };
    }

    const a = side(idsA, internalA);
    const b = side(idsB, internalB);
    const cross = Object.assign(comparisonLinks(bridges, view), {
        involved: { a: idsA.filter((id) => involved.has(id)), b: idsB.filter((id) => involved.has(id)) },
    });
    let domain: [number, number] | undefined;
    return {
        a,
        b,
        cross,
        get weightDomain() {
            return (domain ??= [0, Math.max(a.weightDomain[1], b.weightDomain[1])]);
        },
    };
}

// A view fixes both direction and ID mapping. Keep only its latest selection, even if it was invalid.
const comparisons = new WeakMap<GraphView, { key: string; result: ReturnType<typeof compareSubgraphs> }>();

export function groupFacts(view: GraphView, groups?: Groups) {
    if (!groups) return undefined;
    const key = JSON.stringify([groups.a, groups.b]);
    const previous = comparisons.get(view);
    if (previous?.key === key) return previous.result;
    const result = compareSubgraphs(view, groups);
    comparisons.set(view, { key, result });
    return result;
}
