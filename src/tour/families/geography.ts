import { copy } from '../terminology';
import type { NodeItem } from '../../interfaces';
import { parseFiniteNumber } from '../../tour-capabilities';
import { metric, unavailable, type Family } from '../family';

export function coordinates(node: NodeItem): [number, number] | undefined {
    const lat = parseFiniteNumber(node.lat);
    const lon = parseFiniteNumber(node.lon);
    if (lat === undefined || lon === undefined || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
    return [lon, lat];
}

export const geography: Family = {
    ids: ['geographic-position'],
    support: () => ({ geo: 'overview', network: 'unsupported' }),
    eligible: (_, view) => view.nodes.some((node) => coordinates(node) !== undefined),
    resolve(_, view) {
        let west = Infinity,
            east = -Infinity,
            south = Infinity,
            north = -Infinity;
        const nodes: string[] = [];
        for (const node of view.nodes) {
            const point = coordinates(node);
            if (!point) continue;
            const [lon, lat] = point;
            west = Math.min(west, lon);
            east = Math.max(east, lon);
            south = Math.min(south, lat);
            north = Math.max(north, lat);
            nodes.push(node.id);
        }
        if (!nodes.length) return unavailable(copy`No nodes have valid geographic coordinates.`);
        const caption = copy`This network covers an area from ${west.toFixed(2)} in the west to ${east.toFixed(
            2,
        )} in the east, and from ${north.toFixed(2)} in the north to ${south.toFixed(2)} in the south.`;
        return metric(view, caption, { nodes, edges: [...view.edgeById.keys()], neutral: true });
    },
};
