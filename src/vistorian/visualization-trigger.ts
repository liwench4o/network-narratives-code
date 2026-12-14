export interface VisualizationRevision<Page = unknown> {
    datasetKey: unknown;
    rendererKey?: unknown;
    pageKey?: Page;
    slideName: string;
    selectedIds: readonly string[];
    selectionKey: string;
    timeRange?: readonly [number, number];
    directed?: boolean;
}

function sameArray(left: readonly string[], right: readonly string[]): boolean {
    if (left === right) return true;
    if (left.length !== right.length) return false;
    return left.every((value, index) => value === right[index]);
}

function sameTimeRange(
    left: readonly [number, number] | undefined,
    right: readonly [number, number] | undefined,
): boolean {
    if (left === right) return true;
    if (!left || !right) return false;
    return left[0] === right[0] && left[1] === right[1];
}

/** Return whether a change should trigger a new tour-driven network command. */
export function shouldApplyVisualization(
    previous: VisualizationRevision | undefined,
    current: VisualizationRevision,
): boolean {
    if (!previous) return true;
    return (
        previous.datasetKey !== current.datasetKey ||
        previous.rendererKey !== current.rendererKey ||
        previous.pageKey !== current.pageKey ||
        previous.slideName !== current.slideName ||
        previous.selectionKey !== current.selectionKey ||
        !sameArray(previous.selectedIds, current.selectedIds) ||
        !sameTimeRange(previous.timeRange, current.timeRange) ||
        previous.directed !== current.directed
    );
}
