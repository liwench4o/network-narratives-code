import type { Colors } from '@flowmap.gl/core';
import type { LinkItem } from '../../../interfaces';
import { mapSelectionHalos } from '../../../map-selection-halos';
import { pairMapLayers } from '../../../pair-map-layers';
import { pathMapColors, PATH_COLORS } from '../../../path-slide-focus';
import { subgraphMapLayerStyle } from '../../../subgraph-comparison';
import {
    CONTEXT_MAP_COLORS,
    mapBackgroundLinkStyle,
    roleMapColors,
    PRIMARY_MAP_COLORS,
    SECONDARY_MAP_COLORS,
    SHARED_MAP_COLORS,
} from '../../../tour-palette';
import type { GraphView } from '../../graph-view';
import type { TourScene } from '../../scene';
import type { GeoData, GeoLayerPlan, GeoMarkStyle, GeoPlan } from './plan';

const groupColors = { a: PRIMARY_MAP_COLORS, b: SECONDARY_MAP_COLORS, cross: SHARED_MAP_COLORS };
const transparent = pathMapColors('rgba(0,0,0,0)');
const selected = roleMapColors('#d9822b', '#f6c27a', '#b45309');
const candidate = roleMapColors('#f6c27a', '#fff1df', '#ea9d3c');

type MarkFactory = (
    role: string,
    nodeIds: string[],
    links: LinkItem[],
    colors: Colors,
    opacity: number,
    style: GeoMarkStyle,
) => GeoLayerPlan;

function routeMarks(
    route: NonNullable<TourScene['route']>,
    mark: MarkFactory,
    links: (ids: readonly string[]) => LinkItem[],
    radius: number,
): GeoLayerPlan[] {
    const marks: GeoLayerPlan[] = [];
    const { id: pageId, ids, edgeIds, highlights, candidateIds, candidateEdgeIds = [] } = route;
    const endpoint = ids[ids.length - 1];
    if (!ids.length) return [];
    const path = links(edgeIds);
    if (candidateIds) {
        marks.push(
            mark('path-build-selected', ids, path, selected, 1, { maxLocationCircleSize: 7, maxFlowThickness: 3 }),
            mark('path-current', [endpoint], [], selected, 1, { maxLocationCircleSize: 8, maxFlowThickness: 0 }),
        );
        if (candidateIds.length) {
            marks.push(
                mark('path-candidate-links', [endpoint, ...candidateIds], links(candidateEdgeIds), candidate, 1, {
                    maxLocationCircleSize: 0,
                    maxFlowThickness: 2,
                }),
                mark('path-candidate', candidateIds, [], candidate, 1, {
                    maxLocationCircleSize: 6,
                    maxFlowThickness: 0,
                }),
            );
        }
    } else {
        marks.push(
            mark('path-focus', ids, path, pathMapColors(PATH_COLORS.route), highlights.length ? 0.45 : 1, {
                maxLocationCircleSize: radius,
                maxFlowThickness: pageId === 'path-average-weight-comparison' ? 4 : 2,
            }),
        );
        for (const item of highlights) {
            marks.push(
                mark('path-' + item.role, item.nodeIds, item.links, pathMapColors(item.color), 1, {
                    maxLocationCircleSize: item.nodeSize,
                    maxFlowThickness: item.linkWidth,
                }),
            );
        }
    }
    return marks;
}

/** A single stack serves playback, selection previews and snapshots. The camera uses scene.subject independently. */
export function selectionLayers(
    { comparison, route, selection, contextEdges }: TourScene,
    view: GraphView,
    { locations, flows, drawable, subset }: GeoData,
    mode: GeoPlan['mode'],
    activeTourSlide: boolean,
): GeoLayerPlan[] | undefined {
    const page = route ?? comparison;
    if (!page) return undefined;
    const prefix = mode === 'static' ? 'geo-static-' : 'geo-flow-';
    const id = (role: string) => prefix + role + '-layer';
    const mark: MarkFactory = (role, nodeIds, links, colors, opacity, style) => {
        return {
            id: id(role),
            ...subset(nodeIds, mode),
            flows: links.filter(drawable),
            style: 'weighted',
            pickable: false,
            colors,
            opacity,
            ...style,
        };
    };

    const marks: GeoLayerPlan[] = [];
    const directions: GeoLayerPlan[] = [];
    let pick: string;
    let pickFlows = flows;
    let pickLocations: Pick<GeoLayerPlan, 'locations' | 'selectedLocationIds'> = { locations };
    let radius = 4;
    const links = (ids: readonly string[]) => ids.flatMap((key) => view.edgeById.get(key) ?? []);
    const editing = route?.candidateIds !== undefined;
    const pageId = page.id;
    if ('highlights' in page) {
        pick = 'path';
        radius = pageId === 'path-node-count' ? 6 : 4;
        const { ids, edgeIds, candidateIds, candidateEdgeIds = [] } = page;
        marks.push(...routeMarks(page, mark, links, radius));
        const endpoint = ids[ids.length - 1];
        if (candidateIds && ids.length) pickLocations = subset([...ids, ...candidateIds], mode);
        // Editing permits only draft and candidate events. Playback also allows inspection of the last stop's links.
        if (ids.length && (editing || ids.length >= 2)) {
            const extra = editing ? candidateEdgeIds : view.incident(endpoint);
            pickFlows = links(
                [...new Set([...edgeIds, ...extra])].sort((a, b) => view.sourceOrder(a) - view.sourceOrder(b)),
            ).filter(drawable);
        }
    } else if (page.kind === 'pair') {
        radius = 6;
        for (const entry of pairMapLayers(page.id, page.ids, page.focus, view.edgeById)) {
            const target = entry.role === 'incoming' || entry.role === 'outgoing' ? directions : marks;
            target.push(
                mark('two-node-' + entry.role, entry.nodeIds, entry.links, entry.colors, entry.opacity, {
                    maxLocationCircleSize: entry.radius,
                    maxFlowThickness: entry.thickness,
                }),
            );
        }
        pick = marks.length ? 'two-node-pick' : 'two-node';
    } else {
        for (const entry of page.layers) {
            const { locationIds, ...style } = subgraphMapLayerStyle(entry);
            marks.push(mark(entry.id, locationIds, entry.links, groupColors[entry.role], entry.opacity, style));
        }
        pick = marks.length ? 'subgraph-pick' : 'subgraph-selection';
    }

    const halos = !editing && marks.length ? mapSelectionHalos(selection, locations, radius) : [];
    // Empty context is intentional on a page with no relevant links.
    const context = activeTourSlide && contextEdges ? links(contextEdges).filter(drawable) : flows;
    const background: GeoLayerPlan[] = editing
        ? [
              {
                  id: id('path-build-background'),
                  locations,
                  flows,
                  style: 'weighted',
                  pickable: false,
                  colors: CONTEXT_MAP_COLORS,
                  opacity: 0.72,
                  maxLocationCircleSize: 2,
                  maxFlowThickness: 1,
              },
          ]
        : [
              {
                  id: id('semantic-background'),
                  locations,
                  flows: context,
                  style: 'weighted',
                  pickable: false,
                  maxLocationCircleSize: 0,
                  ...mapBackgroundLinkStyle(pageId, activeTourSlide),
              },
              {
                  id: id('semantic-background-nodes'),
                  locations,
                  flows: [],
                  style: 'nodes',
                  pickable: false,
                  colors: CONTEXT_MAP_COLORS,
                  opacity: 0.75,
                  maxLocationCircleSize: 2,
                  maxFlowThickness: 0,
              },
          ];
    const haloLayers = halos.map((halo) =>
        mark('selection-' + halo.role + '-halo', halo.nodeIds, [], pathMapColors(halo.color), 1, {
            maxLocationCircleSize: halo.radius,
            maxFlowThickness: 0,
        }),
    );
    return [
        ...background,
        ...directions,
        ...haloLayers,
        ...marks,
        {
            id: id(pick),
            ...pickLocations,
            flows: pickFlows,
            style: 'weighted',
            pickable: true,
            colors: transparent,
            opacity: 0,
            maxLocationCircleSize: 10,
            maxFlowThickness: 8,
        },
    ];
}
