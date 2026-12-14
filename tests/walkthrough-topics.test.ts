import followAPath from '../assets/walkthroughs/follow-a-path.json';
import { describe, expect, it } from 'vitest';
import { Slide, Walkthrough } from '../src/interfaces';
import { getFilteredWalkthroughDataByTopic, getWalkthroughTopics } from '../src/walkthrough-util';

function slide(name: string, topic: string[], children?: Slide[]): Slide {
    return {
        name,
        title: name,
        walkthrough: 'slide',
        scope: 'overall',
        linkType: 'both',
        weightType: 'both',
        topic,
        text: '',
        extensible: Boolean(children),
        extension: null,
        children,
    };
}

function extensionWalkthrough(): Walkthrough {
    return {
        name: 'topic-fixture',
        title: 'Topic fixture',
        abstract: '',
        walkthrough: 'walkthrough',
        walkthroughType: 'overall',
        children: [
            {
                name: 'section',
                title: 'Section',
                walkthrough: 'section',
                sectionType: 'statistics',
                children: [
                    slide('base', ['statistics'], [slide('node-extension', ['nodes'])]),
                    slide('weight-slide', ['weight']),
                ],
            },
        ],
    };
}

describe('walkthrough topic metadata', () => {
    it('collects topics from extension slides', () => {
        expect(getWalkthroughTopics(extensionWalkthrough())).toEqual(['statistics', 'nodes', 'weight']);
    });

    it('keeps a parent slide when only one of its extensions matches', () => {
        const filtered = getFilteredWalkthroughDataByTopic(extensionWalkthrough(), ['nodes']);

        expect(filtered.children).toHaveLength(1);
        expect(filtered.children[0].children.map((item) => item.name)).toEqual(['base']);
        expect(filtered.children[0].children[0].children?.map((item) => item.name)).toEqual(['node-extension']);
        expect(extensionWalkthrough().children[0].children[0].children).toHaveLength(1);
    });

    it('filters the new Follow a Path tour using its slide topics', () => {
        const filtered = getFilteredWalkthroughDataByTopic(followAPath as Walkthrough, ['connectivity']);

        expect(filtered.children.map((section) => section.name)).toEqual(['follow-path']);
        expect(filtered.children.flatMap((section) => section.children.map((item) => item.name))).toEqual([
            'path-node-a-degree',
            'path-node-a-outside-neighbors',
            'path-node-a-next-link',
            'path-node-b-degree',
            'path-node-b-outside-neighbors',
        ]);
        const weighted = getFilteredWalkthroughDataByTopic(followAPath as Walkthrough, ['weight']);
        expect(weighted.children.map((section) => section.name)).toEqual(['the-path']);
        expect(weighted.children[0].children.map((item) => item.name)).toEqual(['path-average-weight-comparison']);
    });
});
