import type { Colors } from '@flowmap.gl/core';

/**
 * Steel, plum and sand: the highlight palette of the newer tours (compare two
 * nodes, possible paths, follow a path, compare two subgraphs), chosen to sit
 * with the app's blue-gray chrome.
 *
 * - Steel blue, from the app's own accent family, marks the first item:
 *   node A, subgraph A, the route of a followed path.
 * - Muted plum marks the second item: node B, subgraph B, the current step of a path.
 * - Sand marks what joins the two: common neighbors, links between the
 *   subgraphs, and the paths that connect A and B.
 * - Anything that belongs to one item (its neighbors, links out of it) is the
 *   light shade of that item's color, never a darker one.
 * - Context is the slate gray of the chrome.
 *
 * Checked with the dataviz palette validator against the map canvas (#f3f4f6):
 * primary and secondary reach 3:1 contrast, and the worst color-blind pair
 * (steel and plum, deuteranopia) is OKLab ΔE 9.4. Sand is kept lighter on
 * purpose so shared items recede behind A and B (2.3:1); the tour legend
 * names it, and the minimum-weight link uses the darker sharedHover.
 */
export const TOUR_PALETTE = {
    primary: '#316da2',
    primaryLight: '#5f8eba',
    primaryTint: '#b6d1ec',
    primaryHover: '#175689',
    secondary: '#8f486c',
    secondaryLight: '#aa6e8b',
    secondaryTint: '#e7c2d2',
    secondaryHover: '#763155',
    shared: '#cf9951',
    sharedTint: '#edd3b4',
    sharedHover: '#a56c26',
    contextNode: '#b3bac5',
    contextLink: '#c3cad4',
    contextHover: '#9aa1ac',
    /** Label ink on the node-link view; the node beside a label carries the color. */
    labelInk: '#1e293b',
    /** Ring around highlighted nodes, so they lift off links without a dark outline. */
    ring: '#ffffff',
    /**
     * Halos behind the nodes the user selected, in the selection style of the
     * older tours (Network Overview, Ego Network), which mark a selected node
     * with a soft disc behind it. Here the disc carries the node's role, so
     * group A and node A sit on a steel disc and B on a plum one; overlapping
     * halos of one group deepen into a region. The alpha keeps nodes, links
     * and labels readable on top.
     */
    primaryHalo: 'rgba(49, 109, 162, 0.2)',
    secondaryHalo: 'rgba(143, 72, 108, 0.2)',
} as const;

/** flowmap.gl colors for one role: links run from the tint (weak) to the full color (strong). */
export function roleMapColors(full: string, tint: string, hover: string): Colors {
    return {
        flows: { scheme: [tint, full], highlighted: hover },
        locationCircles: { inner: full, incoming: full, outgoing: full, highlighted: hover },
    };
}

export const PRIMARY_MAP_COLORS = roleMapColors(
    TOUR_PALETTE.primary,
    TOUR_PALETTE.primaryTint,
    TOUR_PALETTE.primaryHover,
);
export const SECONDARY_MAP_COLORS = roleMapColors(
    TOUR_PALETTE.secondary,
    TOUR_PALETTE.secondaryTint,
    TOUR_PALETTE.secondaryHover,
);
export const SHARED_MAP_COLORS = roleMapColors(TOUR_PALETTE.shared, TOUR_PALETTE.sharedTint, TOUR_PALETTE.sharedHover);
export const CONTEXT_MAP_COLORS = roleMapColors(
    TOUR_PALETTE.contextNode,
    TOUR_PALETTE.contextLink,
    TOUR_PALETTE.contextHover,
);

const SELECTION_BACKGROUND_LINKS = {
    colors: CONTEXT_MAP_COLORS,
    opacity: 0.12,
    maxFlowThickness: 1,
};

const PLAYBACK_BACKGROUND_LINKS = {
    colors: {
        ...CONTEXT_MAP_COLORS,
        flows: { scheme: ['#c9c9c9', '#c9c9c9'] },
        outlineColor: 'rgba(190,190,190,0.015)',
    },
    // Local context has fewer overlapping strokes than a whole-network view.
    opacity: 0.09,
    maxFlowThickness: 0.8,
    getFlowMagnitude: () => 1,
    // Flowmap caches the preview's weight range when playback reuses the same flows.
    flowMagnitudeExtent: [0, 1] as [number, number],
};

/** Keep weighted links visible when choosing nodes, groups or a path before playback. */
export function mapBackgroundLinkStyle(slideName: string, activeTourSlide = true) {
    return !activeTourSlide || slideName === 'pair-selection' || slideName === 'subgraph-selection'
        ? SELECTION_BACKGROUND_LINKS
        : PLAYBACK_BACKGROUND_LINKS;
}
