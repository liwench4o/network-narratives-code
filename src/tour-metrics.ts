import { LinkItem, NodeItem } from './interfaces';
import { parseFiniteNumber } from './tour-capabilities';
import { getEdgeId } from './tour/graph-view';
import { groupFacts, type Groups, type SubgraphStats } from './tour/group-facts';
import { standaloneView } from './tour/resolve-page';

export { mostConnectedFocus, type Groups, type SubgraphStats } from './tour/group-facts';

/** Raw-array compatibility. Registered pages reuse the incoming and outgoing totals in nodeFacts. */
export function directionalTotals(
    ids: readonly string[],
    links: readonly LinkItem[],
    endpoint: 'origin' | 'dest',
): Map<string, number> {
    const totals = new Map(ids.map((id) => [id, 0]));
    for (const link of links) {
        const id = link[endpoint];
        const weight = parseFiniteNumber(link.weight);
        if (totals.has(id) && weight !== undefined) totals.set(id, totals.get(id)! + weight);
    }
    return totals;
}

/** Include nodes without links and keep their input order when weights tie. */
export function rankNodesByLowestLinkWeight(
    nodes: NodeItem[],
    links: LinkItem[],
    endpoint: 'origin' | 'dest',
): { key: string; value: number }[] {
    const totals = directionalTotals(
        nodes.map((node) => node.id),
        links,
        endpoint,
    );
    return nodes
        .map((node, order) => ({ key: node.id, value: totals.get(node.id)!, order }))
        .sort((left, right) => left.value - right.value || left.order - right.order)
        .map(({ key, value }) => ({ key, value }));
}

/** Standalone array callers share the view and measurements used by the registered pages. */
export function getSubgraphComparison(nodes: NodeItem[], links: LinkItem[], groups: Groups, directed = true) {
    return groupFacts(standaloneView(nodes, links, directed), groups);
}

export function getSubgraphStats(
    nodes: NodeItem[],
    links: LinkItem[],
    nodeIds: string[],
    isVistorian: boolean,
): SubgraphStats {
    const view = standaloneView(nodes, links, !isVistorian);
    return groupFacts(view, { a: nodeIds.filter((id) => view.nodeById.has(id)), b: [] })!.a.stats;
}

export function getCrossSubgraphLinks(links: LinkItem[], aIds: string[], bIds: string[]): LinkItem[] {
    const a = new Set(aIds);
    const b = new Set(bIds);
    return links.filter((link) => (a.has(link.origin) && b.has(link.dest)) || (b.has(link.origin) && a.has(link.dest)));
}

export function getNodeDegree(nodes: NodeItem[], links: LinkItem[], nodeId: string): number {
    const view = standaloneView(nodes, links, true);
    return view.incoming(nodeId).length + view.outgoing(nodeId).length;
}

export function extremeWeightFocus(links: LinkItem[], descending: boolean): { nodeIds: string[]; links: LinkItem[] } {
    let best: { link: LinkItem; weight: number; id: string } | undefined;
    for (const [index, link] of links.entries()) {
        const weight = parseFiniteNumber(link.weight);
        if (weight === undefined) continue;
        const id = getEdgeId(link, index);
        if (
            !best ||
            (weight === best.weight
                ? id.localeCompare(best.id) < 0
                : descending
                ? weight > best.weight
                : weight < best.weight)
        )
            best = { link, weight, id };
    }
    const link = best?.link;
    return link ? { nodeIds: [link.origin, link.dest], links: [link] } : { nodeIds: [], links: [] };
}
