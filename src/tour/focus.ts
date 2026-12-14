import { TOUR_PALETTE } from '../tour-palette';
import type { TourSelection } from '../interfaces';

export type TourFocusLinkMode = 'exact' | 'incident' | 'cross-group';

export { semanticSelectionKind } from './selection-slides';

export interface TourFocus {
    nodeIds: string[];
    linkIds: string[];
    nodeColors?: Record<string, string>;
    nodeOpacities?: Record<string, number>;
    linkColors?: Record<string, string>;
    linkOpacities?: Record<string, number>;
    emphasizedNodeIds?: string[];
    emphasizedLinkIds?: string[];
    linkMode?: TourFocusLinkMode;
}

/**
 * Role colors of the newer tours, from the tour palette (see tour-palette.ts):
 * - A is steel, B is plum, in every tour and on the picked-node markers.
 * - Anything that belongs to one node (its neighbors, links out of it) is the
 *   light shade of that node's color, so the slide reads as "A's neighborhood".
 * - Sand marks what joins A and B: common neighbors, links between groups and
 *   the paths between the two nodes.
 * - Context is the slate gray of the app chrome.
 */
export const TOUR_FOCUS_COLORS = {
    subgraphA: TOUR_PALETTE.primary,
    subgraphB: TOUR_PALETTE.secondary,
    subgraphALight: TOUR_PALETTE.primaryLight,
    subgraphBLight: TOUR_PALETTE.secondaryLight,
    commonNeighbor: TOUR_PALETTE.shared,
    /** A path between the two compared nodes joins them, so it shares the sand. */
    path: TOUR_PALETTE.shared,
    /** The one link a slide singles out on such a path (minimum weight). */
    pathEmphasis: TOUR_PALETTE.sharedHover,
    background: TOUR_PALETTE.contextNode,
    backgroundLink: TOUR_PALETTE.contextLink,
    /** Label ink for highlighted nodes on the node-link view. */
    label: TOUR_PALETTE.labelInk,
} as const;

/** Shades of one endpoint's color: the node and links into it, and the light shade for neighbors and links out of it. */
export function endpointShades(index: number): { node: string; light: string } {
    return index === 0
        ? { node: TOUR_FOCUS_COLORS.subgraphA, light: TOUR_FOCUS_COLORS.subgraphALight }
        : { node: TOUR_FOCUS_COLORS.subgraphB, light: TOUR_FOCUS_COLORS.subgraphBLight };
}

export { getEdgeId as edgeId } from './graph-view';

/**
 * Halos for the user's own selection in the comparison tours, keyed by node id.
 *
 * The older tours mark a selected node with a soft disc behind it and leave the
 * node's own color alone. The comparison tours keep that mark and give it the
 * node's role: every member of subgraph A, or node A, sits on a steel disc and
 * B on a plum one, before the tour starts and on every slide. The slide then
 * only has to say what it is about (node color, size, links), while the halo
 * keeps saying which nodes the user picked.
 */
export function selectionHaloColors(selection: TourSelection | undefined): Record<string, string> {
    const halos: Record<string, string> = {};
    const roles = selectionRoles(selection);
    roles.a.forEach((id) => (halos[id] = TOUR_PALETTE.primaryHalo));
    roles.b.forEach((id) => (halos[id] = TOUR_PALETTE.secondaryHalo));
    return halos;
}

/**
 * The user's selection by role, for the halos of both views: subgraph A or
 * node A, subgraph B or node B, and the route of a followed path, which is
 * drawn in the first role's steel.
 */
export function selectionRoles(selection: TourSelection | undefined): { a: string[]; b: string[] } {
    if (selection?.kind === 'two-subgraphs') return { a: [...selection.groups.a], b: [...selection.groups.b] };
    if (selection?.kind === 'two-nodes') {
        const [a, b] = selection.nodeIds;
        return { a: a ? [a] : [], b: b && b !== a ? [b] : [] };
    }
    if (selection?.kind === 'path') return { a: Array.from(new Set(selection.nodeIds)), b: [] };
    return { a: [], b: [] };
}
