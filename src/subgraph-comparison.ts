import { getFlowMagnitude } from './geo-flow-util';
import type { LinkItem, NodeItem } from './interfaces';
import { groupLayers, type GroupLayer } from './tour/families/groups';
import { standaloneView } from './tour/resolve-page';
import type { Groups } from './tour-metrics';

export type SubgraphComparisonLayer = GroupLayer;

/** Compatibility for callers with raw rows. */
export function buildSubgraphComparisonLayers(
    slideName: string,
    nodes: NodeItem[],
    links: LinkItem[],
    groups: Groups,
    directed = true,
): SubgraphComparisonLayer[] {
    return groupLayers(slideName, standaloneView(nodes, links, directed), groups);
}

const unitLinkMagnitude = () => 1;

/**
 * FlowMap also needs the coordinates of endpoints for marks that only draw a line.
 *
 * Link width follows the older tours: links that describe a group (its links,
 * a node's links, the links between the groups) keep the focus width, so ten
 * municipalities' 60-80 links stay a readable web instead of one thick band.
 * Only a link the page names one by one, or links whose width is the weight
 * being compared on a shared scale, are drawn up to the full width.
 */
export function subgraphMapLayerStyle(layer: SubgraphComparisonLayer) {
    return {
        locationIds: [...new Set([...layer.nodeIds, ...layer.links.flatMap((link) => [link.origin, link.dest])])],
        maxLocationCircleSize: layer.nodeIds.length === 0 ? 0 : layer.emphasizeNodes ? 7 : 4,
        maxFlowThickness: layer.singlesOutLinks || layer.weightExtent ? 4 : 2,
        flowMagnitudeExtent: layer.weightExtent,
        getFlowMagnitude: layer.weightExtent ? getFlowMagnitude : unitLinkMagnitude,
    };
}
