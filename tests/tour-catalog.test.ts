import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import registry from '../assets/walkthroughs/walkthrough-list.json';
import { tourCatalog } from '../src/tour-catalog';
import { validateRegistryFixture } from './helpers/registry-fixture';

it('uses exactly the registered tour templates in registry order for the section corpus', () => {
    expect(tourCatalog.map(({ name, walkthroughType }) => [name, walkthroughType])).toEqual(
        registry.map(({ name, type }) => [name, type]),
    );
    for (const tour of tourCatalog) {
        const source = readFileSync(path.resolve('assets/walkthroughs', `${tour.name}.json`), 'utf8');
        expect(tour).toEqual(JSON.parse(source));
    }
});

function validateFixture(sectionOptions: unknown, slideOptions: unknown) {
    return validateRegistryFixture((folder) => {
        const file = path.join(folder, 'two-nodes-comparison.json');
        const tour = JSON.parse(readFileSync(file, 'utf8'));
        const section = tour.children[0];
        section.moreAbout = sectionOptions;
        section.children[0].moreAbout = slideOptions;
        writeFileSync(file, JSON.stringify(tour));
    });
}

describe('More about registry validation', () => {
    it('accepts a source section in a later tour, ordered groups and an explicit empty slide list', () => {
        const result = validateFixture(
            {
                sources: ['possible-paths-between-two-nodes/alternative-paths'],
                allow: ['alternative-path-1', 'alternative-path-2'],
                exclude: ['alternative-path-3'],
                groups: [['alternative-path-1', 'alternative-path-2']],
            },
            [],
        );
        expect(result.status, result.stderr).toBe(0);
    });

    it('reports invalid, duplicate and self-referencing section and slide IDs', () => {
        const result = validateFixture(
            {
                sources: ['two-nodes-comparison/connection', 'bad/source', 'bad/source'],
                allow: ['missing-slide'],
                exclude: ['missing-exclusion'],
                groups: [['alternative-path-1'], ['alternative-path-1', 'bad-group-member']],
            },
            ['direct-connection', 'unknown-child', 'shortest-path-count', 'shortest-path-count'],
        );
        expect(result.status).toBe(1);
        for (const issue of [
            'self reference two-nodes-comparison/connection',
            'unknown reference bad/source',
            'duplicate reference bad/source',
            'unknown reference missing-slide',
            'unknown reference missing-exclusion',
            'duplicate reference alternative-path-1',
            'unknown reference bad-group-member',
            'self reference direct-connection',
            'unknown reference unknown-child',
            'duplicate reference shortest-path-count',
        ]) {
            expect(result.stderr).toContain(issue);
        }
    });

    it('rejects malformed configuration instead of silently ignoring it', () => {
        const result = validateFixture({ sources: 'wrong', groups: ['wrong'], alow: [] }, null);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('moreAbout.sources: expected an array');
        expect(result.stderr).toContain('moreAbout.groups[0]: expected an array');
        expect(result.stderr).toContain('moreAbout: unknown field alow');
        expect(result.stderr).toContain('direct-connection.moreAbout: expected an array');
    });
});
