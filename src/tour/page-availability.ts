import type { PageQuery } from './family';
import { ego } from './families/ego';
import { region } from './families/region';
import { pairFacts } from './families/pair';
import type { GraphView } from './graph-view';
import { semanticSelectionKind } from './selection-slides';
import type { RegisteredSlide } from './registry';
import { measuredOrEmpty, observations } from './weight-observations';

export type PagePurpose = 'main' | 'custom' | 'bookmark' | 'extension' | 'preview';
type Reason = 'unsupported-capability' | 'invalid-selection' | 'missing-evidence' | 'undefined-metric';
export type PageAvailability = { enabled: true } | { enabled: false; reason: Reason; message: string };
const ready = { enabled: true } as const;
const blocked = (reason: Reason, message: string): PageAvailability => ({ enabled: false, reason, message });

/** Requirements for a single page in a mixed outline. No implicit truncation of the user's selection. */
function requiredPick(id: string, view: GraphView, { ids, groups }: PageQuery): string | undefined {
    const valid = (items: readonly string[]) =>
        new Set(items).size === items.length && items.every((node) => view.nodeById.has(node));
    switch (semanticSelectionKind(id)) {
        case 'two-nodes':
            if (ids.length !== 2 || !valid(ids)) return 'Select exactly two different nodes.';
            break;
        case 'two-subgraphs':
            if (!groups?.a.length || !groups.b.length || !valid([...groups.a, ...groups.b]))
                return 'Select two non-overlapping subgraphs to compare them.';
            break;
        case 'path':
            if (ids.length < 2 || !valid(ids)) return 'Build a path with at least two connected nodes.';
            break;
        default:
            if (ego.ids.includes(id) && (ids.length !== 1 || !valid(ids))) return 'Select exactly one node.';
            if ((region.ids.includes(id) || id === 'node-cluster-regional') && (ids.length < 2 || !valid(ids)))
                return 'Select at least two nodes for this subgraph.';
    }
    return undefined;
}

/** Main pages may explain empty results. Optional details require actual evidence. */
export function pageAvailability(
    definition: RegisteredSlide,
    view: GraphView,
    query: PageQuery,
    purpose: PagePurpose,
): PageAvailability {
    const id = definition.id;
    if (purpose === 'preview' || purpose === 'main') return ready;
    if (query.hasGeography === false && definition.support.network === 'unsupported')
        return blocked('unsupported-capability', 'This page requires geographic coordinates.');
    if (!view.directed && id.endsWith('-in-out-balance'))
        return blocked('unsupported-capability', 'This page requires directed links.');
    const pick = requiredPick(id, view, query);
    if (pick) return blocked('invalid-selection', pick);
    if (purpose === 'extension' && id === 'common-neighbors') {
        const [a, b] = query.ids;
        if (!pairFacts(view, a, b).common.length) return blocked('missing-evidence', 'There are no common neighbors.');
    }
    if (purpose !== 'extension') {
        // These families already provide a meaningful zero or an explicit unavailable message.
        if (id === 'common-neighbors' || id === 'most-connected-node-neighbor' || region.ids.includes(id)) return ready;
    }
    if (definition.eligible(view, query)) return ready;
    if (
        id === 'neighboring-link-weight-proportion' &&
        measuredOrEmpty(view, view.incident(query.ids[0])) &&
        observations(view).rows.length
    )
        return blocked('undefined-metric', 'The total link weight is zero.');
    return blocked('missing-evidence', 'This page is unavailable for the current selection or filters.');
}
