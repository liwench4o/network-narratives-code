import { selectionHaloColors } from '../../focus';
import { projectClusterColors } from '../../../vistorian/cluster-colors';
import type { SemanticFocus } from '../../../vistorian/direct-renderer';
import type { GraphView } from '../../graph-view';
import type { TourScene } from '../../scene';
import type { NetworkIds } from './ids';

export interface NetworkFrame {
    readonly focus?: SemanticFocus;
    readonly clusters: Record<string, string>;
    readonly halos: Record<string, string>;
    readonly inactive: string[];
    readonly range?: readonly [number, number];
}

export function projectNetwork(scene: TourScene, view: GraphView, ids: NetworkIds): NetworkFrame {
    const range =
        scene.time?.range ??
        (ids.fullRange && view.scope.kind === 'visible' ? view.scope.range ?? ids.fullRange : ids.fullRange);

    const node = (id: string) => {
        const mapped = ids.nodes.internalToExternal.get(id);
        if (!mapped || !view.nodeById.has(id)) throw new Error(`Unmapped network node: ${id}`);
        return mapped;
    };
    const inactive = new Set(scene.time?.inactive);
    for (const id of scene.community?.inactive ?? []) inactive.add(id);
    const frame: NetworkFrame = {
        clusters: projectClusterColors(scene, node),
        halos: {},
        inactive: Array.from(inactive, node),
        range,
    };
    if (scene.focus === 'neutral') return frame;
    const edge = (id: string) => {
        const mapped = ids.edges.internalToExternal.get(id);
        if (!mapped || !view.edgeById.has(id)) throw new Error(`Unmapped network edge: ${id}`);
        return mapped;
    };
    function remap<T>(values: Record<string, T> | undefined, translate: (id: string) => string) {
        return values && Object.fromEntries(Object.entries(values).map(([id, value]) => [translate(id), value]));
    }
    const { paint } = scene;
    const halos = Object.fromEntries(
        Object.entries(selectionHaloColors(scene.comparison ? scene.selection : undefined))
            .filter(([id]) => view.nodeById.has(id))
            .map(([id, color]) => [node(id), color]),
    );
    return {
        ...frame,
        halos,
        focus: {
            nodeIds: scene.focus.nodes.map(node),
            linkIds: scene.focus.edges.map(edge),
            emphasizedNodeIds: scene.emphasis.nodes.map(node),
            emphasizedLinkIds: scene.emphasis.edges.map(edge),
            // Preserve the gray background. Expanding through viewer adjacency could reintroduce filtered events.
            linkMode: paint?.linkMode ?? 'exact',
            ...(scene.contextEdges && { contextLinkIds: scene.contextEdges.map(edge) }),
            ...(paint && {
                nodeColors: remap(paint.nodeColors, node),
                nodeOpacities: remap(paint.nodeOpacities, node),
                linkColors: remap(paint.linkColors, edge),
                linkOpacities: remap(paint.linkOpacities, edge),
            }),
        },
    };
}
