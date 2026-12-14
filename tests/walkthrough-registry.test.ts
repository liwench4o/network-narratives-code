import { describe, expect, it } from 'vitest';
import library from '../assets/walkthroughs/library.json';
import { canonicalSlideTopics, type Slide, type Walkthrough } from '../src/interfaces';
import { tourCatalog } from '../src/tour-catalog';
import { validateRegistryFixture } from './helpers/registry-fixture';

describe('walkthrough registry', () => {
    it('validates all ten templates and their library references without application sources', () => {
        const result = validateRegistryFixture();
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain('Validated 10 tours and 105 slides.');
    });

    it('uses only canonical topic labels across registered tours and the slide library', () => {
        const canonicalTopics = new Set<string>(canonicalSlideTopics);
        function checkTopics(slide: Slide) {
            for (const topic of slide.topic) expect(canonicalTopics.has(topic), slide.name + ' / ' + topic).toBe(true);
            slide.children?.forEach(checkTopics);
        }
        for (const tour of [...tourCatalog, library as Walkthrough]) {
            for (const section of tour.children) section.children.forEach(checkTopics);
        }
    });
});
