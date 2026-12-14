import type { LinkItem, NodeItem, TourContext } from '../../src/interfaces';
import type { PageQuery } from '../../src/tour/family';
import { resolveDefinition } from '../../src/tour/registry';
import { selectionIds } from '../../src/tour/request';
import { standaloneDirection, standaloneView } from '../../src/tour/resolve-page';

type CaptionOptions = Partial<TourContext> & Partial<Pick<PageQuery, 'ids' | 'legacyPath' | 'timeline'>>;

// Exercise registered calculations directly, including cases the picker would hide.
export function registeredCaption(slide: string, nodes: NodeItem[], links: LinkItem[], options: CaptionOptions = {}) {
    const { isVistorian, directed = isVistorian || standaloneDirection(slide), selection, ids, ...query } = options;
    const view = standaloneView(nodes, links, directed, undefined, isVistorian ? 'events' : 'flow');
    return resolveDefinition(slide)!.evaluate(view, {
        ...query,
        ids: selectionIds(selection, ids),
        groups: selection?.kind === 'two-subgraphs' ? selection.groups : undefined,
    }).caption;
}
