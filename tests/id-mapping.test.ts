import { describe, expect, it } from 'vitest';
import { createIdMapping, mapIds } from '../src/vistorian/id-mapping';

describe('renderer id mapping', () => {
    it('maps sparse and nonnumeric external ids without coercing them to numbers', () => {
        const mapping = createIdMapping(['marie-node-17', 'author-A'], ['17', '42']);

        expect(mapIds(['author-A', 'marie-node-17', 'unknown'], mapping.externalToInternal)).toEqual([
            '42',
            '17',
            'unknown',
        ]);
        expect(mapping.internalToExternal.get('42')).toBe('author-A');
    });

    it('rejects duplicate ids and mismatched mapping lengths', () => {
        expect(() => createIdMapping(['a', 'a'], ['1', '2'])).toThrow(/Duplicate/);
        expect(() => createIdMapping(['a'], ['1', '2'])).toThrow(/Cannot map/);
    });
});
