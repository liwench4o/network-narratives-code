import { expect, it } from 'vitest';
import { parseEventRows } from '../src/data/event-list-adapter';
import { toVistorianDataSet } from '../src/vistorian/dataset';
import { toCanonicalNetwork } from '../src/vistorian/canonical-network';

const transfers = {
    id: 'transfers',
    dateFormat: '%Y-%m-%d',
    columns: { source: ['From'], target: ['To'], date: ['When'], type: ['Category'] },
} as const;

it('reads a different event schema and UTC date format without merging repeated endpoints', () => {
    const rows = [
        { From: ' A ', To: 'B', When: '2024-02-29', Category: 'One' },
        { From: 'C', To: 'B', When: '2023-02-29' },
        { From: 'A', To: 'B', When: '2024-03-01' },
    ];
    const network = parseEventRows(transfers, rows, { skipInvalidRows: true });
    expect(network.skippedRows).toEqual([3]);
    expect(network.nodes).toEqual([
        { id: 'transfers-node-0', label: 'A' },
        { id: 'transfers-node-1', label: 'B' },
    ]);
    expect(network.links.map((link) => [link.id, link.time.toISOString(), link.type])).toEqual([
        ['transfers-link-0', '2024-02-29T00:00:00.000Z', 'One'],
        ['transfers-link-2', '2024-03-01T00:00:00.000Z', ''],
    ]);
});

it('uses the source network identity for the viewer and analysis tables', () => {
    const network = { id: transfers.id, nodes: [], links: [], skippedRows: [] };
    expect(toCanonicalNetwork(network).id).toBe('transfers');
    expect(toVistorianDataSet(network).name).toBe('transfers');
});

it('reports the configured date column and CSV line for dates that do not match exactly', () => {
    const rows = [{ From: 'A', To: 'B', When: '2023-3-09' }];
    expect(() => parseEventRows(transfers, rows)).toThrow(/transfers.*row 2.*When/i);
});
