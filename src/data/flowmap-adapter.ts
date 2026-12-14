import { nest } from 'd3-collection';
import { color } from 'd3-color';
import type { LinkItem, NodeItem } from '../interfaces';
import { parseFiniteNumber } from '../tour-capabilities';
import type { DataRow } from './types';

/** Flow maps aggregate weights for each ordered pair of known locations. */
export function parseFlowmapRows(nodeRows: readonly DataRow[], linkRows: readonly DataRow[]) {
    const nodes = formatNodes(nodeRows);
    const knownIds = new Set(nodes.map((node) => node.id));
    const byOriginDest = nest<DataRow, LinkItem>()
        .key((row) => String(row.origin))
        .key((row) => String(row.dest))
        .rollup((group) => {
            const first = group[0];
            // Keep the edge for topology even when no row contributed a measurement.
            let total: number | undefined;
            for (const row of group) {
                const value = parseFiniteNumber(row.weight);
                if (value !== undefined) total = (total ?? 0) + value;
            }
            const link: LinkItem = {
                origin: String(first.origin),
                dest: String(first.dest),
                weight: total ?? Number.NaN,
            };
            const parsedColor = first.color && color(String(first.color));
            if (parsedColor) link.color = parsedColor.toString();
            return link;
        })
        .entries(linkRows.filter((row) => row.origin != null && row.dest != null));

    const links: LinkItem[] = [];
    for (const byDest of byOriginDest) {
        for (const { value } of byDest.values) {
            if (knownIds.has(value.origin) && knownIds.has(value.dest)) links.push(value);
        }
    }
    return { nodes, links: formatLinks(links) };
}

export function formatLinks(links: readonly LinkItem[]): LinkItem[] {
    return links.map((link, index) => ({ ...link, _lid: index }));
}

export function formatNodes(rows: readonly DataRow[]): NodeItem[] {
    return rows.map((row, index) => ({
        ...row,
        _nid: index,
        id: String(row.id),
        name: String(row.name ?? ''),
        lat: parseFiniteNumber(row.lat),
        lon: parseFiniteNumber(row.lon),
    }));
}
