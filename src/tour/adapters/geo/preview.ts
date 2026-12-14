import { DEFAULT_FLOW_COLOR_SCHEME as overviewColors } from '../../../constant';
import type { LinkItem, NodeItem } from '../../../interfaces';
import { SELECTION_HALO_PADDING, selectionHaloTint } from '../../../map-selection-halos';
import { pathMapColors } from '../../../path-slide-focus';
import { CONTEXT_MAP_COLORS, PRIMARY_MAP_COLORS, SECONDARY_MAP_COLORS, TOUR_PALETTE } from '../../../tour-palette';
import type { GeoLayerPlan, GeoPlan } from './plan';

const contextColors = { ...CONTEXT_MAP_COLORS, ...overviewColors };
const roles = [
    { suffix: '-a', color: TOUR_PALETTE.primary, light: TOUR_PALETTE.primaryLight, colors: PRIMARY_MAP_COLORS },
    { suffix: '-b', color: TOUR_PALETTE.secondary, light: TOUR_PALETTE.secondaryLight, colors: SECONDARY_MAP_COLORS },
];

/** Before playback, a pair shows each endpoint's neighborhood. A lasso shows only internal links. */
export function previewPlan(locations: NodeItem[], flows: LinkItem[], selectedIds: string[]): GeoPlan {
    const picking = selectedIds.length > 0 && selectedIds.length < locations.length;
    const layers: GeoLayerPlan[] = [
        {
            id: 'flow-map-layer',
            locations,
            flows,
            style: 'weighted',
            pickable: true,
            colors: picking ? contextColors : overviewColors,
            opacity: 1,
            selectedLocationIds: selectedIds.length ? selectedIds : undefined,
        },
    ];
    const plan: GeoPlan = { mode: 'interactive', locations, layers, missingNodeIds: [] };
    if (!picking) return plan;

    const group = selectedIds.length > 2;
    const picks = (group ? [selectedIds] : selectedIds.map((id) => [id])).map((ids, index) => ({
        ...roles[index],
        ids,
        selected: new Set(ids),
        neighborhood: group ? undefined : new Set(ids),
        edges: [] as LinkItem[],
        neighbors: [] as NodeItem[],
        markers: [] as NodeItem[],
    }));
    // Visit each source row once, retaining input order and the original event references for picking.
    for (const edge of flows) {
        const { origin, dest } = edge;
        for (const pick of picks) {
            const from = pick.selected.has(origin);
            const to = pick.selected.has(dest);
            if (group ? from && to : from || to) {
                pick.edges.push(edge);
                pick.neighborhood?.add(origin);
                pick.neighborhood?.add(dest);
            }
        }
    }
    for (const node of locations) {
        for (const pick of picks) {
            if (pick.selected.has(node.id)) pick.markers.push(node);
            if (pick.neighborhood?.has(node.id)) pick.neighbors.push(node);
        }
    }

    const markers: GeoLayerPlan[] = [];
    for (const { suffix, color, light, colors, ids, edges, neighbors, markers: nodes } of picks) {
        const prefix = 'geo-flow-picked' + (group ? '' : suffix);
        layers.push({
            id: prefix + '-links-layer',
            locations: group ? nodes : neighbors,
            flows: edges,
            style: 'weighted',
            colors: group
                ? colors
                : {
                      ...colors,
                      locationCircles: { inner: light, incoming: light, outgoing: light, highlighted: light },
                  },
            pickable: false,
            opacity: 0.85,
            maxLocationCircleSize: 3,
            maxFlowThickness: 3,
        });
        const radius = group ? 4 : 5;
        const marker: GeoLayerPlan = {
            id: prefix + '-layer',
            locations: nodes,
            selectedLocationIds: ids,
            flows: [],
            colors: pathMapColors(color),
            style: 'weighted',
            pickable: false,
            opacity: 1,
            maxLocationCircleSize: radius,
            maxFlowThickness: 0,
        };
        markers.push(
            {
                ...marker,
                id: marker.id + '-halo',
                colors: pathMapColors(selectionHaloTint(color)),
                maxLocationCircleSize: radius + SELECTION_HALO_PADDING,
            },
            marker,
        );
    }
    layers.push(...markers);
    return plan;
}
