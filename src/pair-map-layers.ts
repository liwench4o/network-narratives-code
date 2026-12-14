import type { Colors } from '@flowmap.gl/core';
import type { LinkItem } from './interfaces';
import { endpointShades, TOUR_FOCUS_COLORS, type TourFocus } from './tour/focus';

interface PairMapLayer {
    role: string;
    nodeIds: string[];
    links: LinkItem[];
    colors: Colors;
    opacity: number;
    radius: number;
    thickness: number;
}

function layer(
    role: string,
    nodeIds: string[],
    links: LinkItem[],
    nodeColor: string,
    linkColor: string,
    radius: number,
    thickness: number,
    opacity = 1,
): PairMapLayer {
    return {
        role,
        nodeIds,
        links,
        opacity,
        radius,
        thickness,
        colors: {
            locationCircles: { inner: nodeColor, incoming: nodeColor, outgoing: nodeColor, highlighted: nodeColor },
            flows: { scheme: [linkColor, linkColor], highlighted: linkColor },
        },
    };
}

/** Map link widths shared by the comparison and path tours. */
export const FOCUS_LINK_WIDTH = 2;
export const SINGLED_OUT_LINK_WIDTH = 4;

/** Project the same pair focus as the node-link view into ordered map layers. */
export function pairMapLayers(
    slideName: string,
    pair: readonly string[],
    focus: TourFocus,
    byId: ReadonlyMap<string, LinkItem>,
): PairMapLayer[] {
    const result: PairMapLayer[] = [];
    const focused = new Set(focus.nodeIds);
    const emphasis = new Set(focus.emphasizedNodeIds ?? pair);
    const focusedLinks = focus.linkIds.flatMap((id) => byId.get(id) ?? []);
    const balance = slideName.endsWith('-in-out-balance');
    const incident = balance || slideName.endsWith('-degree') || slideName.endsWith('-ranking');
    const currentIndex = slideName.startsWith('node-b-') ? 1 : 0;
    const shades = endpointShades(currentIndex);
    const nodeColor = incident
        ? shades.light
        : slideName === 'common-neighbors'
        ? TOUR_FOCUS_COLORS.commonNeighbor
        : TOUR_FOCUS_COLORS.path;
    const minimumWeight = slideName === 'shortest-path-minimum-weight';
    const linkColor = incident
        ? shades.node
        : minimumWeight
        ? TOUR_FOCUS_COLORS.path
        : focus.linkColors?.[focus.linkIds[0]] ?? nodeColor;
    // Two link widths, as on the subgraph pages: a set of links (a route, a
    // node's links) keeps the focus width, and only a link the page names on
    // its own (the minimum-weight hop) is drawn thick.
    if (focused.size >= 2 && slideName !== 'pair-selection') {
        result.push(
            layer('focus', focus.nodeIds, balance ? [] : focusedLinks, nodeColor, linkColor, 4, FOCUS_LINK_WIDTH),
        );
    }
    if (balance) {
        // Incoming links take the node's own color, outgoing links its light
        // shade; a self-loop (no arrow on a map) is a ring in the node color.
        const directions = { incoming: shades.node, outgoing: shades.light, loop: shades.node };
        for (const [direction, color] of Object.entries(directions)) {
            const edges = focusedLinks.filter((link) =>
                direction === 'loop'
                    ? link.origin === link.dest
                    : link.origin !== link.dest && (direction === 'incoming') === (link.dest === pair[currentIndex]),
            );
            if (edges.length) {
                const nodeIds = Array.from(new Set(edges.flatMap((link) => [link.origin, link.dest])));
                // FlowMapLayer suppresses zero-length arrows. A ring under the endpoint
                // represents a self-loop, which the caption counts in both directions.
                result.push(
                    layer(
                        direction,
                        nodeIds,
                        edges,
                        direction === 'loop' ? color : shades.light,
                        color,
                        direction === 'loop' ? 10 : 0,
                        FOCUS_LINK_WIDTH,
                    ),
                );
            }
        }
    }
    if (minimumWeight) {
        const minimumId = focus.emphasizedLinkIds?.[0] ?? '';
        const minimum = byId.get(minimumId);
        if (minimum) {
            const color = focus.linkColors?.[minimumId] ?? linkColor;
            result.push(
                layer(
                    'minimum-weight',
                    [minimum.origin, minimum.dest],
                    [minimum],
                    color,
                    color,
                    5,
                    SINGLED_OUT_LINK_WIDTH,
                ),
            );
        }
    }
    // Draw endpoints last so the route or a neighbor cannot cover their A/B colors.
    pair.slice(0, 2).forEach((id, index) => {
        if (!focused.has(id) || pair.indexOf(id) !== index) return;
        const color = index === 0 ? TOUR_FOCUS_COLORS.subgraphA : TOUR_FOCUS_COLORS.subgraphB;
        const active = emphasis.has(id);
        result.push(layer(index === 0 ? 'a' : 'b', [id], [], color, color, active ? 6 : 5, 0, active ? 1 : 0.8));
    });
    return result;
}
