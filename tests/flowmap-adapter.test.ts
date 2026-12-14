import { expect, it } from 'vitest';
import { parseFlowmapRows } from '../src/data/flowmap-adapter';

it('sums finite weights by directed pair, dropping links to missing locations before assigning IDs', () => {
    const { links } = parseFlowmapRows(
        [
            { id: '01', name: 'North' },
            { id: '02', name: 'South' },
        ],
        [
            { origin: '01', dest: '03', weight: '8' },
            { origin: '01', dest: '02', weight: '3', color: '#f00' },
            { origin: '02', dest: '01', weight: '5' },
            { origin: '01', dest: '02', weight: '4' },
            { origin: '01', dest: '02', weight: 'NaN' },
            { origin: '03', dest: '01', weight: '9' },
        ],
    );

    expect(links).toEqual([
        { _lid: 0, origin: '01', dest: '02', weight: 7, color: 'rgb(255, 0, 0)' },
        { _lid: 1, origin: '02', dest: '01', weight: 5 },
    ]);
});

it('keeps isolated locations and distinguishes missing coordinates from zero', () => {
    const { nodes } = parseFlowmapRows(
        [
            { id: '01', name: 'North', lat: '1.5', lon: '0' },
            { id: '02', name: 'South', lat: '', lon: '-2' },
        ],
        [],
    );

    expect(nodes).toEqual([
        { _nid: 0, id: '01', name: 'North', lat: 1.5, lon: 0 },
        { _nid: 1, id: '02', name: 'South', lat: undefined, lon: -2 },
    ]);
});

it('rejects missing endpoints even when a location has the literal ID "null"', () => {
    const { links } = parseFlowmapRows(
        [{ id: 'null', name: 'Null Island' }],
        [{ origin: 'null', dest: null, weight: '8' }],
    );
    expect(links).toEqual([]);
});

it('can reuse source rows without writing numeric coordinates or internal IDs into them', () => {
    const rows = [Object.freeze({ id: '07', name: 'Pier', lat: '40', lon: '-10', area: 'West' })];
    const { nodes } = parseFlowmapRows(rows, []);
    expect(nodes[0]).toEqual({ _nid: 0, id: '07', name: 'Pier', lat: 40, lon: -10, area: 'West' });
    expect(rows[0]).toEqual({ id: '07', name: 'Pier', lat: '40', lon: '-10', area: 'West' });
});
