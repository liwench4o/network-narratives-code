import { describe, expect, it, vi } from 'vitest';
import { marieNetwork } from './helpers/marie-data';
import { parseEventRows } from '../src/data/event-list-adapter';
import { marieBoucher } from '../src/data/examples';
import { toCanonicalNetwork } from '../src/vistorian/canonical-network';
import { toNetPanoramaSpec } from '../src/vistorian/netpanorama-spec';

describe('Marie Boucher NetPanorama spec', () => {
    it('keeps event, time, type, and directed semantics in memory', () => {
        const network = parseEventRows(marieBoucher, [
            { Name1: 'Marie Boucher', Name2: 'Hubert Antheaume', Content: 'Commerce', Date: '03/04/1665' },
            { Name1: 'Marie Boucher', Name2: 'Hubert Antheaume', Content: 'Finance', Date: '04/04/1665' },
        ]);
        const canonical = toCanonicalNetwork(network);
        const spec = toNetPanoramaSpec(canonical, 'nodelink');

        expect(canonical.directed).toBe(true);
        expect(canonical.links).toHaveLength(2);
        expect(canonical.links.map((link) => link.data.linkType)).toEqual(['Commerce', 'Finance']);
        expect(spec.data).toHaveLength(2);
        expect(spec.network).toHaveLength(1);
        expect(JSON.stringify(spec.data)).toContain('_time');
        expect(JSON.stringify(spec.network)).toContain('source_id');
        const links = (spec.data[1] as { values: Array<Record<string, unknown>> }).values;
        expect(links[0]._time).toBe(Date.UTC(1665, 3, 3));
        expect(typeof links[0]._time).toBe('number');
        expect(links[0].directed).toBe(true);
        expect(links[0].Content).toBe('Commerce');
        expect(JSON.stringify(spec.network)).toContain('linkType');
    });
});

describe('Marie Boucher fixture identity contract', () => {
    it('keeps all event rows and the source-row gap in canonical and inline data', () => {
        const canonical = toCanonicalNetwork(marieNetwork());
        const spec = toNetPanoramaSpec(canonical, 'nodelink');
        const links = spec.data[1].values;

        expect(canonical.nodes).toHaveLength(188);
        expect(canonical.links).toHaveLength(487);
        expect(canonical.links.map((link) => link.id)).toContain('marie-link-175');
        expect(canonical.links.map((link) => link.id)).not.toContain('marie-link-176');
        expect(canonical.links.map((link) => link.id)).toContain('marie-link-177');
        expect(links).toHaveLength(487);
        expect(links.every((link) => typeof link._time === 'number')).toBe(true);
    });
});

it('parses each canonical timestamp once and preserves a raw time when no canonical date exists', () => {
    const network = toCanonicalNetwork(marieNetwork());
    const link = network.links[0];
    const expected = Date.parse(link.time!);
    network.links = [
        { ...link, data: { _time: 'old' } },
        { ...link, time: undefined, data: { _time: 42 } },
    ];
    const parse = vi.spyOn(Date, 'parse');
    try {
        const rows = toNetPanoramaSpec(network, 'nodelink').data[1].values;
        expect(rows.map((row) => row._time)).toEqual([expected, 42]);
        expect(parse).toHaveBeenCalledTimes(1);
    } finally {
        parse.mockRestore();
    }
});
