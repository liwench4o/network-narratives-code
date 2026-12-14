import { describe, expect, it } from 'vitest';
import { filterLinksByTimeRange } from '../src/vistorian/temporal-filter';

describe('direct temporal filtering', () => {
    it('keeps event links inside an inclusive range without aggregating duplicates', () => {
        const links = [
            { origin: 'a', dest: 'b', weight: 1, time: new Date('2020-01-01T00:00:00Z') },
            { origin: 'a', dest: 'b', weight: 1, time: new Date('2020-01-02T00:00:00Z') },
            { origin: 'b', dest: 'c', weight: 1 },
        ] as any[];

        const filtered = filterLinksByTimeRange(links, [
            Date.parse('2020-01-02T00:00:00Z'),
            Date.parse('2020-01-02T00:00:00Z'),
        ]);
        expect(filtered).toHaveLength(2);
        expect(filtered[0]).toBe(links[1]);
        expect(filtered[1]).toBe(links[2]);
    });
});
