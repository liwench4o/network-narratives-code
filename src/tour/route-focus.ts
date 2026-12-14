import { PATH_COLORS, routeHighlights, type PathHighlight } from '../path-slide-focus';
import { routeFacts } from './families/route';
import type { TourFocus } from './focus';
import type { GraphView } from './graph-view';

export { routeCaption } from '../path-captions';
export { routeHighlights, type PathHighlight };

/** Detail overlays override the muted path in the same order in both renderers. */
export function routeFocus(
    slideName: string,
    view: GraphView,
    pathIds: readonly string[],
    highlights: readonly PathHighlight[] = routeHighlights(slideName, view, pathIds),
): TourFocus {
    const path = routeFacts(view, pathIds);
    if (!path.valid) return { nodeIds: [], linkIds: [], linkMode: 'exact' };
    const nodeColors: Record<string, string> = Object.fromEntries(pathIds.map((id) => [id, PATH_COLORS.route]));
    const linkColors: Record<string, string> = Object.fromEntries(path.edgeIds.map((id) => [id, PATH_COLORS.route]));
    const contextOpacity = highlights.length ? 0.45 : 1;
    const nodeOpacities: Record<string, number> = Object.fromEntries(pathIds.map((id) => [id, contextOpacity]));
    const linkOpacities: Record<string, number> = Object.fromEntries(path.edgeIds.map((id) => [id, contextOpacity]));
    const emphasizedNodes = new Set(slideName === 'path-node-count' ? pathIds : []);
    const emphasizedLinks = new Set(slideName === 'path-average-weight-comparison' ? path.edgeIds : []);

    for (const highlight of highlights) {
        for (const id of highlight.nodeIds) {
            nodeColors[id] = highlight.color;
            nodeOpacities[id] = 1;
            if (highlight.role === 'current' || highlight.role === 'metric') emphasizedNodes.add(id);
        }
        for (const link of highlight.links) {
            const id = view.idOf(link);
            linkColors[id] = highlight.color;
            linkOpacities[id] = 1;
            emphasizedLinks.add(id);
        }
    }

    return {
        nodeIds: [...new Set([...pathIds, ...highlights.flatMap((highlight) => highlight.nodeIds)])],
        linkIds: [...new Set([...path.edgeIds, ...emphasizedLinks])],
        nodeColors,
        linkColors,
        nodeOpacities,
        linkOpacities,
        emphasizedNodeIds: [...emphasizedNodes],
        emphasizedLinkIds: [...emphasizedLinks],
        linkMode: 'exact',
    };
}
