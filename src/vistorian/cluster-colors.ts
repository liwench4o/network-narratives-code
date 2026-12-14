import { clusterPalette } from '../tour/adapters/cluster-palette';
import type { TourScene } from '../tour/scene';
import type { NodeItem } from '../interfaces';

/** Build renderer-facing node color overrides from the cluster assignments. */
export function buildClusterColorOverrides(
    nodes: readonly Pick<NodeItem, 'id' | 'cluster'>[],
    colorForCluster: (clusterId: string) => string | undefined,
): Record<string, string> {
    const overrides: Record<string, string> = {};
    for (const node of nodes) {
        if (node.cluster === undefined) continue;
        const color = colorForCluster(String(node.cluster));
        if (color) overrides[String(node.id)] = color;
    }
    return overrides;
}

export function projectClusterColors(
    scene: Pick<TourScene, 'clusterByNode' | 'clusterOrder'>,
    nodeId: (id: string) => string = (id) => id,
): Record<string, string> {
    if (!scene.clusterByNode || !scene.clusterOrder) return {};
    const palette = clusterPalette(scene.clusterOrder);
    const colors: Record<string, string> = {};
    for (const [id, group] of scene.clusterByNode) {
        const color = palette.get(group);
        if (color) colors[nodeId(id)] = color;
    }
    return colors;
}
