import { Slide, SlideRequirement, TreeWidgetData, Walkthrough } from './interfaces';
import { DatasetCapabilities, requirementIsSupported, usesEventCounts, usesEventRates } from './tour-capabilities';
import { eventRateTitles } from './tour/density';

function collectSlideTopics(slide: Slide, topics: string[]): void {
    for (const topic of slide.topic) {
        if (!topics.includes(topic)) topics.push(topic);
    }
    for (const child of slide.children || []) collectSlideTopics(child, topics);
}

function filterSlideByTopic(slide: Slide, selectedTopics: ReadonlySet<string>): Slide | undefined {
    const topics = slide.topic;
    const filteredChildren = slide.children
        ?.map((child) => filterSlideByTopic(child, selectedTopics))
        .filter((child): child is Slide => child !== undefined);
    const matches = topics.some((topic) => selectedTopics.has(topic));
    if (!matches && (!filteredChildren || filteredChildren.length === 0)) return undefined;

    const filteredSlide: Slide = { ...slide, topic: [...topics] };
    if (slide.children) filteredSlide.children = filteredChildren || [];
    return filteredSlide;
}

function filterSlideTree(
    slide: Slide,
    predicate: (slide: Slide) => boolean,
    events: boolean,
    preserveTitles: boolean,
): Slide | undefined {
    if (!predicate(slide)) return undefined;
    const filteredSlide: Slide = { ...slide, topic: [...slide.topic] };
    if (events) applyEventTitle(filteredSlide);
    if (preserveTitles) filteredSlide.title = slide.title;
    if (slide.children) {
        filteredSlide.children = slide.children
            .map((child) => filterSlideTree(child, predicate, events, preserveTitles))
            .filter((child): child is Slide => child !== undefined);
    }
    return filteredSlide;
}

function hasExplicitSlideRequirements(slides: readonly Slide[]): boolean {
    return slides.some((slide) => slide.requires !== undefined || hasExplicitSlideRequirements(slide.children || []));
}

export function getAllParentKeys(walkthroughTreeData: TreeWidgetData[]): string[] {
    const parentKeys: string[] = [];
    for (const sectionNode of walkthroughTreeData) {
        if (sectionNode['children']) {
            parentKeys.push(sectionNode.key);
            for (const slideNode of sectionNode['children']) {
                if (slideNode['children']) {
                    parentKeys.push(slideNode.key);
                }
            }
        }
    }

    return parentKeys;
}

export function getWalkthroughTopics(data: Walkthrough): string[] {
    const topics: string[] = [];
    for (const section of data['children']) {
        for (const slide of section['children']) collectSlideTopics(slide, topics);
    }
    return topics;
}

export function getFilteredWalkthroughDataByTopic(walkthroughData: Walkthrough, selectedTopics: string[]): Walkthrough {
    const selected = new Set(selectedTopics);
    return {
        ...walkthroughData,
        children: walkthroughData.children
            .map((section) => ({
                ...section,
                children: section.children
                    .map((slide) => filterSlideByTopic(slide, selected))
                    .filter((slide): slide is Slide => slide !== undefined),
            }))
            .filter((section) => section.children.length > 0),
    };
}

function getFilteredWalkthroughDataByNetwork(
    walkthroughData: Walkthrough,
    isVistorian: boolean,
    hasTimeInfo = true,
): Walkthrough {
    const supportsSlide = (slide: Slide): boolean => {
        const topics = slide.topic;
        if (!hasTimeInfo && topics.includes('temporal')) return false;
        if (!isVistorian) return true;
        return slide.weightType !== 'weighted' && !topics.includes('weight') && !topics.includes('geography');
    };

    return {
        ...walkthroughData,
        children: walkthroughData.children
            .map((section) => ({
                ...section,
                children: section.children
                    .map((slide) =>
                        filterSlideTree(slide, supportsSlide, isVistorian, walkthroughData.name === 'custom'),
                    )
                    .filter((slide): slide is Slide => slide !== undefined),
            }))
            .filter((section) => section.children.length > 0),
    };
}

function inferredSlideRequirements(slide: Slide): SlideRequirement[] {
    const requirements = new Set<SlideRequirement>();
    const topic = slide.topic;
    const name = slide.name || '';
    const directionalCount = /^node-(most|least)-(incoming|outgoing)-link(?:-\d+)?$/.test(name);
    const directionalBalance = /-in-out-balance$/.test(name);
    const isCluster = name.includes('cluster');
    const isDensity = topic.includes('density');

    if (name.includes('node') || topic.includes('nodes')) requirements.add('nodes');
    if (
        topic.some((value) => ['connectivity', 'weight', 'density', 'temporal', 'node-neighbors'].includes(value)) ||
        name.includes('link') ||
        name.includes('path')
    ) {
        requirements.add('links');
    }
    if (topic.includes('connectivity') || topic.includes('outliers') || name.includes('centrality')) {
        requirements.add('degree');
    }
    if (topic.includes('geography')) requirements.add('node-geography');
    if (topic.includes('temporal')) requirements.add('time');
    if (isDensity) requirements.add('density');
    if (isCluster) requirements.add('clusterable');
    if (directionalCount || directionalBalance || slide.linkType === 'directed') requirements.add('directed-links');
    if (topic.includes('weight') && !isDensity && !isCluster && !directionalCount) {
        requirements.add('meaningful-link-weights');
    }

    return [...requirements];
}

/** Filter a walkthrough using explicit slide capability requirements. */
export function filterWalkthroughByCapabilities(
    walkthrough: Walkthrough,
    capabilities: DatasetCapabilities,
): Walkthrough {
    return visibleWalkthrough(walkthrough, capabilities, true, capabilities.hasTime);
}

function visibleWalkthrough(
    source: Walkthrough,
    capabilities: DatasetCapabilities,
    legacyNetwork: boolean,
    hasTimeInfo: boolean,
): Walkthrough {
    if (!source.children.some((section) => hasExplicitSlideRequirements(section.children))) {
        return getFilteredWalkthroughDataByNetwork(source, legacyNetwork, hasTimeInfo);
    }
    return {
        ...source,
        children: source.children
            .map((section) => ({
                ...section,
                children: filterSlidesByCapabilities(
                    section.children,
                    capabilities,
                    undefined,
                    source.name === 'custom',
                ),
            }))
            .filter((section) => section.children.length > 0),
    };
}

/** Build the visible walkthrough from an unfiltered source and dataset state. */
export function getVisibleWalkthroughForDataset(
    source: Walkthrough,
    isVistorian: boolean,
    capabilities: DatasetCapabilities,
    hasTimeInfo = true,
): Walkthrough {
    return visibleWalkthrough(
        source,
        { ...capabilities, eventNetwork: isVistorian },
        isVistorian,
        hasTimeInfo || !isVistorian,
    );
}

/** Adapt only the working copy. The same catalog also drives weighted flow tours. */
function applyEventTitle(slide: Slide, directed = false) {
    if (slide.name === 'link-number-clusters') {
        slide.title = 'Events between the largest and smallest clusters';
        return;
    }
    const outside = /^(most|least)-connected-outside-cluster(?:-([23]))?$/.exec(slide.name);
    if (outside) {
        const order = outside[1] === 'most' ? 'most' : 'fewest';
        const title = `Clusters with the ${order} external events`;
        slide.title = outside[2] ? `${title} · position ${outside[2]}` : title;
        return;
    }
    const title = eventRateTitles[slide.name];
    // Undirected time series need the history summary to distinguish repeated events from a simple graph.
    if (title && (directed || !slide.name.startsWith('temporal-'))) {
        slide.title = title;
        if (slide.name === 'network-density') slide.topic = ['connectivity'];
    }
}

function eventSlide(slide: Slide, capabilities: DatasetCapabilities): Slide {
    const copy = { ...slide };
    applyEventTitle(copy, capabilities.hasDirectedLinks);
    if (!usesEventCounts(capabilities)) return copy;
    if (slide.name === 'link-number') return { ...slide, title: 'Number of recorded events' };
    const rank = /^node-(most|least)-(incoming|outgoing)-link(?:-(\d+))?$/.exec(slide.name);
    if (!rank) return copy;
    const [, order, direction, position] = rank;
    const rankTitle = `${order === 'most' ? 'Most' : 'Fewest'} ${direction} events`;
    return {
        ...slide,
        title: position ? `${rankTitle} · position ${position}` : rankTitle,
        topic: ['connectivity'],
        weightType: 'both',
    };
}

export function filterSlidesByCapabilities(
    slides: readonly Slide[],
    capabilities: DatasetCapabilities,
    requirementOverrides?: ReadonlyMap<string, readonly SlideRequirement[]>,
    preserveTitles = false,
): Slide[] {
    return slides.reduce<Slide[]>((filtered, slide) => {
        const requirements =
            slide.requires || requirementOverrides?.get(slide.name) || inferredSlideRequirements(slide);
        if (!requirements.every((requirement) => requirementIsSupported(requirement, capabilities))) return filtered;

        const nextSlide = usesEventRates(capabilities) ? eventSlide(slide, capabilities) : { ...slide };
        // Imports still need event-specific topics and weight metadata for filtering.
        if (preserveTitles) nextSlide.title = slide.title;
        if (slide.children) {
            nextSlide.children = filterSlidesByCapabilities(
                slide.children,
                capabilities,
                requirementOverrides,
                preserveTitles,
            );
        }
        filtered.push(nextSlide);
        return filtered;
    }, []);
}

export interface WalkthroughSlidePosition {
    sectionIndex: number;
    slideIndex: number;
    extensionIndex: number;
    slide: Slide;
}

/** The visible page order shared by navigation, outline jumps, and progress. */
export function getWalkthroughSlidePositions(walkthroughData: Walkthrough): WalkthroughSlidePosition[] {
    const positions: WalkthroughSlidePosition[] = [];
    walkthroughData.children.forEach((section, sectionIndex) => {
        section.children.forEach((slide, slideIndex) => {
            positions.push({ sectionIndex, slideIndex, extensionIndex: -1, slide });
            (slide.children || []).forEach((extension, extensionIndex) => {
                positions.push({ sectionIndex, slideIndex, extensionIndex, slide: extension });
            });
        });
    });
    return positions;
}

export function getWalkthroughSlideNumber(walkthroughData: Walkthrough) {
    return getWalkthroughSlidePositions(walkthroughData).length;
}

export function calculateCurrentPosition(
    walkthroughData: Walkthrough,
    sectionIndex: number,
    slideIndex: number,
    extensionIndex: number,
) {
    return (
        getWalkthroughSlidePositions(walkthroughData).findIndex(
            (position) =>
                position.sectionIndex === sectionIndex &&
                position.slideIndex === slideIndex &&
                position.extensionIndex === extensionIndex,
        ) + 1
    );
}
