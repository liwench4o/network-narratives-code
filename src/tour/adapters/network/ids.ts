import type { LinkItem, NodeItem } from '../../../interfaces';
import { getEdgeId } from '../../graph-view';
import type { CanonicalNetwork } from '../../../vistorian/canonical-network';
import { createIdMapping, type IdMapping } from '../../../vistorian/id-mapping';

/** External IDs belong to the viewer. Internal IDs belong to the unfiltered analysis tables. */
export interface NetworkIds {
    readonly nodes: IdMapping;
    readonly edges: IdMapping;
    readonly fullRange?: readonly [number, number];
}

function requiredId(item: { id: string }, index: number): string {
    if (!item.id) throw new Error(`Missing network ID at index ${index}`);
    return item.id;
}

export function createNetworkIds(network: CanonicalNetwork, nodes: NodeItem[], edges: LinkItem[]): NetworkIds {
    const nodeIds = createIdMapping(network.nodes.map(requiredId), nodes.map(requiredId));
    const edgeIds = createIdMapping(network.links.map(requiredId), edges.map(getEdgeId));
    // A skipped CSV row changes the canonical ID suffix. Pair only successful rows,
    // checking event metadata as parallel links may have identical endpoints.
    edges.forEach((edge, index) => {
        const link = network.links[index];
        const time = link.time === undefined ? undefined : Date.parse(link.time);
        if (
            (edge._lid !== undefined && edge._lid !== index) ||
            nodeIds.internalToExternal.get(edge.origin) !== link.source ||
            nodeIds.internalToExternal.get(edge.dest) !== link.target ||
            edge.time?.getTime() !== time ||
            (edge.type ?? '') !== (link.linkType ?? '') ||
            (edge.weight !== link.weight && !(Number.isNaN(edge.weight) && Number.isNaN(link.weight)))
        ) {
            throw new Error(`Mismatched network event at index ${index} (${link.id})`);
        }
    });
    return {
        nodes: nodeIds,
        edges: edgeIds,
        fullRange: network.time ? [Date.parse(network.time.min), Date.parse(network.time.max)] : undefined,
    };
}
