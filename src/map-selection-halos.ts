import type { NodeItem, TourSelection } from './interfaces';
import { TOUR_PALETTE } from './tour-palette';
import { selectionRoles } from './tour/focus';

/**
 * The selected-node style of the map, as the picking state draws it before a
 * tour starts: a disc in the light tint of the role color, a few pixels wider
 * than the node. The tint is drawn opaque rather than the role color made
 * translucent: FlowMapLayer draws every location as three stacked circles, so
 * a low layer opacity compounds into a nearly solid ring the color of the node.
 */
export const SELECTION_HALO_PADDING = 3;

/** The halo tint behind a node drawn in a role color. */
export function selectionHaloTint(color: string): string {
    if (color === TOUR_PALETTE.primary) return TOUR_PALETTE.primaryTint;
    if (color === TOUR_PALETTE.secondary) return TOUR_PALETTE.secondaryTint;
    return TOUR_PALETTE.contextNode;
}

export interface MapSelectionHalo {
    role: 'a' | 'b';
    nodeIds: string[];
    color: string;
    radius: number;
}

/**
 * Halos for the user's own selection on a slide of the newer tours: subgraph A
 * or node A (and a followed route) on a steel disc, subgraph B or node B on a
 * plum one. The older tours keep a node's highlight and its selection apart in
 * the same way, so the slide's own marks only say what the slide is about
 * while the halos keep saying which nodes the user chose.
 */
export function mapSelectionHalos(
    selection: TourSelection | undefined,
    locations: NodeItem[],
    nodeRadius: number,
): MapSelectionHalo[] {
    const known = new Set(locations.map((location) => location.id));
    const roles = selectionRoles(selection);
    return (['a', 'b'] as const).flatMap((role) => {
        const nodeIds = roles[role].filter((id) => known.has(id));
        if (!nodeIds.length) return [];
        return [
            {
                role,
                nodeIds,
                color: selectionHaloTint(role === 'a' ? TOUR_PALETTE.primary : TOUR_PALETTE.secondary),
                radius: nodeRadius + SELECTION_HALO_PADDING,
            },
        ];
    });
}
