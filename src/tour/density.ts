import type { GraphView } from './graph-view';
import { copy, type Copy } from './terminology';

/** Counts keep their multiplicity. Callers choose the population and the pair convention. */
export function pairRatio(nodes: number, links: number, ordered: boolean) {
    if (nodes < 2) return 0;
    return links / ((nodes * (nodes - 1)) / (ordered ? 1 : 2));
}

export function density(view: GraphView) {
    return 100 * pairRatio(view.nodes.length, view.edges.length, view.policy.density === 'orderedPairs');
}

export const eventUnitCopy = copy`events per 100 node pairs`;
export const insufficientPairsCopy = copy`At least two nodes are needed to calculate ${eventUnitCopy}.`;

export function eventRateCaptionCopy(subject: Copy, nodes: number, rate: number): Copy {
    if (nodes < 2) return insufficientPairsCopy;
    return copy`${subject} averages ${rate.toFixed(2)} ${eventUnitCopy}.`;
}

export function densityComparisonCopy(local: GraphView, whole: GraphView): Copy {
    const delta = density(local) - density(whole);
    const difference = Math.abs(delta).toFixed(2);
    if (whole.eventNetwork) {
        if (local.nodes.length < 2) return insufficientPairsCopy;
        if (!delta) return copy`The subgraph and the whole network have the same number of ${eventUnitCopy}.`;
        return copy`The subgraph has ${difference} ${
            delta > 0 ? 'more' : 'fewer'
        } ${eventUnitCopy} than the whole network.`;
    }
    if (!delta) return copy`The link density is the same as that of the entire network.`;
    return copy`This is ${difference} percentage points ${
        delta > 0 ? 'higher' : 'lower'
    } than the link density of the entire network.`;
}

export const eventRateTitles: Readonly<Record<string, string>> = {
    'network-density': 'Events per 100 node pairs',
    'subgraph-density': 'Subgraph events per 100 node pairs',
    'subgraph-density-comparison': 'Subgraph event rate comparison',
    'number-of-links-a': 'Internal events in subgraph A',
    'number-of-links-b': 'Internal events in subgraph B',
    'temporal-network-density-trend': 'Events per 100 node pairs',
    'temporal-most-dense-period': 'Highest event rate',
    'temporal-least-dense-period': 'Lowest event rate',
};
