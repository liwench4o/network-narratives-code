import type { LinkItem } from '../../src/interfaces';

/** Count visits to one record across scans independently of timing and the iteration method. */
export function trackEdgeReads(source: LinkItem[], index: number) {
    let count = 0;
    const graph = source.slice();
    Object.defineProperty(graph, index, {
        get() {
            count++;
            return source[index];
        },
    });
    return { graph, reads: () => count };
}
