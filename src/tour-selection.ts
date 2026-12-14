import type { LinkItem, TourSelection } from './interfaces';
import { routeLinkIndex, type DirectedOption } from './path-metrics';
import type { GraphView } from './tour/graph-view';

export function subgraphsOverlap(a: readonly string[], b: readonly string[]): boolean {
    const members = new Set(b);
    return a.some((id) => members.has(id));
}

function hasDuplicates(ids: string[]): boolean {
    return new Set(ids).size !== ids.length;
}

/**
 * Validate one of the normalized selection shapes.  The returned string is
 * deliberately suitable for displaying in the tour configuration panel.
 */
export function validateSelection(kind: TourSelection['kind'], selection: TourSelection): string | undefined {
    if (selection.kind !== kind) {
        return `This tour requires a ${kind.replace('-', ' ')} selection.`;
    }

    switch (selection.kind) {
        case 'none':
            return selection.nodeIds.length === 0
                ? undefined
                : 'Clear the current selection before starting this tour.';
        case 'one-node':
            if (selection.nodeIds.length !== 1) {
                return 'Select exactly one node.';
            }
            return hasDuplicates(selection.nodeIds) ? 'Select one different node.' : undefined;
        case 'subgraph':
            if (selection.nodeIds.length === 0) {
                return 'Select at least one node for the subgraph.';
            }
            return hasDuplicates(selection.nodeIds) ? 'A subgraph cannot contain duplicate nodes.' : undefined;
        case 'two-nodes':
            if (selection.nodeIds.length !== 2) {
                return 'Select exactly two different nodes.';
            }
            return hasDuplicates(selection.nodeIds) ? 'Select two different nodes.' : undefined;
        case 'two-subgraphs': {
            const { a, b } = selection.groups;
            if (a.length === 0 || b.length === 0) {
                return 'Select at least one node in both subgraph A and subgraph B.';
            }
            if (hasDuplicates(a) || hasDuplicates(b)) {
                return 'Each subgraph must contain different nodes.';
            }
            if (subgraphsOverlap(a, b)) {
                return 'Subgraph A and subgraph B cannot overlap.';
            }
            return undefined;
        }
        case 'path':
            // Link continuity is checked by createPathSelection, where the
            // graph is known. The selection itself remains ordered.
            if (selection.nodeIds.length < 2) {
                return 'Select at least two nodes in path order.';
            }
            return hasDuplicates(selection.nodeIds) ? 'A path cannot contain duplicate nodes.' : undefined;
        default:
            return undefined;
    }
}

export function createTwoSubgraphSelection(a: string[], b: string[]): TourSelection {
    const selection: TourSelection = {
        kind: 'two-subgraphs',
        groups: { a: [...a], b: [...b] },
    };
    const error = validateSelection('two-subgraphs', selection);
    if (error) {
        throw new Error(error);
    }
    return selection;
}

export function createPathSelection(
    nodeIds: string[],
    links: LinkItem[],
    directedOrOptions?: DirectedOption,
    view?: GraphView,
): TourSelection {
    const selection: TourSelection = { kind: 'path', nodeIds: [...nodeIds] };
    const error = validateSelection('path', selection);
    if (error) {
        throw new Error(error);
    }
    const graph = view ?? routeLinkIndex(links, directedOrOptions);
    for (let index = 1; index < nodeIds.length; index += 1) {
        if (graph.canonical(nodeIds[index - 1], nodeIds[index]) === undefined) {
            throw new Error(`The path must follow a link between ${nodeIds[index - 1]} and ${nodeIds[index]}.`);
        }
    }
    return selection;
}
