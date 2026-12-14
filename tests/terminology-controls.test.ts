import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Checkbox, notification, Popover, Radio, Tooltip, Tree } from 'antd';
import { afterEach, expect, it, vi } from 'vitest';
import overview from '../assets/walkthroughs/network-overview.json';
import route from '../assets/walkthroughs/follow-a-path.json';
import bookmarks from '../assets/walkthroughs/bookmarked.json';
import PanelConfiguration, { type PanelConfigurationProps } from '../src/components/PanelConfiguration';
import PathControls from '../src/components/PathControls';
import TourSlideInfo from '../src/components/TourSlideInfo';
import type { Walkthrough } from '../src/interfaces';
import { addressOf, toggleBookmark } from '../src/tour/bookmarks';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { createTourPages } from '../src/tour-page-visibility';
import { getVisibleWalkthroughForDataset, getWalkthroughTopics } from '../src/walkthrough-util';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { elements } from './helpers/elements';
import { marieNetwork } from './helpers/marie-data';

const terminology = { network: 'dataset', node: 'city', link: 'flow', weight: 'cost', subgraph: 'region' };
afterEach(() => vi.restoreAllMocks());

function sidebar(tour: Walkthrough, bookmarkWalkthroughData: Walkthrough = bookmarks) {
    const selectedTopics = getWalkthroughTopics(tour);
    const panel = new PanelConfiguration({
        terminology,
        walkthroughData: tour,
        selectedTopics,
        selectedWalkthrough: tour.name,
        visitedSlides: [],
        bookmarkWalkthroughData,
        customWalkthroughData: tour.name === 'custom' ? tour : undefined,
    } as PanelConfigurationProps);
    panel.state = { ...panel.state, allWalkthroughTopics: selectedTopics };
    const tree = elements(panel.render());
    const [outline, saved] = tree.filter((el) => el.type === Tree).map((el) => el.props.treeData);
    const topics = elements(tree.find((el) => el.type === Popover && el.props.title === 'Topics')!.props.content);
    const picker = (id: string) => tree.find((el) => el.type === Radio.Button && el.props.value === id)!;
    return { outline, saved, topics, picker };
}

it('formats built-in labels, descriptions and topics while keeping the original identifiers and JSON', () => {
    const tour = structuredClone(overview) as Walkthrough;
    const weight = tour.children[1].children[0];
    weight.children = [tour.children[0].children[1]];
    const original = structuredClone(tour);
    const { outline, topics, picker } = sidebar(tour);
    const radio = picker('network-overview');
    expect(renderToStaticMarkup(radio)).toContain('Dataset Overview');
    expect(elements(radio).find((el) => el.type === Tooltip)!.props.title).toContain('number of cities, flows');
    expect(renderToStaticMarkup(outline[1].title)).toContain('Flow Information');
    const entry = outline[1].children[0];
    expect(entry.key).toBe('total-link-weight');
    expect(renderToStaticMarkup(entry.title)).toContain('Total flow cost');
    expect(renderToStaticMarkup(entry.children[0].title)).toContain('Number of cities');
    expect(topics.find((el) => el.type === Checkbox && el.props.value === 'nodes')!.props.children).toBe('cities');
    expect(tour).toEqual(original);
});

it('preserves imported titles, abstracts and bookmarks even when the slide ID is built in', () => {
    const tour = {
        ...structuredClone(overview),
        name: 'custom',
        title: 'Network Rail',
        abstract: 'Link 5',
    } as Walkthrough;
    const section = tour.children[1];
    section.title = 'Network Board';
    const slide = section.children[0];
    slide.title = 'Link from NODE';
    const savedTour = toggleBookmark(bookmarks, slide, addressOf(tour, section, slide, undefined, 1));
    const { outline, saved, picker } = sidebar(tour, savedTour);
    const radio = picker('custom');
    expect(renderToStaticMarkup(radio)).toContain('Network Rail');
    expect(elements(radio).find((el) => el.type === Tooltip)!.props.title).toBe('Link 5');
    expect(renderToStaticMarkup(outline[1].title)).toContain('Network Board');
    expect(renderToStaticMarkup(outline[1].children[0].title)).toContain('Link from NODE');
    expect(renderToStaticMarkup(saved[0].children[0].title)).toMatch(/Link from NODE.*Network Rail/);
});

it.each([true, false])('keeps imported titles through event filtering (explicit requirements %s)', (explicit) => {
    const dataset = toVistorianDataSet(marieNetwork());
    const capabilities = analyzeDatasetCapabilities(
        dataset,
        convertVistorianNodeData(dataset),
        convertVistorianLinkData(dataset),
    );
    const tour = { ...structuredClone(overview), name: 'custom' } as Walkthrough;
    const slides = tour.children.flatMap((section) => section.children);
    const page = (id: string, title: string) => {
        const slide = slides.find((item) => item.name === id)!;
        if (!explicit) delete slide.requires;
        return { ...slide, title };
    };
    const density = page('network-density', 'Network Rail');
    density.children = [{ ...density, name: 'subgraph-density', title: 'Subgraph A' }, page('link-number', 'LINK')];
    const rank = page('node-most-incoming-link', 'Link from NODE');
    tour.children = [{ ...tour.children[0], children: [density, rank, page('geographic-position', 'Map')] }];
    const original = structuredClone(tour);
    const result = getVisibleWalkthroughForDataset(tour, true, capabilities).children[0].children;
    expect(result.map((slide) => slide.title)).toEqual(
        explicit ? ['Network Rail', 'Link from NODE'] : ['Network Rail'],
    );
    expect(result[0].topic).toEqual(['connectivity']);
    expect(result[0].children?.map((slide) => slide.title)).toEqual(['Subgraph A', 'LINK']);
    if (explicit) expect(result[1]).toMatchObject({ topic: ['connectivity'], weightType: 'both' });
    expect(tour).toEqual(original);
});

it('formats a generated path title in the outline and bookmarks without editing the stop labels', () => {
    const nodes = ['Link', 'Network Rail'].map((name, _nid) => ({ name, _nid, id: String(_nid) }));
    const links = [{ origin: '0', dest: '1', weight: 1 }];
    const { walkthrough } = createTourPages(route as Walkthrough, {
        nodes,
        links,
        selection: { kind: 'path', nodeIds: ['0', '1'] },
        capabilities: analyzeDatasetCapabilities({ directed: true }, nodes, links),
    });
    const section = walkthrough.children[1];
    const slide = section.children.find((s) => s.name === 'path-node-a-next-link')!;
    const savedTour = toggleBookmark(bookmarks, slide, addressOf(walkthrough, section, slide, undefined, 0));
    const { outline, saved } = sidebar(walkthrough, savedTour);
    const entry = outline[1].children.find((item: { key: string }) => item.key === slide.name);
    expect(renderToStaticMarkup(entry.title)).toContain('Next flow · Link → Network Rail');
    expect(renderToStaticMarkup(saved[0].children[0].title)).toContain('Next flow · Link → Network Rail');
});

it('applies path terminology to the tooltip and accessible action, preserving the label', () => {
    const tree = elements(
        PathControls({
            active: true,
            directed: true,
            nodeIds: ['1'],
            nodeLabels: ['Network Rail'],
            terminology,
            onToggle: vi.fn(),
            onClear: vi.fn(),
        }),
    );
    const tips = tree.filter((el) => el.type === Tooltip);
    expect(renderToStaticMarkup(tips[0].props.title)).toMatch(/Network Rail.*outgoing flow/);
    expect(tips[1].props.title).toBe('Undo last city');
    expect(tips[1].props.children.props['aria-label']).toBe('Undo last city');
});

it('formats density explanations and preserves reference URLs', () => {
    vi.spyOn(React, 'useEffect').mockImplementation((effect) => {
        effect();
    });
    const info = vi.spyOn(notification, 'info').mockImplementation(() => undefined);
    const slideName = 'network-density';
    TourSlideInfo({ slideName, terminology });
    const notice = info.mock.calls[0][0];
    expect(notice.message).toBe('Dataset Density');
    expect(renderToStaticMarkup(notice.description as React.ReactElement)).toContain('flows in this dataset');
    expect(elements(notice.description).find((el) => el.props.href)!.props.href).toContain('networks-network-density');
    const popover = TourSlideInfo({ slideName, eventNetwork: true, terminology })!;
    expect(popover.props.title).toBe('Events per 100 city pairs');
    expect(popover.props.children.props['aria-label']).toBe('About Events per 100 city pairs');
    expect(popover.props.content).toContain('cities in the dataset or region');
});

it('explains what counts for community detection and event totals with the chosen node terminology', () => {
    vi.spyOn(React, 'useEffect').mockImplementation(() => undefined);
    const popover = TourSlideInfo({ slideName: 'node-cluster', eventNetwork: true, terminology })!;
    const help = renderToStaticMarkup(popover.props.content);
    expect(help).toContain('Clauset-Newman-Moore');
    expect(help).toMatch(/pair of cities/i);
    expect(help).toMatch(/events.*separately/i);
});
