import type { GraphView } from './graph-view';
import { endpointShades, TOUR_FOCUS_COLORS, type TourFocus } from './focus';
import { pairFacts } from './families/pair';
import type { GroupLayer } from './families/groups';

function nodeColorMap(ids: string[], color: string): Record<string, string> {
    return Object.fromEntries(ids.map((id) => [id, color]));
}

function mergeNodeColors(...maps: Array<Record<string, string> | undefined>): Record<string, string> {
    return Object.assign({}, ...maps.filter(Boolean));
}

function linkColorMap(ids: string[], color: string): Record<string, string> {
    return Object.fromEntries(ids.map((id) => [id, color]));
}

function mergeLinkColors(...maps: Array<Record<string, string> | undefined>): Record<string, string> {
    return Object.assign({}, ...maps.filter(Boolean));
}

export function pairFocus(slideName: string, view: GraphView, pair: readonly string[]): TourFocus {
    const endpoints = pair.slice(0, 2);
    const knownEndpoints = [...new Set(endpoints.filter((id) => view.nodeById.has(id)))];
    const colors = Object.fromEntries(
        knownEndpoints.map((id) => [
            id,
            id === endpoints[0] ? TOUR_FOCUS_COLORS.subgraphA : TOUR_FOCUS_COLORS.subgraphB,
        ]),
    );
    if (knownEndpoints.length !== 2) {
        return {
            nodeIds: knownEndpoints,
            linkIds: [],
            nodeColors: colors,
            emphasizedNodeIds: knownEndpoints,
            linkMode: 'exact',
        };
    }

    const analysis = pairFacts(view, endpoints[0], endpoints[1]);
    if (slideName === 'common-neighbors') {
        const { common, commonLinks } = analysis;
        const commonLinkIds = commonLinks.map(view.idOf);
        return {
            nodeIds: [...endpoints, ...common],
            linkIds: commonLinkIds,
            nodeColors: mergeNodeColors(colors, nodeColorMap(common, TOUR_FOCUS_COLORS.commonNeighbor)),
            linkColors: linkColorMap(commonLinkIds, TOUR_FOCUS_COLORS.commonNeighbor),
            emphasizedNodeIds: endpoints,
            linkMode: 'exact',
        };
    }

    if (slideName === 'direct-connection') {
        const directLinkIds = analysis.direct.map(view.idOf);
        return {
            nodeIds: endpoints,
            linkIds: directLinkIds,
            nodeColors: colors,
            linkColors: linkColorMap(directLinkIds, TOUR_FOCUS_COLORS.path),
            emphasizedNodeIds: endpoints,
            emphasizedLinkIds: directLinkIds,
            linkMode: 'exact',
        };
    }

    if (slideName === 'shortest-path-count') {
        const union = analysis.union;
        const unionLinkIds = union.edgeIds;
        return {
            nodeIds: union.nodeIds.length ? union.nodeIds : endpoints,
            linkIds: unionLinkIds,
            nodeColors: mergeNodeColors(
                nodeColorMap(
                    union.nodeIds.filter((id) => !endpoints.includes(id)),
                    TOUR_FOCUS_COLORS.path,
                ),
                colors,
            ),
            emphasizedNodeIds: endpoints,
            linkColors: linkColorMap(unionLinkIds, TOUR_FOCUS_COLORS.path),
            emphasizedLinkIds: unionLinkIds,
            linkMode: 'exact',
        };
    }

    if (
        slideName === 'node-distance' ||
        slideName.startsWith('shortest-path') ||
        slideName.startsWith('alternative-path')
    ) {
        const pathIndex = slideName.startsWith('alternative-path') ? Number(slideName.slice(-1)) : 0;
        const path = analysis.paths[pathIndex];
        if (!path)
            return {
                nodeIds: endpoints,
                linkIds: [],
                nodeColors: colors,
                emphasizedNodeIds: endpoints,
                linkMode: 'exact',
            };
        const pathLinkIds = path.edgeIds;
        const isMinimum = slideName === 'shortest-path-minimum-weight';
        const minimum = isMinimum ? analysis.route(pathIndex)?.weights.minimum : undefined;
        const emphasizedLinks = isMinimum ? (minimum ? [view.idOf(minimum)] : []) : pathLinkIds;
        return {
            nodeIds: path.nodeIds,
            linkIds: pathLinkIds,
            nodeColors: mergeNodeColors(
                nodeColorMap(
                    path.nodeIds.filter((id) => !endpoints.includes(id)),
                    TOUR_FOCUS_COLORS.path,
                ),
                colors,
            ),
            emphasizedNodeIds: endpoints,
            linkColors: mergeLinkColors(
                linkColorMap(pathLinkIds, TOUR_FOCUS_COLORS.path),
                isMinimum ? linkColorMap(emphasizedLinks, TOUR_FOCUS_COLORS.pathEmphasis) : undefined,
            ),
            emphasizedLinkIds: emphasizedLinks,
            linkMode: 'exact',
        };
    }

    const current = slideName.startsWith('node-a-')
        ? endpoints[0]
        : slideName.startsWith('node-b-')
        ? endpoints[1]
        : undefined;
    if (
        current &&
        (slideName.endsWith('-degree') || slideName.endsWith('-ranking') || slideName.endsWith('-in-out-balance'))
    ) {
        // Degree, ranking (by degree) and in/out balance are all about this one
        // node's links, so they are drawn in shades of the node's own color, as
        // the ego-network tour draws a node's neighborhood in its focus color.
        // Like the ego tour, the neighborhood keeps the normal focus width: a
        // thick stroke is kept for a link a slide singles out (a path, the
        // direct link), and the node itself carries the emphasis.
        const shades = endpointShades(current === endpoints[0] ? 0 : 1);
        const neighbors = new Set<string>();
        const linkColors: Record<string, string> = {};
        const linkIds: string[] = [];
        const showDirection = slideName.endsWith('-in-out-balance');
        for (const id of view.incident(current)) {
            const link = view.edgeById.get(id)!;
            const other: string = link.origin === current ? link.dest : link.origin;
            if (other !== current) neighbors.add(other);
            linkIds.push(id);
            if (!showDirection || link.origin === link.dest) linkColors[id] = shades.node;
            else linkColors[id] = link.dest === current ? shades.node : shades.light;
        }
        const other = endpoints.find((id) => id !== current)!;
        return {
            nodeIds: Array.from(new Set([...endpoints, ...neighbors])),
            linkIds,
            nodeColors: mergeNodeColors(nodeColorMap([...neighbors], shades.light), colors),
            // The other endpoint stays visible for orientation, but quieter.
            nodeOpacities: neighbors.has(other) ? undefined : { [other]: 0.6 },
            linkColors,
            emphasizedNodeIds: [current],
            emphasizedLinkIds: [],
            linkMode: 'exact',
        };
    }

    return {
        nodeIds: endpoints,
        linkIds: [],
        nodeColors: colors,
        emphasizedNodeIds: current ? [current] : endpoints,
        linkMode: 'exact',
    };
}

export function groupFocus(slideName: string, view: GraphView, layers: GroupLayer[]): TourFocus {
    const colors = {
        a: TOUR_FOCUS_COLORS.subgraphA,
        b: TOUR_FOCUS_COLORS.subgraphB,
        cross: TOUR_FOCUS_COLORS.commonNeighbor,
    };
    const nodeColors: Record<string, string> = Object.create(null);
    const nodeOpacities: Record<string, number> = Object.create(null);
    const linkColors: Record<string, string> = Object.create(null);
    const linkOpacities: Record<string, number> = Object.create(null);
    const emphasizedNodeIds = new Set<string>();
    const emphasizedLinkIds = new Set<string>();
    const focusNodeIds = new Set<string>();
    const focusLinkIds = new Set<string>();
    // On the node-link view a thick stroke singles out one link, as in the
    // older tours, where highlighted links keep their width and only regain
    // opacity. A set of links that describes a group (its links, the links
    // between the groups) keeps the focus width, so a bundle of parallel links
    // stays a countable fan instead of merging into one band. The map reads
    // the same flag (see subgraphMapLayerStyle).
    for (const layer of layers) {
        for (const id of layer.nodeIds) {
            focusNodeIds.add(id);
            nodeColors[id] = colors[layer.role];
            nodeOpacities[id] = layer.opacity;
            if (layer.emphasizeNodes) emphasizedNodeIds.add(id);
        }
        for (const link of layer.links) {
            const id = view.idOf(link);
            focusLinkIds.add(id);
            linkColors[id] = colors[layer.role];
            const maxWeight = layer.weightExtent?.[1];
            linkOpacities[id] = maxWeight
                ? 0.45 + (0.55 * Math.abs(Number(link.weight) || 0)) / maxWeight
                : layer.opacity;
            if (layer.singlesOutLinks) emphasizedLinkIds.add(id);
        }
    }
    return {
        nodeIds: [...focusNodeIds],
        linkIds: [...focusLinkIds],
        nodeColors,
        linkColors,
        nodeOpacities,
        linkOpacities,
        emphasizedNodeIds: [...emphasizedNodeIds],
        emphasizedLinkIds: [...emphasizedLinkIds],
        linkMode: slideName.startsWith('inter-subgraph-') ? 'cross-group' : 'exact',
    };
}
