import { describe, expect, it } from 'vitest';
import { parseEventRows } from '../src/data/event-list-adapter';
import { marieBoucher } from '../src/data/examples';
import { toVistorianDataSet } from '../src/vistorian/dataset';

const rows = [
    {
        Sender: 'Marie Boucher',
        Location_sender: 'Paris',
        Receiver: 'Hubert Antheaume',
        Location_receiver: 'Rouen',
        Qualification: 'work',
        Date: '03/04/1665',
    },
    {
        Sender: 'Marie Boucher',
        Location_sender: 'Paris',
        Receiver: 'Hubert Antheaume',
        Location_receiver: 'Rouen',
        Qualification: 'family',
        Date: '18/05/1665',
    },
    {
        Sender: 'Hubert Antheaume',
        Location_sender: 'Rouen',
        Receiver: 'Marie Boucher',
        Location_receiver: 'Paris',
        Qualification: 'work',
        Date: '01/06/1665',
    },
];

describe('Marie Boucher event list configuration', () => {
    it('keeps one link event per source row and preserves temporal and multivariate fields', () => {
        const data = parseEventRows(marieBoucher, rows);

        expect(data.links).toHaveLength(rows.length);
        expect(data.nodes.map((node) => node.label)).toEqual(['Marie Boucher', 'Hubert Antheaume']);
        expect(data.links.map((link) => link.type)).toEqual(['work', 'family', 'work']);
        expect(data.links.map((link) => link.time.toISOString())).toEqual([
            '1665-04-03T00:00:00.000Z',
            '1665-05-18T00:00:00.000Z',
            '1665-06-01T00:00:00.000Z',
        ]);
        expect(data.links[0]).toMatchObject({ sourceLocation: 'Paris', targetLocation: 'Rouen', directed: true });
    });

    it('creates a legacy dataset with contiguous ids and time/link-type columns', () => {
        const dataset = toVistorianDataSet(parseEventRows(marieBoucher, rows));

        expect(dataset.directed).toBe(true);
        expect(dataset.timeFormat).toBe('%Y-%m-%d %H:%M:%S');
        expect(dataset.nodeTable.map((row) => row[0])).toEqual([0, 1]);
        expect(dataset.linkTable).toHaveLength(rows.length);
        expect(dataset.linkSchema).toMatchObject({ source: 1, target: 2, linkType: 3, directed: 4, time: 5 });
        expect(dataset.linkTable.map((row) => row[3])).toEqual(['work', 'family', 'work']);
        expect(dataset.linkTable.map((row) => row[4])).toEqual([true, true, true]);
        expect(dataset.linkTable.map((row) => row[5])).toEqual([
            '1665-04-03 00:00:00',
            '1665-05-18 00:00:00',
            '1665-06-01 00:00:00',
        ]);
    });

    it('rejects malformed dates and missing endpoints with row context', () => {
        expect(() => parseEventRows(marieBoucher, [{ ...rows[0], Date: '1665-04-03' }])).toThrow(/row 2.*Date/i);
        expect(() => parseEventRows(marieBoucher, [{ ...rows[0], Receiver: '' }])).toThrow(/row 2.*Receiver/i);
    });

    it('accepts the field names used by the Vistorian 2.0 GitHub export', () => {
        const data = parseEventRows(marieBoucher, [
            {
                Name1: 'Marie Boucher',
                Place1: 'Paris',
                Name2: 'Hubert Antheaume',
                Place2: 'Rouen',
                Content: 'Commerce',
                Date: '03/04/1665',
            },
        ]);

        expect(data.links[0]).toMatchObject({ type: 'Commerce', sourceLocation: 'Paris', targetLocation: 'Rouen' });
    });

    it('keeps duplicate events distinct and preserves stable ids across skipped rows', () => {
        const data = parseEventRows(
            marieBoucher,
            [
                { Sender: 'A-17', Receiver: 'B-42', Date: '01/01/1665', Qualification: '' },
                { Sender: 'missing', Receiver: '', Date: '02/01/1665' },
                { Sender: 'A-17', Receiver: 'B-42', Date: '03/01/1665', Qualification: 'Finance' },
            ],
            { skipInvalidRows: true },
        );

        expect(data.skippedRows).toEqual([3]);
        expect(data.nodes.map((node) => node.id)).toEqual(['marie-node-0', 'marie-node-1']);
        expect(data.links.map((link) => link.id)).toEqual(['marie-link-0', 'marie-link-2']);
        expect(data.links).toHaveLength(2);
        expect(data.links[0].source).toBe(data.links[1].source);
        expect(data.links[0].target).toBe(data.links[1].target);
        expect(data.links[0].type).toBe('');
        expect(data.links[1].type).toBe('Finance');
    });
});

import { readFileSync } from 'node:fs';
import { csvParse } from 'd3-dsv';

describe('bundled Marie Boucher fixture', () => {
    it('matches the pinned Vistorian GitHub export contract', () => {
        const csv = readFileSync(new URL('../assets/data/marie-boucher/marieboucher.csv', import.meta.url), 'utf8');
        const rows = csvParse(csv);
        const data = parseEventRows(marieBoucher, rows, { skipInvalidRows: true });

        expect(rows).toHaveLength(488);
        expect(data.links).toHaveLength(487);
        expect(data.skippedRows).toEqual([178]);
        expect(data.nodes.length).toBe(188);
        expect(new Set(data.links.map((link) => link.time.getTime())).size).toBe(59);
        expect(new Set(data.links.map((link) => link.type))).toEqual(
            new Set(['', 'Commerce', 'Famille', 'Finance', 'Travail']),
        );
    });
});
