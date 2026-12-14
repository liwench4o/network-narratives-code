import { utcFormat, utcParse } from 'd3';
import type { DataRow, EventListConfig, EventNetwork } from './types';

function field(row: DataRow, names?: readonly string[]): string {
    const key = names?.find((name) => row[name] != null);
    return key === undefined ? '' : String(row[key]).trim();
}

/** One directed event per valid CSV row, including repeated pairs on the same day. */
export function parseEventRows(
    config: EventListConfig,
    rows: readonly DataRow[],
    options: { skipInvalidRows?: boolean } = {},
): EventNetwork {
    const { id, idPrefix = id, columns, dateFormat } = config;
    const parseDate = utcParse(dateFormat);
    const formatDate = utcFormat(dateFormat);
    const network: EventNetwork = { id, nodes: [], links: [], skippedRows: [] };
    const nodeIds = new Map<string, string>();

    function ensureNode(label: string): string {
        const existing = nodeIds.get(label);
        if (existing) return existing;
        const nodeId = `${idPrefix}-node-${network.nodes.length}`;
        nodeIds.set(label, nodeId);
        network.nodes.push({ id: nodeId, label });
        return nodeId;
    }

    rows.forEach((row, index) => {
        const source = field(row, columns.source);
        const target = field(row, columns.target);
        const date = field(row, columns.date);
        const time = parseDate(date);
        // D3 can roll an invalid date into the next month or accept unpadded fields.
        if (!source || !target || !date || !time || formatDate(time) !== date) {
            const rowNumber = index + 2;
            if (options.skipInvalidRows) {
                network.skippedRows.push(rowNumber);
                return;
            }
            const missing = !source ? columns.source : !target ? columns.target : !date ? columns.date : undefined;
            const reason = missing ? `${missing[0]} is required` : `${columns.date[0]} must match ${dateFormat}`;
            throw new Error(`${id} row ${rowNumber}: ${reason}`);
        }

        const sourceLocation = field(row, columns.sourceLocation);
        const targetLocation = field(row, columns.targetLocation);
        network.links.push({
            // Preserve the source index even if earlier events were skipped.
            id: `${idPrefix}-link-${index}`,
            source: ensureNode(source),
            target: ensureNode(target),
            type: field(row, columns.type),
            directed: true,
            weight: 1,
            time,
            ...(sourceLocation ? { sourceLocation } : {}),
            ...(targetLocation ? { targetLocation } : {}),
        });
    });
    return network;
}
