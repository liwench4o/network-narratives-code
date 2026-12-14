import { utcFormat } from 'd3';
import type { EventNetwork } from '../data/types';
import type { LinkItem, NodeItem } from '../interfaces';
import type { DataSet } from './legacy-types';
import { parseVistorianEventTime } from './temporal-filter';

const timeFormat = '%Y-%m-%d %H:%M:%S';
const formatTime = utcFormat(timeFormat);

/** DynamicGraph uses contiguous numeric IDs, even when source rows were skipped. */
export function toVistorianDataSet(network: EventNetwork): DataSet {
    const nodeIndex = new Map(network.nodes.map((node, index) => [node.id, index]));
    const endpoint = (id: string) => {
        const index = nodeIndex.get(id);
        if (index === undefined) throw new Error(`Unknown ${network.id} endpoint: ${id}`);
        return index;
    };
    return {
        name: network.id,
        nodeTable: network.nodes.map((node, index) => [index, node.label]),
        nodeSchema: { id: 0, label: 1, location: -1, nodeType: -1, time: -1, name: 'nodeSchema' },
        linkTable: network.links.map((link, index) => [
            index,
            endpoint(link.source),
            endpoint(link.target),
            link.type,
            link.directed,
            formatTime(link.time),
            link.sourceLocation || '',
            link.targetLocation || '',
            link.weight,
        ]),
        linkSchema: {
            id: 0,
            source: 1,
            target: 2,
            linkType: 3,
            directed: 4,
            time: 5,
            sourceLocation: 6,
            targetLocation: 7,
            weight: 8,
            name: 'linkSchema',
        },
        selections: [],
        directed: true,
        timeFormat,
    };
}

export function convertVistorianLinkData({ linkTable, linkSchema: schema }: DataSet): LinkItem[] {
    return linkTable.map((row, index) => ({
        _lid: index,
        id: String(row[schema.id]),
        origin: String(row[schema.source]),
        dest: String(row[schema.target]),
        weight: schema.weight !== undefined && schema.weight >= 0 ? row[schema.weight] : 1,
        ...(schema.linkType >= 0 ? { type: row[schema.linkType] } : {}),
        ...(schema.time >= 0 ? { time: parseVistorianEventTime(row[schema.time]) } : {}),
    }));
}

export function convertVistorianNodeData({ nodeTable, nodeSchema: schema }: DataSet): NodeItem[] {
    return nodeTable.map((row, index) => ({
        _nid: index,
        id: String(row[schema.id]),
        name: row[schema.label],
    }));
}
