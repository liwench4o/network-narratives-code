import * as core from 'vistorian-core/lib/vistorian-core.js';
import type { DataSet } from './legacy-types';
import { restoreVistorianEventTimes } from './temporal-filter';

export type DynamicGraph = InstanceType<typeof core.dynamicgraph.DynamicGraph>;

/**
 * Keep the published vistorian-core runtime behind one small adapter so the
 * application does not type-check the package's internal TypeScript sources.
 */
export function createVistorianGraph(dataset: DataSet): DynamicGraph {
    const graph = new core.dynamicgraph.DynamicGraph();
    graph.initDynamicGraph(dataset);
    if (dataset.linkSchema.time >= 0 && dataset.linkTable.length) {
        restoreVistorianEventTimes(graph);
    }
    return graph;
}
