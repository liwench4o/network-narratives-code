import type { TourSelection } from '../interfaces';
import { selectionForRequirement, type SelectionSnapshot } from '../tour-availability';
import { semanticSelectionKind } from './selection-slides';
import { selectionIds } from './request';
import type { PageQuery } from './family';

/** A mixed outline can refer to the current pick, a completed path and two regions at once. */
export function pageSelection(
    slide: string,
    selection: TourSelection,
    live?: SelectionSnapshot,
): Pick<PageQuery, 'ids' | 'groups'> {
    if (!live) {
        return {
            ids: selectionIds(selection),
            groups: selection?.kind === 'two-subgraphs' ? selection.groups : undefined,
        };
    }
    switch (semanticSelectionKind(slide)) {
        case 'two-subgraphs': {
            const pair = live.recentSubgraphs.length ? selectionForRequirement('two-subgraphs', live) : selection;
            return { ids: [], groups: pair?.kind === 'two-subgraphs' ? pair.groups : undefined };
        }
        case 'path':
            return {
                ids:
                    live.pathDraftNodeIds.length || selection?.kind !== 'path'
                        ? live.pathDraftNodeIds
                        : selection.nodeIds,
            };
        default:
            return { ids: live.latestNodeIds };
    }
}
