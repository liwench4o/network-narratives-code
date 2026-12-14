import { pathStop, routeSlides } from './selection-slides';
import { unavailable, type Family, type PageQuery } from './family';
import { routeCandidates, routeFacts } from './families/route';
import type { GraphView } from './graph-view';
import type { TourFocus } from './focus';
import { routeLegend } from './legend';
import { routeFocus, routeHighlights } from './route-focus';
import { routeCaptionCopy } from '../path-captions';
import { captionFields, copy } from './terminology';
import type { TourScene } from './scene';

export function routeEligible(id: string, view: GraphView, query: PageQuery) {
    const route = routeFacts(view, query.ids);
    if (!route.valid) return false;
    const stop = pathStop(id);
    if (stop) return stop.index < query.ids.length && (stop.kind !== 'next-link' || stop.index + 1 < query.ids.length);
    if (id === 'path-average-weight-comparison') return query.hasMeaningfulLinkWeights !== false && route.complete;
    if (id === 'path-strongest-link' || id === 'path-weakest-link')
        return query.hasMeaningfulLinkWeights !== false && route.varied;
    return true;
}

function draftFocus(ids: string[], edgeIds: string[], candidates: string[], events: string[]): TourFocus {
    const endpoint = ids[ids.length - 1];
    const paint = (selected: string[], choices: string[]) =>
        Object.fromEntries([...choices.map((id) => [id, '#f6c27a']), ...selected.map((id) => [id, '#d9822b'])]);
    return {
        nodeIds: [...ids, ...candidates],
        linkIds: [...edgeIds, ...events],
        nodeColors: paint(ids, candidates),
        linkColors: paint(edgeIds, events),
        emphasizedNodeIds: endpoint ? [endpoint] : [],
        emphasizedLinkIds: edgeIds,
        nodeOpacities: Object.fromEntries(candidates.map((id) => [id, 0.85])),
        linkMode: 'exact',
    };
}

function draftCandidates(view: GraphView, ids: string[], allowed?: readonly string[]) {
    const { nodes, edgeIds } = routeCandidates(view, ids);
    if (!allowed) return { candidateIds: nodes, candidateEdgeIds: edgeIds };
    const enabled = new Set(allowed);
    const candidateIds = nodes.filter((id) => enabled.has(id));
    const endpoint = ids[ids.length - 1];
    const candidateEdgeIds = edgeIds.filter((id) => {
        const edge = view.edgeById.get(id)!;
        return enabled.has(edge.origin === endpoint ? edge.dest : edge.origin);
    });
    return { candidateIds, candidateEdgeIds };
}

function directedStarts(view: GraphView) {
    const starts = new Set<string>();
    for (const { origin, dest } of view.edges) {
        if (origin !== dest) starts.add(origin);
    }
    return { candidateIds: [...starts], candidateEdgeIds: [] };
}

/** Describe only the stops and unique next nodes that the editor actually draws. */
function draftCaption(
    view: GraphView,
    ids: string[],
    candidates: readonly string[],
    valid: boolean,
    showStarts: boolean,
) {
    if (!valid) return copy`This path is unavailable in the current view. Undo the last node or clear the path.`;
    if (!ids.length) {
        if (showStarts) {
            return candidates.length
                ? copy`Choose a highlighted starting node. Each step follows an outgoing link.`
                : copy`No links connect different nodes in this view. Adjust the filters or exit path mode.`;
        }
        return view.directed
            ? copy`Choose a starting node with an outgoing link.`
            : copy`Choose a starting node to build a path.`;
    }
    const label = (id: string) => view.nodeById.get(id)?.name || id;
    const path = ids.map(label).join(' → ');
    if (!candidates.length) {
        const reason = view.directed
            ? copy`No outgoing link is available for the next step.`
            : copy`No next node is available.`;
        const action =
            ids.length > 1 ? 'Select “Finish path” or undo the last step.' : 'Undo and choose another start.';
        return copy`${path}. ${reason} ${action}`;
    }
    if (view.directed && candidates.length > 3) {
        return copy`${path}. Next, follow an outgoing link to one of the ${candidates.length} highlighted nodes.`;
    }
    const choices = candidates.slice(0, 3).map(label).join(', ');
    const more = candidates.length > 3 ? ` and ${candidates.length - 3} more` : '';
    if (view.directed) {
        const next = candidates.length === 1 ? choices : copy`a highlighted node (${choices})`;
        return copy`${path}. Next, follow an outgoing link to ${next}.`;
    }
    return candidates.length === 1
        ? copy`${path}. The next node is ${choices}.`
        : copy`${path}. Choose the next node from the highlighted options (${choices}${more}).`;
}

export const routes: Family = {
    ids: routeSlides,
    eligible: routeEligible,
    resolve(id, view, query) {
        const route = routeFacts(view, query.ids);
        const editing = !!query.editing;
        const step = pathStop(id);
        if (step && step.index >= query.ids.length) return unavailable(routeCaptionCopy(id, view, query));
        const valid =
            route.valid ||
            (editing && (query.ids.length === 0 || (query.ids.length === 1 && view.nodeById.has(query.ids[0]))));
        // A missing hop invalidates the whole route. Retain an empty pick layer so the user can start over.
        const ids = valid || (query.ids.length === 1 && view.nodeById.has(query.ids[0])) ? [...query.ids] : [];
        const selection = { kind: 'path' as const, nodeIds: ids };
        const { edgeIds } = route;
        const starting = !query.ids.length && view.directed && query.hasGeography === false;
        const candidates = editing
            ? starting
                ? directedStarts(view)
                : draftCandidates(view, ids, query.candidateIds)
            : undefined;
        const highlights = route.valid && !editing ? routeHighlights(id, view, ids) : [];
        const paint = candidates
            ? draftFocus(ids, edgeIds, candidates.candidateIds, candidates.candidateEdgeIds)
            : routeFocus(id, view, query.ids, highlights);
        const overview = id === 'path-node-count' || id === 'path-average-weight-comparison';
        const subject =
            editing || overview
                ? { nodes: paint.nodeIds, edges: paint.linkIds }
                : {
                      nodes: [...new Set(highlights.flatMap((h) => h.nodeIds))],
                      edges: [...new Set(highlights.flatMap((h) => h.links.map(view.idOf)))],
                  };
        const scene: TourScene = {
            route: { id, ids, edgeIds, highlights, ...candidates },
            selection,
            paint,
            subject,
            focus: valid && paint.nodeIds.length ? { nodes: paint.nodeIds, edges: paint.linkIds } : 'neutral',
            emphasis: { nodes: paint.emphasizedNodeIds ?? [], edges: paint.emphasizedLinkIds ?? [] },
            legend: editing ? [] : routeLegend(query.tourName, id, selection, view, paint),
            contextEdges: editing ? undefined : route.contextEdgeIds,
            marks: [],
            picking: 'marks',
            background: 'none',
        };
        const caption = candidates
            ? draftCaption(view, ids, candidates.candidateIds, valid, starting)
            : routeCaptionCopy(id, view, query);
        return { kind: valid ? 'ready' : 'unavailable', ...captionFields(caption), scene };
    },
};
