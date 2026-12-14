import type { Terminology } from '../interfaces';
import { captionFields, copy, formatTitle } from './terminology';
import { pathStop } from './selection-slides';
import { temporal } from './families/temporal';
import { routes } from './route-page';
import { pairs, groups } from './comparison';
import { communities } from './families/communities';
import { connectivity } from './families/connectivity';
import { weights } from './families/weights';
import { geography } from './families/geography';
import { region } from './families/region';
import { ego } from './families/ego';
import { betweennessDefinition, closenessDefinition } from './families/centrality';
import type { GraphView } from './graph-view';
import type { ResolvedPage, SlideDefinition } from './scene';
import { pageEvaluator } from './resolve-page';

import type { Family, PageQuery, Support } from './family';

// These five placeholders remain in the library for saved tours. None is a main page.
const unsupportedPages = new Map<string, string>([
    ['link-weight-outlier-top', 'The upper link-weight outlier rule is not implemented.'],
    ['link-weight-outlier-bottom', 'The lower link-weight outlier rule is not implemented.'],
    ['link-sum-outlier-top', 'The upper incident-weight outlier rule is not implemented.'],
    ['link-sum-outlier-bottom', 'The lower incident-weight outlier rule is not implemented.'],
    ['neighboring-link-weight-proportion-neighbor', 'The neighbor-level weight proportion is not implemented.'],
]);

export function unavailableSlideMessage(id: string, terms?: Terminology) {
    const reason = unsupportedPages.get(id);
    return reason
        ? `Slide “${id}” is unavailable. ${formatTitle(reason, terms)}`
        : `Unknown slide “${id}”. Check the saved slide ID.`;
}

export interface RegisteredSlide {
    readonly id: string;
    eligible(view: GraphView, query?: PageQuery): boolean;
    evaluate(view: GraphView, query?: PageQuery): ResolvedPage;
    readonly support: { readonly geo: Support; readonly network: Support };
}

export function registerSlide<F>(id: string, definition: SlideDefinition<F>): RegisteredSlide {
    return {
        id,
        support: { geo: 'focus', network: 'focus' },
        eligible: definition.eligible,
        evaluate: pageEvaluator(definition),
    };
}

const emptyQuery: PageQuery = { ids: [] };

type PageCache = WeakMap<GraphView, { key: string; page: ResolvedPage }>;

function familyPage(family: Family, id: string, cache: PageCache): RegisteredSlide {
    return {
        id,
        support: family.support?.(id) ?? { geo: 'focus', network: 'focus' },
        eligible: (view, query = emptyQuery) => family.eligible?.(id, view, query) ?? true,
        evaluate(view, query = emptyQuery) {
            const { ids, groups, tourName, timeline, hasMeaningfulLinkWeights, hasGeography, canExpandSlide } = query;
            const key = JSON.stringify([
                id,
                ids,
                query.editing,
                query.candidateIds,
                query.legacyPath,
                groups?.a,
                groups?.b,
                tourName,
                hasMeaningfulLinkWeights,
                hasGeography,
                canExpandSlide,
                timeline?.totalNodeCount,
                timeline?.totalLinkCount,
            ]);
            const previous = cache.get(view);
            if (previous?.key === key) return previous.page;
            const content = family.resolve(id, view, query);
            const page =
                view.filtered && content.kind === 'ready' && content.caption
                    ? {
                          ...content,
                          ...captionFields(
                              copy`${content.captionParts ?? content.caption} These results use the current filters.`,
                          ),
                          view,
                      }
                    : { ...content, view };
            cache.set(view, { key, page });
            return page;
        },
    };
}

export function registerFamily(family: Family): RegisteredSlide[] {
    // Each fixed page retains only the most recent selection in a live scope.
    return family.ids.map((id) => familyPage(family, id, new WeakMap()));
}

export function createRegistry<T extends Pick<RegisteredSlide, 'id' | 'support'>>(
    entries: readonly T[],
    resolveStop?: (id: string, step: NonNullable<ReturnType<typeof pathStop>>) => T | undefined,
) {
    const exact = new Map<string, T>();
    for (const entry of entries) {
        if (exact.has(entry.id)) throw new Error(`Duplicate slide definition: ${entry.id}`);
        exact.set(entry.id, entry);
    }
    return (id: string): T | undefined => {
        const entry = exact.get(id);
        if (entry || !resolveStop) return entry;
        const step = pathStop(id);
        return step && resolveStop(id, step);
    };
}

function rankedCentrality(measure: 'closeness' | 'betweenness', define: typeof closenessDefinition) {
    const base = 'highest-' + measure + '-centrality';
    return [1, 2, 3].map((position) => registerSlide(position === 1 ? base : base + '-' + position, define(position)));
}

const closenessSlides = rankedCentrality('closeness', closenessDefinition);
const betweennessSlides = rankedCentrality('betweenness', betweennessDefinition);

/** Older public helpers take a zero-based index instead of a slide ID. */
export function closenessPageAt(view: GraphView, index: number): ResolvedPage {
    return closenessSlides[index]?.evaluate(view) ?? pageEvaluator(closenessDefinition(index + 1))(view);
}

// Numeric IDs are unbounded. A view retains one dynamic stop without evicting another view's page.
const stopPages: PageCache = new WeakMap();
function numericStop(id: string) {
    return familyPage(routes, id, stopPages);
}

export const resolveDefinition = createRegistry<RegisteredSlide>(
    [
        ...closenessSlides,
        ...betweennessSlides,
        ...registerFamily(connectivity),
        ...registerFamily(weights),
        ...registerFamily(geography),
        ...registerFamily(region),
        ...registerFamily(ego),
        ...registerFamily(communities),
        ...registerFamily(pairs),
        ...registerFamily(groups),
        ...registerFamily(routes),
        ...registerFamily(temporal),
    ],
    numericStop,
);
