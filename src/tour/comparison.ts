import { pairSlides, groupSlides } from './selection-slides';
import { captionFields, copy } from './terminology';
import type { TourSelection } from '../interfaces';
import { unavailable, type Family } from './family';
import type { GraphView } from './graph-view';
import { pairFocus, groupFocus } from './comparison-focus';
import { pairCaptionCopy, pairEligible, pairFacts } from './families/pair';
import { groupCaptionCopy, groupEligible, groupFacts, groupLayers } from './families/groups';
import { comparisonLegend } from './legend';
import type { TourFocus } from './focus';
import type { TourScene, Entities } from './scene';

type Selection = Extract<TourSelection, { kind: 'two-nodes' | 'two-subgraphs' }>;

/** Undefined preserves the full background during selection. An empty list deliberately hides it. */
export function comparisonContext(id: string, view: GraphView, selection: Selection) {
    if (id === 'pair-selection' || id === 'subgraph-selection') return;
    if (selection.kind === 'two-subgraphs') {
        const facts = groupFacts(view, selection.groups);
        if (!facts) return [];
        const { a, b, cross } = facts;
        if (id.endsWith('-a')) return a.links.map(view.idOf);
        if (id.endsWith('-b')) return b.links.map(view.idOf);
        return [...a.links, ...b.links, ...(id.startsWith('inter-subgraph-') ? cross.links : [])].map(view.idOf);
    }
    const [a, b] = selection.nodeIds;
    if (!a || !b || a === b) return [];
    if (id.startsWith('node-a-')) return view.incident(a);
    if (id.startsWith('node-b-')) return view.incident(b);
    const pair = pairFacts(view, a, b);
    if (id === 'direct-connection') return pair.direct.map(view.idOf);
    if (id === 'common-neighbors') return [...pair.commonLinks, ...pair.direct].map(view.idOf);
    // Keep the primary path as a reference on alternatives. The backing layer follows input order.
    const alternative = /^alternative-path-([123])$/.exec(id);
    const edges = alternative
        ? [...(pair.paths[0]?.edgeIds ?? []), ...(pair.paths[Number(alternative[1])]?.edgeIds ?? [])]
        : pair.union.edgeIds;
    return [...new Set(edges)].sort((a, b) => view.sourceOrder(a) - view.sourceOrder(b));
}

function scene(
    view: GraphView,
    tour: string | undefined,
    selection: Selection,
    comparison: NonNullable<TourScene['comparison']>,
    paint: TourFocus,
    subject: Entities,
): TourScene {
    return {
        comparison,
        selection,
        paint,
        subject,
        legend: comparisonLegend(tour, comparison.id, selection, view, paint),
        contextEdges: comparisonContext(comparison.id, view, selection),
        focus: { nodes: paint.nodeIds, edges: paint.linkIds },
        emphasis: { nodes: paint.emphasizedNodeIds ?? [], edges: paint.emphasizedLinkIds ?? [] },
        marks: [],
        picking: 'marks',
        background: 'none',
    };
}

export const pairs: Family = {
    ids: pairSlides,
    eligible: pairEligible,
    resolve(id, view, query) {
        const ids = [...query.ids];
        if (
            (id !== 'pair-selection' && ids.length !== 2) ||
            ids.length > 2 ||
            ids.some((node) => !view.nodeById.has(node)) ||
            new Set(ids).size !== ids.length
        )
            return unavailable(copy`Select two distinct nodes to compare them.`);
        const selection: Selection = { kind: 'two-nodes', nodeIds: ids as [string, string] };
        const focus = pairFocus(id, view, ids);
        const subject =
            id === 'shortest-path-minimum-weight'
                ? { nodes: [], edges: focus.emphasizedLinkIds ?? [] }
                : {
                      nodes: /^node-[ab]-/.test(id) ? focus.emphasizedNodeIds ?? [] : focus.nodeIds,
                      edges: focus.linkIds,
                  };
        return {
            kind: 'ready',
            ...captionFields(id === 'pair-selection' ? '' : pairCaptionCopy(id, view, query)),
            scene: scene(view, query.tourName, selection, { kind: 'pair', id, ids, focus }, focus, subject),
        };
    },
};

export const groups: Family = {
    ids: groupSlides,
    eligible: groupEligible,
    resolve(id, view, query) {
        const caption = groupCaptionCopy(id, view, query);
        const input = query.groups ?? { a: [], b: [] };
        const facts = groupFacts(view, input);
        if (!facts || (!query.groups && id !== 'subgraph-selection')) return unavailable(caption);
        const selection: Selection = { kind: 'two-subgraphs', groups: { a: [...input.a], b: [...input.b] } };
        const layers = groupLayers(id, view, selection.groups);
        const focus = groupFocus(id, view, layers);
        const active = layers.filter(
            (layer) => layer.emphasizeNodes || layer.emphasizeLinks || id === 'subgraph-selection',
        );
        const subject = {
            nodes: [...new Set(active.flatMap((layer) => layer.nodeIds))],
            edges: [...new Set(active.flatMap((layer) => layer.links.map(view.idOf)))],
        };
        return {
            kind: 'ready',
            ...captionFields(caption),
            scene: scene(view, query.tourName, selection, { kind: 'groups', id, layers }, focus, subject),
        };
    },
};
