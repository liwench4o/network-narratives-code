import { systemCopy } from './terminology';
import type { TourSelection } from '../interfaces';
import { unavailable, type PageQuery } from './family';
import type { ResolvedPage } from './scene';
import { resolveDefinition } from './registry';
import type { Scope } from './scope';
import type { TourSession } from './session';
import { pageAvailability, type PagePurpose } from './page-availability';

export function selectionIds(selection?: TourSelection, fallback: readonly string[] = []): readonly string[] {
    if (selection && selection.kind !== 'none' && selection.kind !== 'two-subgraphs') return selection.nodeIds;
    return fallback;
}

// A section detour inside the temporal tour always returns to the history represented by the active types.
const detours = new WeakMap<ResolvedPage, ResolvedPage>();
function historyDetour(page: ResolvedPage): ResolvedPage {
    const previous = detours.get(page);
    if (previous) return previous;
    const { view, scene } = page;
    const history = view.history;
    const result: ResolvedPage = history
        ? {
              ...page,
              scene: {
                  ...scene,
                  time: { kind: 'set', range: [history.startDate.getTime(), history.endDate.getTime()], inactive: [] },
              },
          }
        : { ...unavailable('No observations match the current filters.'), view };
    detours.set(page, result);
    return result;
}

/** The same request is used by the extension list, render and the network commit. */
export function pageRequest(slide: string, session: TourSession, scope: Scope, query: PageQuery = { ids: [] }) {
    const definition = resolveDefinition(slide);
    if (!definition) return undefined;
    const view = session.view(scope);
    const detour =
        scope.kind === 'history' && query.tourName === 'temporal-network-exploration' && !slide.startsWith('temporal-');
    const purpose: PagePurpose =
        query.editing || slide === 'pair-selection' || slide === 'subgraph-selection'
            ? 'preview'
            : query.tourName === 'custom'
            ? 'custom'
            : query.tourName === 'bookmarked-slides'
            ? 'bookmark'
            : 'main';
    const availability = (use: PagePurpose) => pageAvailability(definition, view, query, use);
    return {
        eligible: () =>
            (!detour || !!view.history) &&
            (purpose === 'custom' || purpose === 'bookmark'
                ? availability(purpose).enabled
                : definition.eligible(view, query)),
        canExpand: () => (!detour || !!view.history) && availability('extension').enabled,
        evaluate: (use = purpose) => {
            const status = availability(use);
            if (!status.enabled) return { ...unavailable(systemCopy(status.message)), view };
            const page = definition.evaluate(view, query);
            return detour ? historyDetour(page) : page;
        },
    };
}
