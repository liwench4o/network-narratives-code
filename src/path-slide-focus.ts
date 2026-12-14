import { pathStop } from './tour/selection-slides';
import type { Colors } from '@flowmap.gl/core';
import type { LinkItem } from './interfaces';
import { extremeWeightFocus } from './tour-metrics';
import { TOUR_PALETTE } from './tour-palette';
import { routeFacts } from './tour/families/route';
import type { GraphView } from './tour/graph-view';

// Follow-a-path roles in the tour palette: the route is the primary steel, the
// current step is plum, and the current node's own links are the light shade
// of plum. Sand stays reserved for what two selections share.
export const PATH_COLORS = {
    route: TOUR_PALETTE.primary,
    step: TOUR_PALETTE.secondary,
    neighbors: TOUR_PALETTE.secondaryLight,
} as const;

export function pathMapColors(color: string): Colors {
    return {
        flows: { scheme: [color, color], highlighted: color },
        locationCircles: { inner: color, incoming: color, outgoing: color, highlighted: color },
    };
}

/**
 * On the map a highlight's links are drawn at one of the two widths the
 * comparison tours use: a node's links keep the focus width (2) like the
 * route, and the one link a page names (the strongest or weakest hop, the next
 * step) is drawn at 4.
 */
export interface PathHighlight {
    role: 'metric' | 'degree' | 'outside-neighbors' | 'next-link' | 'current';
    nodeIds: string[];
    links: LinkItem[];
    color: string;
    nodeSize: number;
    linkWidth: number;
}

export { pathStop };

export function outsidePathLinks(current: string, pathIds: string[], links: LinkItem[]) {
    const pathSet = new Set(pathIds);
    return links.filter(
        (link) =>
            (link.origin === current && !pathSet.has(link.dest)) ||
            (link.dest === current && !pathSet.has(link.origin)),
    );
}

/** Registered pages use the same route, current stop and source events as the caption. */
export function routeHighlights(slide: string, view: GraphView, ids: readonly string[]): PathHighlight[] {
    const route = routeFacts(view, ids);
    if (!route.valid) return [];
    return highlightsFor(
        slide,
        ids,
        route.links,
        (strongest) => (strongest ? route.strongest : route.weakest)?.link,
        (index, outside) => {
            const stop = route.stop(index)!;
            const edges = outside ? stop.outsideEdgeIds : stop.incidentEdgeIds;
            return edges.map((id) => view.edgeById.get(id)!);
        },
    );
}

/** Compatibility for callers that already resolved a route to its original rows. */
export function getPathSlideHighlights(
    slideName: string,
    pathIds: string[],
    pathLinks: LinkItem[],
    links: LinkItem[],
): PathHighlight[] {
    return highlightsFor(
        slideName,
        pathIds,
        pathLinks,
        (strongest) => extremeWeightFocus(pathLinks, strongest).links[0],
        (index, outside) => {
            const current = pathIds[index];
            return outside
                ? outsidePathLinks(current, pathIds, links)
                : links.filter((link) => link.origin === current || link.dest === current);
        },
    );
}

/** Detail overlays in drawing order. The current stop always sits above its neighbors. */
function highlightsFor(
    slideName: string,
    pathIds: readonly string[],
    pathLinks: readonly LinkItem[],
    extreme: (strongest: boolean) => LinkItem | undefined,
    neighbors: (index: number, outside: boolean) => LinkItem[],
): PathHighlight[] {
    if (slideName === 'path-strongest-link' || slideName === 'path-weakest-link') {
        const link = extreme(slideName === 'path-strongest-link');
        return link
            ? [
                  {
                      role: 'metric',
                      nodeIds: [link.origin, link.dest],
                      links: [link],
                      color: PATH_COLORS.step,
                      nodeSize: 7,
                      linkWidth: 4,
                  },
              ]
            : [];
    }

    const step = pathStop(slideName);
    if (!step) return [];
    const { index, kind } = step;
    const current = pathIds[index];
    if (current === undefined) return [];

    const highlights: PathHighlight[] = [];
    if (kind === 'degree' || kind === 'outside-neighbors') {
        const incident = neighbors(index, kind === 'outside-neighbors');
        if (incident.length) {
            highlights.push({
                role: kind,
                nodeIds: [...new Set(incident.flatMap((link) => [link.origin, link.dest]))],
                links: incident,
                color: PATH_COLORS.neighbors,
                nodeSize: 4,
                linkWidth: 2,
            });
        }
    } else if (kind === 'next-link' && index + 1 < pathIds.length && pathLinks[index]) {
        highlights.push({
            role: 'next-link',
            nodeIds: [current, pathIds[index + 1]],
            links: [pathLinks[index]],
            color: PATH_COLORS.step,
            nodeSize: 6,
            linkWidth: 4,
        });
    }
    highlights.push({
        role: 'current',
        nodeIds: [current],
        links: [],
        color: PATH_COLORS.step,
        nodeSize: 8,
        linkWidth: 0,
    });
    return highlights;
}
