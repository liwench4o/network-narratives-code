import networkOverview from '../assets/walkthroughs/network-overview.json';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { csvParse } from 'd3-dsv';
import { LinkItem, NodeItem, Walkthrough } from '../src/interfaces';
import { filterWalkthroughByCapabilities, getVisibleWalkthroughForDataset } from '../src/walkthrough-util';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import type { DataSet } from '../src/vistorian/legacy-types';
import { marieNetwork } from './helpers/marie-data';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { parseFlowmapRows } from '../src/data/flowmap-adapter';

const nodes: NodeItem[] = [
    { _nid: 0, id: 'a', name: 'A' },
    { _nid: 1, id: 'b', name: 'B' },
];

const links: LinkItem[] = [
    { _lid: 0, id: 'ab', origin: 'a', dest: 'b', weight: 1, type: 'letter', time: new Date('2020-01-01') },
    { _lid: 1, id: 'ba', origin: 'b', dest: 'a', weight: 1, type: 'letter', time: new Date('2020-01-02') },
];

const marieDataset: DataSet = {
    name: 'marie-boucher',
    nodeTable: [],
    linkTable: [],
    nodeSchema: { id: 0, label: 1, location: -1, nodeType: -1, time: -1, name: 'nodeSchema' },
    linkSchema: {
        id: 0,
        source: 1,
        target: 2,
        linkType: 3,
        directed: 4,
        time: 5,
        name: 'linkSchema',
    },
    selections: [],
    directed: true,
};

describe('dataset capabilities', () => {
    it('recognizes Marie Boucher network capabilities from its actual values', () => {
        expect(analyzeDatasetCapabilities(marieDataset, nodes, links)).toEqual({
            hasNodes: true,
            hasLinks: true,
            hasDirectedLinks: true,
            hasLinkTypes: true,
            hasMeaningfulLinkWeights: false,
            hasTime: true,
            hasNodeGeography: false,
            canComputeDensity: true,
            canComputeDegree: true,
            canCluster: true,
        });
    });

    it('keeps only supported Network Overview slides and removes empty sections', () => {
        const capabilities = analyzeDatasetCapabilities(marieDataset, nodes, links);
        const filtered = filterWalkthroughByCapabilities(networkOverview as Walkthrough, capabilities);

        expect(filtered.children.map((section) => section.title)).toEqual([
            'General Information',
            'Node Centrality',
            'Clusters',
        ]);
        expect(filtered.children.flatMap((section) => section.children.map((slide) => slide.name))).toEqual([
            'node-number',
            'link-number',
            'network-density',
            'node-degree-outlier-top',
            'most-connected-node',
            'node-most-incoming-link',
            'node-most-outgoing-link',
            'node-degree-outlier-bottom',
            'node-cluster',
        ]);
    });

    it('uses legacy metadata when a slide has no explicit requirements', () => {
        const walkthrough: Walkthrough = {
            name: 'legacy',
            title: 'Legacy',
            abstract: '',
            walkthrough: 'walkthrough',
            walkthroughType: 'overall',
            children: [
                {
                    name: 'weights',
                    title: 'Weights',
                    walkthrough: 'section',
                    sectionType: 'weight',
                    children: [
                        {
                            name: 'weighted-slide',
                            title: 'Weighted',
                            walkthrough: 'slide',
                            scope: 'overall',
                            linkType: 'both',
                            weightType: 'weighted',
                            topic: ['weight'],
                            text: '',
                            extensible: false,
                            extension: null,
                        },
                    ],
                },
            ],
        };
        const capabilities = analyzeDatasetCapabilities(marieDataset, nodes, links);

        expect(filterWalkthroughByCapabilities(walkthrough, capabilities).children).toEqual([]);
        expect(walkthrough.children[0].children).toHaveLength(1);
    });

    it('keeps legacy directed slides when the walkthrough has no capability declarations', () => {
        const walkthrough: Walkthrough = {
            name: 'legacy-directed',
            title: 'Legacy directed',
            abstract: '',
            walkthrough: 'walkthrough',
            walkthroughType: 'overall',
            children: [
                {
                    name: 'centrality',
                    title: 'Centrality',
                    walkthrough: 'section',
                    sectionType: 'centrality',
                    children: [
                        {
                            name: 'directed-slide',
                            title: 'Directed',
                            walkthrough: 'slide',
                            scope: 'overall',
                            linkType: 'directed',
                            weightType: 'both',
                            topic: ['connectivity'],
                            text: '',
                            extensible: false,
                            extension: null,
                        },
                    ],
                },
            ],
        };

        const undirectedCapabilities = analyzeDatasetCapabilities({ ...marieDataset, directed: false }, nodes, links);
        expect(filterWalkthroughByCapabilities(walkthrough, undirectedCapabilities).children).toHaveLength(1);
    });

    it('filters unsupported extension slides without mutating the walkthrough source', () => {
        const walkthrough: Walkthrough = {
            name: 'extension-capabilities',
            title: 'Extension capabilities',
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
                        {
                            name: 'base',
                            title: 'Base',
                            walkthrough: 'slide',
                            scope: 'overall',
                            linkType: 'both',
                            weightType: 'both',
                            topic: ['statistics'],
                            text: '',
                            extensible: true,
                            extension: null,
                            requires: ['nodes'],
                            children: [
                                {
                                    name: 'unsupported-extension',
                                    title: 'Unsupported extension',
                                    walkthrough: 'slide',
                                    scope: 'overall',
                                    linkType: 'both',
                                    weightType: 'weighted',
                                    topic: ['weight'],
                                    text: '',
                                    extensible: false,
                                    extension: 'base',
                                    requires: ['meaningful-link-weights'],
                                },
                                {
                                    name: 'supported-extension',
                                    title: 'Supported extension',
                                    walkthrough: 'slide',
                                    scope: 'overall',
                                    linkType: 'both',
                                    weightType: 'both',
                                    topic: ['statistics'],
                                    text: '',
                                    extensible: false,
                                    extension: 'base',
                                    requires: ['nodes'],
                                },
                            ],
                        },
                    ],
                },
            ],
        };
        const capabilities = analyzeDatasetCapabilities(marieDataset, nodes, links);
        const filtered = filterWalkthroughByCapabilities(walkthrough, capabilities);

        expect(filtered.children[0].children[0].children?.map((slide) => slide.name)).toEqual(['supported-extension']);
        expect(walkthrough.children[0].children[0].children).toHaveLength(2);
    });

    it('filters capability-declared extensions even when the parent uses legacy metadata', () => {
        const walkthrough: Walkthrough = {
            name: 'mixed-extension-capabilities',
            title: 'Mixed extension capabilities',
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
                        {
                            name: 'legacy-base',
                            title: 'Legacy base',
                            walkthrough: 'slide',
                            scope: 'overall',
                            linkType: 'both',
                            weightType: 'both',
                            topic: ['statistics'],
                            text: '',
                            extensible: true,
                            extension: null,
                            children: [
                                {
                                    name: 'degree-extension',
                                    title: 'Degree extension',
                                    walkthrough: 'slide',
                                    scope: 'overall',
                                    linkType: 'both',
                                    weightType: 'both',
                                    topic: ['statistics'],
                                    text: '',
                                    extensible: false,
                                    extension: 'legacy-base',
                                    requires: ['degree'],
                                },
                            ],
                        },
                    ],
                },
            ],
        };
        const capabilities = analyzeDatasetCapabilities({ ...marieDataset, directed: false }, [], []);

        const filtered = filterWalkthroughByCapabilities(walkthrough, capabilities);

        expect(filtered.children[0].children[0].children).toEqual([]);
        expect(walkthrough.children[0].children[0].children).toHaveLength(1);
    });

    it('rebuilds the visible Network Overview from the same source after dataset switches', () => {
        const marieCapabilities = analyzeDatasetCapabilities(marieDataset, nodes, links);
        const geographicCapabilities = analyzeDatasetCapabilities(
            { directed: true },
            nodes.map((node, index) => ({ ...node, lat: 50 + index, lon: 4 + index })),
            links.map((link, index) => ({ ...link, weight: index + 1 })),
        );

        const marieView = getVisibleWalkthroughForDataset(
            networkOverview as Walkthrough,
            true,
            marieCapabilities,
            true,
        );
        const geographicView = getVisibleWalkthroughForDataset(
            networkOverview as Walkthrough,
            false,
            geographicCapabilities,
            false,
        );
        const restoredMarieView = getVisibleWalkthroughForDataset(
            networkOverview as Walkthrough,
            true,
            marieCapabilities,
            true,
        );

        expect(marieView.children.flatMap((section) => section.children)).toHaveLength(9);
        expect(geographicView.children.flatMap((section) => section.children)).toHaveLength(14);
        expect(restoredMarieView).toEqual(marieView);
        expect(networkOverview.children.flatMap((section) => section.children)).toHaveLength(14);
    });

    it('filters every registered tour according to the Marie Boucher capabilities', () => {
        const parsed = marieNetwork();
        const dataset = toVistorianDataSet(parsed);
        const capabilities = analyzeDatasetCapabilities(
            dataset,
            convertVistorianNodeData(dataset),
            convertVistorianLinkData(dataset),
        );
        const counts = visibleTourCounts(capabilities, true);

        expect(counts).toEqual({
            'network-overview': 9,
            'subgraph-overview': 10,
            'community-exploration': 7,
            'centrality-exploration': 8,
            'two-subgraphs-comparison': 9,
            'two-nodes-comparison': 7,
            'ego-network-analysis': 8,
            'possible-paths-between-two-nodes': 6,
            'follow-a-path': 6,
            'temporal-network-exploration': 13,
        });
        expect(parsed.links.length).toBe(487);
    });

    it('keeps geographic weighted tours and removes the unsupported temporal tour', () => {
        const nodeRows = csvParse(
            readFileSync(new URL('../assets/data/commuters/locations-commuters.csv', import.meta.url), 'utf8'),
        ) as Array<{ id: string; name: string; lat: string; lon: string }>;
        const linkRows = csvParse(
            readFileSync(new URL('../assets/data/commuters/flows-commuters.csv', import.meta.url), 'utf8'),
        ) as Array<{ origin: string; dest: string; weight: string }>;
        const { nodes, links } = parseFlowmapRows(nodeRows, linkRows);
        const capabilities = analyzeDatasetCapabilities({ directed: true }, nodes, links);
        expect(capabilities).toMatchObject({
            hasNodeGeography: true,
            hasMeaningfulLinkWeights: true,
            hasDirectedLinks: true,
            hasTime: false,
        });

        expect(visibleTourCounts(capabilities, false)).toEqual({
            'network-overview': 14,
            'subgraph-overview': 16,
            'community-exploration': 7,
            'centrality-exploration': 8,
            'two-subgraphs-comparison': 13,
            'two-nodes-comparison': 7,
            'ego-network-analysis': 14,
            'possible-paths-between-two-nodes': 6,
            'follow-a-path': 7,
            'temporal-network-exploration': 0,
        });
    });
});

function visibleTourCounts(capabilities: ReturnType<typeof analyzeDatasetCapabilities>, isVistorian: boolean) {
    const names = [
        'network-overview',
        'subgraph-overview',
        'community-exploration',
        'centrality-exploration',
        'two-subgraphs-comparison',
        'two-nodes-comparison',
        'ego-network-analysis',
        'possible-paths-between-two-nodes',
        'follow-a-path',
        'temporal-network-exploration',
    ];
    return Object.fromEntries(
        names.map((name) => {
            const walkthrough = JSON.parse(
                readFileSync(new URL(`../assets/walkthroughs/${name}.json`, import.meta.url), 'utf8'),
            ) as Walkthrough;
            const visible = getVisibleWalkthroughForDataset(walkthrough, isVistorian, capabilities);
            return [name, visible.children.flatMap((section) => section.children).length];
        }),
    );
}
