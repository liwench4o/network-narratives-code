import { describe, expect, it } from 'vitest';
import { calculateCurrentPosition, getWalkthroughSlideNumber } from '../src/walkthrough-util';
import { Walkthrough } from '../src/interfaces';

function walkthroughWithExtensions(): Walkthrough {
    return {
        name: 'navigation-fixture',
        title: 'Navigation fixture',
        abstract: '',
        walkthrough: '',
        walkthroughType: '',
        children: [
            {
                name: 'first',
                title: 'First',
                walkthrough: 'section',
                sectionType: 'statistics',
                children: [
                    {
                        name: 'first-slide',
                        title: 'First slide',
                        walkthrough: 'slide',
                        scope: 'network',
                        linkType: 'both',
                        weightType: 'both',
                        topic: ['statistics'],
                        text: '',
                        extensible: false,
                        extension: null,
                        children: [
                            {
                                name: 'first-extension-a',
                                title: 'First extension A',
                                walkthrough: 'slide',
                                scope: 'network',
                                linkType: 'both',
                                weightType: 'both',
                                topic: ['statistics'],
                                text: '',
                                extensible: false,
                                extension: null,
                            },
                            {
                                name: 'first-extension-b',
                                title: 'First extension B',
                                walkthrough: 'slide',
                                scope: 'network',
                                linkType: 'both',
                                weightType: 'both',
                                topic: ['statistics'],
                                text: '',
                                extensible: false,
                                extension: null,
                            },
                        ],
                    },
                    {
                        name: 'second-slide',
                        title: 'Second slide',
                        walkthrough: 'slide',
                        scope: 'network',
                        linkType: 'both',
                        weightType: 'both',
                        topic: ['statistics'],
                        text: '',
                        extensible: false,
                        extension: null,
                    },
                ],
            },
            {
                name: 'second',
                title: 'Second',
                walkthrough: 'section',
                sectionType: 'statistics',
                children: [
                    {
                        name: 'third-slide',
                        title: 'Third slide',
                        walkthrough: 'slide',
                        scope: 'network',
                        linkType: 'both',
                        weightType: 'both',
                        topic: ['statistics'],
                        text: '',
                        extensible: false,
                        extension: null,
                        children: [
                            {
                                name: 'third-extension',
                                title: 'Third extension',
                                walkthrough: 'slide',
                                scope: 'network',
                                linkType: 'both',
                                weightType: 'both',
                                topic: ['statistics'],
                                text: '',
                                extensible: false,
                                extension: null,
                            },
                        ],
                    },
                ],
            },
        ],
    };
}

describe('walkthrough navigation positions', () => {
    it('counts extension slides in the total progress length', () => {
        expect(getWalkthroughSlideNumber(walkthroughWithExtensions())).toBe(6);
    });

    it('assigns one-based positions to base slides and extensions in traversal order', () => {
        const walkthrough = walkthroughWithExtensions();
        expect(calculateCurrentPosition(walkthrough, 0, 0, -1)).toBe(1);
        expect(calculateCurrentPosition(walkthrough, 0, 0, 0)).toBe(2);
        expect(calculateCurrentPosition(walkthrough, 0, 0, 1)).toBe(3);
        expect(calculateCurrentPosition(walkthrough, 0, 1, -1)).toBe(4);
        expect(calculateCurrentPosition(walkthrough, 1, 0, -1)).toBe(5);
        expect(calculateCurrentPosition(walkthrough, 1, 0, 0)).toBe(6);
    });
});
