import type { LinkItem } from '../../interfaces';
import { groupFacts, type Groups } from '../group-facts';
import type { PageQuery } from '../family';
import type { GraphView } from '../graph-view';
import { formatNumber } from './connectivity';
import { eventRateCaptionCopy } from '../density';
import { copy, noun, plainText, type Copy } from '../terminology';

const pluralize = require('pluralize');

export { groupFacts };

type Side = 'a' | 'b';

export interface GroupLayer {
    id: string;
    role: Side | 'cross';
    nodeIds: string[];
    links: LinkItem[];
    opacity: number;
    emphasizeNodes?: boolean;
    emphasizeLinks?: boolean;
    /** The page names these links one by one (the heaviest link), so both views draw them thick. */
    singlesOutLinks?: boolean;
    weightExtent?: [number, number];
}

/** Membership is stable across pages. Each page supplies only the edges and extra marks used by its caption. */
export function groupLayers(slideName: string, view: GraphView, groups?: Groups): GroupLayer[] {
    const comparison = groupFacts(view, groups);
    if (!comparison) return [];

    const complete = comparison.a.nodeIds.length > 0 && comparison.b.nodeIds.length > 0;
    const activeSide = slideName.endsWith('-a') ? 'a' : slideName.endsWith('-b') ? 'b' : undefined;
    const compareAverages =
        slideName === 'average-link-weight-comparison' || slideName === 'average-node-degree-comparison';
    const layers: GroupLayer[] = [];
    for (const side of ['a', 'b'] as const) {
        const group = comparison[side];
        const { nodeIds } = group;
        if (!nodeIds.length) continue;
        const active = activeSide === side;
        const countNodes = active && slideName.startsWith('number-of-nodes-');
        const countLinks = active && slideName.startsWith('number-of-links-');
        const shown = slideName === 'average-link-weight-comparison' ? group.weightedLinks : group.links;
        layers.push({
            id: `subgraph-${side}`,
            role: side,
            nodeIds,
            links: complete && (countLinks || compareAverages) ? shown : [],
            // Both groups keep their full class color on every page, like the
            // cluster slides; the page's subject is marked by size and links.
            opacity: 1,
            emphasizeNodes: complete && (countNodes || slideName === 'average-node-degree-comparison'),
            emphasizeLinks: countLinks || slideName === 'average-link-weight-comparison',
        });
        if (!active || !complete) continue;
        if (slideName === `most-connected-node-${side}`) {
            const { mostConnected } = group;
            layers.push({
                id: `subgraph-${side}-metric`,
                role: side,
                nodeIds: [],
                links: mostConnected.links,
                opacity: 1,
                emphasizeLinks: true,
            });
            if (mostConnected.focusNodeId) {
                layers.push({
                    id: `subgraph-${side}-node`,
                    role: side,
                    nodeIds: [mostConnected.focusNodeId],
                    links: [],
                    opacity: 1,
                    emphasizeNodes: true,
                });
            }
        } else if (slideName === `link-weight-outlier-top-${side}`) {
            const { strongest } = group;
            layers.push({
                id: `subgraph-${side}-metric`,
                role: side,
                nodeIds: strongest.nodeIds,
                links: strongest.links,
                opacity: 1,
                emphasizeNodes: true,
                emphasizeLinks: true,
                singlesOutLinks: true,
            });
        }
    }
    if (complete && slideName.startsWith('inter-subgraph-')) {
        const { cross } = comparison;
        const strongest = slideName === 'inter-subgraph-strongest-link';
        const shown = slideName === 'inter-subgraph-total-link-weight' ? cross.weightedLinks : cross.links;
        layers.push({
            id: 'cross-subgraph',
            role: 'cross',
            nodeIds: [],
            links: strongest ? cross.strongest.links : shown,
            opacity: 1,
            emphasizeLinks: true,
            singlesOutLinks: strongest,
        });
        if (strongest || slideName === 'inter-subgraph-involved-nodes') {
            for (const side of ['a', 'b'] as const) {
                layers.push({
                    id: `subgraph-${side}-involved`,
                    role: side,
                    nodeIds: strongest
                        ? cross.involved[side].filter((id) => cross.strongest.nodeIds.includes(id))
                        : cross.involved[side],
                    links: [],
                    opacity: 1,
                    emphasizeNodes: true,
                });
            }
        }
    }
    if (slideName === 'average-link-weight-comparison' || slideName === 'inter-subgraph-total-link-weight') {
        const domain =
            slideName === 'average-link-weight-comparison' ? comparison.weightDomain : comparison.cross.weightDomain;
        for (const layer of layers) layer.weightExtent = domain;
    }
    return layers;
}

export function groupEligible(id: string, view: GraphView, query: PageQuery): boolean {
    if (id === 'subgraph-selection' && !query.groups) return true;
    const comparison = groupFacts(view, query.groups);
    if (!comparison) return false;
    const { a, b, cross } = comparison;
    const side = id.endsWith('-a') ? a : b;
    if (id === 'average-link-weight-comparison') return !!(a.weightedLinks.length && b.weightedLinks.length);
    if (id.startsWith('most-connected-node-')) return side.mostConnected.focusNodeId !== undefined;
    if (id.startsWith('link-weight-outlier-top-')) return side.strongest.links.length > 0;
    if (id === 'inter-subgraph-involved-nodes') return cross.links.length > 0;
    if (id === 'inter-subgraph-total-link-weight') return cross.weightedLinks.length > 1;
    if (id === 'inter-subgraph-strongest-link') return cross.strongest.links.length > 0;
    return true;
}

export function groupCaption(slideName: string, view: GraphView, query: PageQuery): string {
    return plainText(groupCaptionCopy(slideName, view, query));
}

export function groupCaptionCopy(slideName: string, view: GraphView, query: PageQuery): Copy {
    if (slideName === 'subgraph-selection') return '';
    const nodeName = (id: string) => view.nodeById.get(id)?.name || id;
    const comparison = groupFacts(view, query.groups);
    if (!comparison) return copy`Select valid subgraphs. Remove unknown node IDs and resolve overlap between A and B.`;

    const { a, b, cross } = comparison;
    const weighted = query.hasMeaningfulLinkWeights !== false;
    const label = slideName.endsWith('-a') ? 'A' : 'B';
    const group = label === 'A' ? a : b;
    const crossCount = cross.links.length;
    if (!crossCount && slideName.startsWith('inter-subgraph-')) return copy`No links connect subgraphs A and B.`;
    const nodeCount = (count: number) => copy`${formatNumber(count)} ${noun('node', count)}`;
    const averages = (left: number, right: number) =>
        copy`${left.toFixed(2)} in subgraph A and ${right.toFixed(2)} in subgraph B`;

    switch (slideName) {
        case 'number-of-nodes-a':
            return copy`Subgraph A contains ${nodeCount(a.stats.nodeCount)}.`;
        case 'number-of-nodes-b': {
            const count = b.stats.nodeCount;
            const amount = nodeCount(count);
            const baseline = a.stats.nodeCount;
            if (count === baseline) return copy`Both subgraphs contain ${amount}.`;
            if (!baseline) return copy`Subgraph B contains ${amount}.`;
            const change = ((Math.abs(count - baseline) / baseline) * 100).toFixed(2);
            return copy`Subgraph B contains ${amount}, ${change}% ${count > baseline ? 'more' : 'fewer'} than A.`;
        }
        case 'number-of-links-a':
        case 'number-of-links-b': {
            const { linkCount, density } = group.stats;
            if (view.eventNetwork) {
                const count = `${formatNumber(linkCount)} internal ${pluralize('event', linkCount)}`;
                return copy`Subgraph ${label} has ${count}. ${eventRateCaptionCopy(
                    'It',
                    group.stats.nodeCount,
                    density * 100,
                )}`;
            }
            if (!linkCount) return copy`Subgraph ${label} has no internal links.`;
            const links = copy`${formatNumber(linkCount)} internal ${noun('link', linkCount)}`;
            const count = copy`Subgraph ${label} has ${links}.`;
            return group.canShowDensity
                ? copy`${count} This is ${(density * 100).toFixed(2)}% of the possible links between its nodes.`
                : count;
        }
        case 'average-node-degree-comparison': {
            if (!a.stats.nodeCount || !b.stats.nodeCount) {
                return copy`Select nodes in both subgraphs to compare the number of links per node.`;
            }
            const values = averages(a.stats.averageDegree, b.stats.averageDegree);
            const text = copy`The average number of internal links per node is ${values}.`;
            const hasLoop = [a, b].some((side) => side.links.some((link) => link.origin === link.dest));
            return hasLoop ? copy`${text} A link from a node to itself counts twice.` : text;
        }
        case 'average-link-weight-comparison': {
            if (!weighted || !a.weightedLinks.length || !b.weightedLinks.length) {
                return copy`Both subgraphs need weighted internal links to compare average weights.`;
            }
            const values = averages(a.stats.averageLinkWeight, b.stats.averageLinkWeight);
            const text = copy`The average weight of an internal link is ${values}.`;
            const missing = [a, b].some((side) => side.weightedLinks.length < side.links.length);
            return missing ? copy`${text} Only links with known weights count.` : text;
        }
        case 'most-connected-node-a':
        case 'most-connected-node-b': {
            if (!group.links.length) return copy`Subgraph ${label} has no internal links.`;
            const { focusNodeId, neighborCount, tied } = group.mostConnected;
            if (!focusNodeId) return copy`No node in subgraph ${label} connects to another node in the subgraph.`;
            const neighbors = `${formatNumber(neighborCount)} ${pluralize('neighbor', neighborCount)}`;
            const rank = tied ? 'tied for the most' : 'the most';
            return copy`${nodeName(focusNodeId)} has ${neighbors}, ${rank} in subgraph ${label}.`;
        }
        case 'link-weight-outlier-top-a':
        case 'link-weight-outlier-top-b':
        case 'inter-subgraph-strongest-link': {
            const crossing = slideName === 'inter-subgraph-strongest-link';
            if (!crossing && !group.links.length) return copy`Subgraph ${label} has no internal links.`;
            const strongest = crossing ? cross.strongest : group.strongest;
            const [link] = strongest.links;
            if (!weighted || !link || strongest.weight === undefined) return copy`No link weights are available.`;
            const rank =
                crossing && crossCount === 1
                    ? copy`The only link`
                    : strongest.tied
                    ? copy`One of the strongest links`
                    : copy`The strongest link`;
            const scope = crossing ? copy`between the subgraphs` : copy`in subgraph ${label}`;
            const source = nodeName(link.origin);
            const target = nodeName(link.dest);
            const endpoints = view.directed ? `runs from ${source} to ${target}` : `connects ${source} and ${target}`;
            return copy`${rank} ${scope} ${endpoints}. Its weight is ${formatNumber(strongest.weight)}.`;
        }
        case 'inter-subgraph-link-number':
            return crossCount === 1
                ? copy`1 link connects subgraphs A and B.`
                : copy`${formatNumber(crossCount)} links connect subgraphs A and B.`;
        case 'inter-subgraph-involved-nodes': {
            const countA = cross.involved.a.length;
            const countB = cross.involved.b.length;
            if (countA === 1 && countB === 1) {
                const left = nodeName(cross.involved.a[0]);
                const right = nodeName(cross.involved.b[0]);
                return copy`${left} in A and ${right} in B are the only two nodes that connect the subgraphs.`;
            }
            const participants = copy`${nodeCount(countA)} in A and ${nodeCount(countB)} in B`;
            return copy`The links between the subgraphs connect ${participants}.`;
        }
        case 'inter-subgraph-total-link-weight': {
            if (!weighted || !cross.weightedLinks.length) return copy`No link weights are available.`;
            const total = formatNumber(cross.totalLinkWeight);
            if (crossCount === 1) return copy`The only link between subgraphs A and B has a weight of ${total}.`;
            if (cross.weightedLinks.length < crossCount) {
                return copy`For the links between subgraphs A and B, the known weights add up to ${total}.`;
            }
            return copy`The links between subgraphs A and B have a total weight of ${total}.`;
        }
    }
    return '';
}
