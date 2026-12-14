import type { TourSelection } from '../interfaces';
import { PATH_COLORS, pathStop } from '../path-slide-focus';
import { endpointShades, semanticSelectionKind, TOUR_FOCUS_COLORS as colors, type TourFocus } from './focus';
import type { GraphView } from './graph-view';
import type { LegendItem } from './scene';
import { copy, noun, plainText, type Copy } from './terminology';

function legendEntry(template: Copy, color: string, line = false): LegendItem {
    const label = plainText(template);
    const entry = line ? { label, color, line } : { label, color };
    // Keep the public, serializable legend shape while retaining the template for the live view.
    return Object.defineProperty(entry, 'labelTemplate', { value: template });
}

function withContext(entries: LegendItem[]): LegendItem[] {
    return [...entries, legendEntry(copy`Other network elements`, colors.background)];
}

/** Use the events and members already chosen by the page, including the direction of its pair. */
export function comparisonLegend(
    _tour: string | undefined,
    slide: string,
    selection: TourSelection,
    view: GraphView,
    focus: TourFocus,
): LegendItem[] {
    if (slide === 'pair-selection' || slide === 'subgraph-selection' || semanticSelectionKind(slide) !== selection.kind)
        return [];
    if (selection.kind === 'two-subgraphs') {
        const entries: LegendItem[] = [
            legendEntry(copy`Subgraph A`, colors.subgraphA),
            legendEntry(copy`Subgraph B`, colors.subgraphB),
        ];
        if (slide.startsWith('inter-subgraph-')) {
            entries.push({ label: 'Between groups', color: colors.commonNeighbor, line: true });
        }
        return withContext(entries);
    }

    if (selection.kind !== 'two-nodes' || selection.nodeIds.length !== 2) return [];
    const entries: LegendItem[] = selection.nodeIds.map((id, index) => ({
        label: `${index === 0 ? 'A' : 'B'} · ${view.nodeById.get(id)?.name || id}`,
        color: index === 0 ? colors.subgraphA : colors.subgraphB,
    }));
    if (slide === 'common-neighbors' && focus.nodeIds.length > selection.nodeIds.length) {
        entries.push({ label: 'Common neighbors', color: colors.commonNeighbor });
    } else if (slide.endsWith('-in-out-balance')) {
        const side = slide.startsWith('node-a-') ? 'A' : 'B';
        const current = selection.nodeIds[side === 'A' ? 0 : 1];
        const shades = endpointShades(side === 'A' ? 0 : 1);
        entries.push(
            { label: `Into ${side}`, color: shades.node, line: true },
            { label: `Out of ${side}`, color: shades.light, line: true },
        );
        if (view.between(current, current).length) {
            entries.push({ label: 'Self-loop', color: shades.node, line: true });
        }
    } else if (slide.endsWith('-degree') || slide.endsWith('-ranking')) {
        const side = slide.startsWith('node-a-') ? 'A' : 'B';
        const shades = endpointShades(side === 'A' ? 0 : 1);
        entries.push(legendEntry(copy`Links of ${side}`, shades.node, true), {
            label: `Neighbors of ${side}`,
            color: shades.light,
        });
    } else if (slide === 'direct-connection' && focus.linkIds.length) {
        entries.push(legendEntry(copy`Direct ${noun('link', focus.linkIds.length)}`, colors.path, true));
    } else if (
        focus.linkIds.length &&
        (slide === 'node-distance' || slide.startsWith('shortest-path') || slide.startsWith('alternative-path'))
    ) {
        const label = slide.startsWith('alternative-path')
            ? 'Alternative path'
            : slide === 'shortest-path-count'
            ? 'Shortest paths'
            : 'Shortest path';
        entries.push({ label, color: colors.path, line: true });
        if (slide === 'shortest-path-minimum-weight' && focus.emphasizedLinkIds?.length)
            entries.push(legendEntry(copy`Minimum-weight link`, colors.pathEmphasis, true));
    }
    return withContext(entries);
}

export function routeLegend(
    _tour: string | undefined,
    slide: string,
    selection: TourSelection,
    view: GraphView,
    focus: TourFocus,
): LegendItem[] {
    if (selection.kind !== 'path' || semanticSelectionKind(slide) !== 'path' || !focus.nodeIds.length) return [];
    const entries: LegendItem[] = [{ label: 'Selected path', color: PATH_COLORS.route, line: true }];
    const step = pathStop(slide);
    if (step) {
        const { index, kind } = step;
        const id = selection.nodeIds[index];
        if (id === undefined) return withContext(entries);
        const name = view.nodeById.get(id)?.name || id;
        const hasNext = kind === 'next-link' && index + 1 < selection.nodeIds.length;
        entries.push(
            hasNext
                ? { label: 'Next step', color: PATH_COLORS.step, line: true }
                : legendEntry(copy`Current node · ${name}`, PATH_COLORS.step),
        );
        if (kind === 'degree') entries.push(legendEntry(copy`Adjacent links`, PATH_COLORS.neighbors, true));
        if (kind === 'outside-neighbors' && focus.emphasizedLinkIds?.length)
            entries.push({ label: 'Outside neighbors', color: PATH_COLORS.neighbors });
    } else if (slide === 'path-strongest-link' || slide === 'path-weakest-link') {
        const label = slide === 'path-strongest-link' ? copy`Strongest link` : copy`Weakest link`;
        entries.push(legendEntry(label, PATH_COLORS.step, true));
    }
    return withContext(entries);
}
