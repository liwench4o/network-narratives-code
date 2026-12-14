import type { LinkItem, NodeItem } from './interfaces';

export const getFlowMagnitude = (flow: LinkItem) => {
    const value = Number(flow.weight);
    return Number.isFinite(value) ? value : 0;
};
export const getFlowOriginId = (flow: LinkItem) => flow.origin;
export const getFlowDestId = (flow: LinkItem) => flow.dest;
export const getLocationId = (loc: NodeItem) => loc.id;
export const getLocationCentroid = (loc: NodeItem): [number, number] => [
    loc.lon ? +loc.lon : 0,
    loc.lat ? +loc.lat : 0,
];

export function getUniqueConnectionCount(flows: LinkItem[]): number {
    const pairs = new Set<string>();
    for (const { origin, dest } of flows) {
        pairs.add(JSON.stringify(origin < dest ? [origin, dest] : [dest, origin]));
    }
    return pairs.size;
}
