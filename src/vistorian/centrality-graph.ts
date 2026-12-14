import { LinkItem } from '../interfaces';

/**
 * Build an isolated ngraph instance for one graph view.
 */
export function buildCentralityGraph(links: readonly LinkItem[]) {
    // ngraph.graph is CommonJS and has no useful TypeScript declarations.
    const graph = require('ngraph.graph')();
    for (const link of links) {
        graph.addLink(link['origin'], link['dest']);
    }
    return graph;
}
