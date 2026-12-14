import { expect, it, vi } from 'vitest';
import library from '../assets/walkthroughs/library.json';
import { marieApp } from './helpers/marie-app';
import { SECTION_EXTENSION_COUNT } from '../src/constant';
import { marieNetwork } from './helpers/marie-data';
import { temporalCaption } from '../src/tour/families/temporal';
import { registeredCaption } from './helpers/caption';
import type { LinkItem, NodeItem, Slide } from '../src/interfaces';
import { createMoreAbout } from '../src/more-about';
import { getTemporalSummary, summarizeTemporalGraph } from '../src/temporal-metrics';
import { tourCatalog } from '../src/tour-catalog';
import { createTourPages } from '../src/tour-page-visibility';
import { partition } from '../src/tour/families/partition';
import { standaloneView } from '../src/tour/resolve-page';
import { resolveDefinition } from '../src/tour/registry';
import { applyNetworkFrame } from '../src/tour/adapters/network/apply';
import { projectNetwork } from '../src/tour/adapters/network/project';
import type { NetworkIds } from '../src/tour/adapters/network/ids';
import { getVisibleWalkthroughForDataset } from '../src/walkthrough-util';

async function temporalViewer() {
    const { app, load } = marieApp();
    const tour = tourCatalog.find((item) => item.name === 'temporal-network-exploration')!;
    const { state, renderer, setParam } = await load(tour);
    app.state.selectedWalkthrough = tour.name;
    const ids: NetworkIds = app.networkIds;
    const nodes: NodeItem[] = app.state.nodeData;
    const links: LinkItem[] = app.state.linkData;
    function show(slide: string) {
        app.getCurrentSlideName = () => slide;
        app.applyVisualizationIfNeeded();
    }
    const nodeId = (datum: { id: string | number }) => ids.nodes.externalToInternal.get(String(datum.id));
    const linkId = (datum: { id: string | number }) => ids.edges.externalToInternal.get(String(datum.id));
    return { app, state, renderer, setParam, ids, tour, nodes, links, graph: app.vistorianGraph, show, nodeId, linkId };
}

it('projects 13 Marie Boucher pages with only a first-date detail and an Overview average degree', async () => {
    const { app, nodes, links, graph, tour } = await temporalViewer();
    const capabilities = app.state.datasetCapabilities;
    const source = getVisibleWalkthroughForDataset(tour, true, capabilities);
    const { walkthrough, eligible } = createTourPages(source, {
        nodes,
        links,
        capabilities,
        selection: { kind: 'none', nodeIds: [] },
        temporal: getTemporalSummary(graph),
    });
    const recommend = createMoreAbout(tourCatalog, library.children[0].children as Slide[], SECTION_EXTENSION_COUNT);
    const main = walkthrough.children.flatMap((section) => section.children);
    expect(main).toHaveLength(13);
    expect(main.slice(-3).map((page) => page.title)).toEqual([
        'Events per 100 node pairs',
        'Highest event rate',
        'Lowest event rate',
    ]);
    const details: string[][] = [];
    const extras: string[][] = [];
    for (const section of walkthrough.children) {
        for (const slide of section.children) {
            const options = recommend({ walkthrough, section, slide, capabilities, eligible });
            for (const page of options.slide) details.push([slide.name, page.name]);
            if (slide === section.children[0]) {
                for (const page of options.section) extras.push([section.name, page.name]);
            }
        }
    }
    expect(details).toEqual([['temporal-node-link-first', 'temporal-initial-link-number']]);
    expect(extras).toEqual([['temporal-network-overview', 'average-degree-centrality']]);
});

it('shows the full-history ranked cluster when opening a section extension from the initial event', async () => {
    const { state, nodes, links, graph, show, nodeId, linkId, ids } = await temporalViewer();
    const history = summarizeTemporalGraph(graph);
    show('temporal-initial-link-number');
    expect(state.time).toEqual([+history.startDate, +history.startDate]);

    const initialLinks = links.filter((link) => link.time?.getTime() === +history.startDate);
    const slide = 'most-connected-outside-cluster-3';
    const initial = standaloneView(nodes, initialLinks, true, undefined, 'events');
    const page = resolveDefinition(slide)!.evaluate(initial);
    expect(page.caption).toContain('available');
    expect(projectNetwork(page.scene, initial, ids).focus).toBeUndefined();

    show(slide);
    expect(state.time).toEqual([+history.startDate, +history.endDate]);
    expect(registeredCaption(slide, nodes, links, { isVistorian: true })).toContain('Cluster-0');
    const groups = partition(standaloneView(nodes, links, true, undefined, 'events'));
    const members = new Set(groups.membersByCluster.get('0'));
    expect(members.size).toBeGreaterThan(0);
    expect(nodes.every((node) => node.cluster === undefined)).toBe(true);
    const crossing = links.filter((link) => members.has(link.origin) !== members.has(link.dest));
    expect(new Set(state.tourFocus.nodes.map(nodeId))).toEqual(members);
    expect(state.tourFocus.links.map(linkId)).toEqual(crossing.map((link) => link.id));
    expect(state.tourFocus.links).toHaveLength(40);
});

it('maps a filtered selection to canonical context links and restores previews without changing foreground scope', async () => {
    const { app, state, renderer, setParam, ids, nodes, links, show } = await temporalViewer();
    const { network } = state;
    // Resolve a subset while retaining the canonical IDs of the original import.
    const view = standaloneView(nodes, links.slice(2, 10), true, undefined, 'events');
    const groups = { a: ['2', '0'], b: ['3', '4', '5'] };
    const path = ['2', '0'];
    const filtered = (slide: string, editing = false) => {
        const query = slide === 'path-node-count' ? { ids: path, editing } : { ids: [], groups };
        const page = resolveDefinition(slide)!.evaluate(view, query);
        applyNetworkFrame(renderer, projectNetwork(page.scene, page.view, ids));
        const context = network.links.filter((link) => state.tourLinkContext.ids?.[link.id]);
        expect(context).toHaveLength(Object.keys(state.tourLinkContext.ids ?? {}).length);
        return context.map((link) => link.id);
    };
    expect(filtered('link-weight-outlier-top-a')).toEqual(['marie-link-2', 'marie-link-5']);
    expect(state.tourFocus.links).toEqual([network.links[2]]);
    expect(filtered('link-weight-outlier-top-b')).toEqual(['marie-link-6', 'marie-link-8']);
    expect(filtered('inter-subgraph-strongest-link')).toEqual([2, 3, 4, 5, 6, 8].map((i) => network.links[i].id));
    expect(setParam).toHaveBeenCalledWith('tourLinkMode', 'cross-group', false);
    expect(state.tourFocus.links).toEqual([network.links[3]]);
    filtered('subgraph-selection');
    expect(state.tourLinkContext).toEqual({});
    filtered('path-node-count');
    expect(state.tourLinkContext.ids).toEqual({ 'marie-link-2': true, 'marie-link-5': true });
    filtered('path-node-count', true);
    expect(state.tourLinkContext).toEqual({});

    app.state.selectedWalkthrough = 'follow-a-path';
    app.state.tourSelection = { kind: 'path', nodeIds: path };
    show('');
    expect(state.tourFocusActive).toBe(true);
    expect(state.tourLinkContext).toEqual({});
});

it('keeps Marie event counts, the time window and the highlighted neighborhood in sync', async () => {
    const { state, renderer, ids, nodes, links, graph, show, nodeId, linkId } = await temporalViewer();
    const history = summarizeTemporalGraph(graph);
    const events = marieNetwork().links;

    expect(links.map((link) => link.time?.getTime())).toEqual(events.map((event) => event.time.getTime()));
    expect(registeredCaption('least-connected-node', nodes, links, { isVistorian: true })).toContain(
        'least connected node, with only 1 link',
    );
    expect(history.initialLinkCount).toBe(1);
    expect(history.totalLinkCount).toBe(487);
    expect(temporalCaption('temporal-time-span', history, graph, false)).toContain(
        'December 13th 1660 to June 3rd 1692',
    );
    expect(history.periods.map((period) => period.linkCount)).toEqual([114, 253, 120]);
    expect(history.periods.map((period) => period.nodeCount)).toEqual([67, 79, 62]);
    for (const period of history.periods) {
        const visible = events.filter(
            (event) => event.time.getTime() >= period.startUnix && event.time.getTime() <= period.endUnix,
        );
        expect(visible.length).toBe(period.linkCount);
    }

    const selection = vi.spyOn(renderer, 'setSelection');
    const inactiveIds = () =>
        Object.keys(state.temporalInactiveNodes).map((id) => ids.nodes.externalToInternal.get(id));
    const period = history.periods[0];
    show('temporal-most-connected-node-first');
    const center = nodeId(state.tourEmphasis.nodes[0]);
    expect(graph.nodeArrays.label[Number(center)]).toBe('Marie Boucher');
    expect(state.time).toEqual([period.startUnix, period.endUnix]);
    const incident = links.filter(
        (link) =>
            link.time &&
            +link.time >= period.startUnix &&
            +link.time <= period.endUnix &&
            (link.origin === center || link.dest === center),
    );
    expect(state.tourFocus.links.map(linkId)).toEqual(incident.map((link) => link.id));
    show('temporal-node-link-second');
    expect(state.tourFocusActive).toBe(false);
    expect(state.tourFocus.links).toEqual([]);
    expect(selection).not.toHaveBeenCalled();
    const second = history.periods[1];
    const active = new Set(
        links
            .filter((link) => link.time && +link.time >= second.startUnix && +link.time <= second.endUnix)
            .flatMap((link) => [link.origin, link.dest]),
    );
    const inactive = nodes.filter((node) => !active.has(node.id)).map((node) => node.id);
    expect(inactive).toHaveLength(109);
    expect(inactiveIds()).toEqual(inactive);
    show('temporal-most-connected-node-second');
    expect(inactiveIds()).toEqual(inactive);
    const neighbors = new Set(state.tourFocus.nodes.map(nodeId));
    const local = links.filter(
        (link) =>
            link.time &&
            +link.time >= second.startUnix &&
            +link.time <= second.endUnix &&
            neighbors.has(link.origin) &&
            neighbors.has(link.dest),
    );
    expect(local.length).toBeGreaterThan(state.tourFocus.links.length);
    expect(local.length).toBeLessThan(second.linkCount);
    expect(Object.keys(state.tourLinkContext.ids!).map((id) => ids.edges.externalToInternal.get(id))).toEqual(
        local.map((link) => link.id),
    );
    show('temporal-initial-link-number');
    expect(inactiveIds()).toHaveLength(nodes.length - 2);
    show('temporal-time-span');
    expect(inactiveIds()).toEqual([]);
    expect(selection).not.toHaveBeenCalled();
});
