import { describePairCopy } from '../../path-captions';
import { plainText, type Copy } from '../terminology';
import { pairAnalysis } from '../../path-metrics';
import type { PageQuery } from '../family';
import type { GraphView } from '../graph-view';

export function pairFacts(view: GraphView, a: string, b: string) {
    return pairAnalysis(view, a, b);
}

/** Both borrowed details and main pages test the same cached route evidence. */
export function pairDetailEligible(id: string, pair: ReturnType<typeof pairAnalysis>) {
    if (id === 'shortest-path-count') return pair.count > 1;
    if (id === 'common-neighbors') return pair.common.length > 0;
    if (id === 'shortest-path-summary') return pair.paths[0]?.hopCount > 1;
    if (id === 'shortest-path-minimum-weight') return pair.route()?.weights.varied ?? false;
    const alternative = /^alternative-path-([123])$/.exec(id);
    return !alternative || pair.paths.length > Number(alternative[1]);
}

export function pairEligible(id: string, view: GraphView, query: PageQuery): boolean {
    if (id === 'pair-selection') return true;
    const [a, b] = query.ids;
    if (query.ids.length !== 2 || a === b || !view.nodeById.has(a) || !view.nodeById.has(b)) return false;
    if (id === 'common-neighbors' && query.tourName === 'two-nodes-comparison') return true;
    if (id === 'shortest-path-minimum-weight' && query.hasMeaningfulLinkWeights === false) return false;
    return pairDetailEligible(id, pairFacts(view, a, b));
}

export function pairCaption(id: string, view: GraphView, query: PageQuery): string {
    return plainText(pairCaptionCopy(id, view, query));
}

export function pairCaptionCopy(id: string, view: GraphView, query: PageQuery): Copy {
    return describePairCopy(id, view, query) ?? '';
}
