import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import GeoFlow from '../src/components/GeoFlow';
import { LinkItem, NodeItem } from '../src/interfaces';
import { staticMapLayers } from './helpers/tour-map';

const legacyNodes: NodeItem[] = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, _nid) => ({
    _nid,
    id,
    name: id.toUpperCase(),
    lat: _nid,
    lon: _nid * 2,
}));
const legacyLinks: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 2 },
    { id: 'ca', origin: 'c', dest: 'a', weight: 3 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 4 },
    { id: 'de', origin: 'd', dest: 'e', weight: 5 },
    { id: 'ef', origin: 'e', dest: 'f', weight: 6 },
    { id: 'fa', origin: 'f', dest: 'a', weight: 7 },
    { id: 'ad', origin: 'a', dest: 'd', weight: 8 },
    { id: 'ce', origin: 'c', dest: 'e', weight: 9 },
    { id: 'db', origin: 'd', dest: 'b', weight: 10 },
];

const legacyTours = {
    'network-overview': [
        ['general-info-overall', ['geographic-position', 'node-number', 'link-number', 'network-density']],
        ['link-weight-info-overall', ['total-link-weight', 'average-link-weight', 'strongest-link', 'weakest-link']],
        [
            'connectivity-info-overall',
            [
                'node-degree-outlier-top',
                'most-connected-node',
                'node-most-incoming-link',
                'node-most-outgoing-link',
                'node-degree-outlier-bottom',
            ],
        ],
        ['cluster-info-overall', ['node-cluster']],
    ],
    'subgraph-overview': [
        [
            'overview-info',
            ['node-number-regional', 'link-number-regional', 'subgraph-density', 'subgraph-density-comparison'],
        ],
        [
            'node-info',
            [
                'most-connected-node-regional',
                'most-connected-node-regional-ranking',
                'most-connected-node-regional-link-weight-ranking',
                'least-connected-node-regional',
                'least-connected-node-regional-ranking',
            ],
        ],
        ['link-info', ['total-link-weight-regional', 'strongest-link-regional', 'weakest-link-regional']],
        ['relation-info', ['outside-connection-regional', 'strongest-link-outside', 'weakest-link-outside']],
        ['subgraph-cluster', ['node-cluster-regional']],
    ],
    'community-exploration': [
        ['cluster-info-overall', ['node-cluster', 'largest-cluster', 'smallest-cluster']],
        ['node-connectivity-overall', ['most-connected-node-cluster']],
        [
            'connection-info-overall',
            ['link-number-clusters', 'most-connected-outside-cluster', 'least-connected-outside-cluster'],
        ],
    ],
    'centrality-exploration': [
        ['high-level-quantities', ['node-number', 'link-number', 'network-density']],
        ['degree-centrality', ['average-degree-centrality', 'most-connected-node', 'least-connected-node']],
        ['betweenness-centrality', ['highest-betweenness-centrality']],
        ['closeness-centrality', ['highest-closeness-centrality']],
    ],
    'ego-network-analysis': [
        ['general-info-node', ['node-name', 'node-geography', 'link-weight-sum-node', 'connectivity-ranking-node']],
        [
            'ego-connection-node',
            [
                'neighboring-node-node',
                'neighboring-node-proportion',
                'largest-link-neighbor',
                'smallest-link-neighbor',
                'farthest-node-neighbor',
                'neighboring-link-number',
                'neighboring-link-weight-proportion',
                'most-connected-node-neighbor',
            ],
        ],
        ['further-extension', ['neighboring-node-neighbor', 'neighboring-node-proportion-neighbor']],
    ],
} as const;

const legacyWalkthroughTypes = {
    'network-overview': 'overall',
    'subgraph-overview': 'subgraph',
    'community-exploration': 'overall',
    'centrality-exploration': 'overall',
    'ego-network-analysis': 'one-node',
} as const;

describe('legacy data-tour contracts', () => {
    it('preserves the original tour section and slide order', async () => {
        const actual = await Promise.all(
            Object.keys(legacyTours).map(async (name) => {
                const module = await import(`../assets/walkthroughs/${name}.json`);
                expect(module.default).toMatchObject({
                    name,
                    walkthrough: 'walkthrough',
                    walkthroughType: legacyWalkthroughTypes[name as keyof typeof legacyWalkthroughTypes],
                });
                return [
                    name,
                    module.default.children.map((section) => [
                        section.name,
                        section.children.map((slide) => slide.name),
                    ]),
                ] as const;
            }),
        );

        expect(Object.fromEntries(actual)).toEqual(legacyTours);
    });

    it('preserves renderer-facing template fields on every legacy slide', async () => {
        for (const name of Object.keys(legacyTours)) {
            const module = await import(`../assets/walkthroughs/${name}.json`);
            for (const section of module.default.children) {
                expect(section).toMatchObject({ walkthrough: 'section' });
                expect(section.name).not.toBe('');
                expect(section.title).not.toBe('');
                expect(section.sectionType).not.toBe('');
                for (const slide of section.children) {
                    expect(slide).toMatchObject({ walkthrough: 'slide' });
                    expect(slide.title).not.toBe('');
                    expect(typeof slide.scope).toBe('string');
                    expect(typeof slide.linkType).toBe('string');
                    expect(typeof slide.weightType).toBe('string');
                    expect(Array.isArray(slide.topic)).toBe(true);
                    expect(typeof slide.text).toBe('string');
                    expect(typeof slide.extensible).toBe('boolean');
                }
            }
        }
    });

    it('keeps runtime descriptions concise and free of missing values', async () => {
        for (const [tourName, sections] of Object.entries(legacyTours)) {
            const selectedIds =
                tourName === 'subgraph-overview' ? ['a', 'b', 'c'] : tourName === 'ego-network-analysis' ? ['a'] : [];
            for (const [, slideNames] of sections) {
                for (const slideName of slideNames) {
                    const description = String(
                        registeredCaption(slideName, legacyNodes, legacyLinks, { ids: selectedIds }),
                    );
                    expect(description.trim(), `${tourName}/${slideName}`).not.toBe('');
                    expect(description, `${tourName}/${slideName}`).not.toMatch(/undefined|NaN|Infinity/);
                    expect(description.trim().split(/\s+/).length, `${tourName}/${slideName}`).toBeLessThanOrEqual(80);
                }
            }
        }
    });

    it('keeps representative generated metrics and terminology stable', () => {
        expect(registeredCaption('node-number', legacyNodes, legacyLinks)).toBe('This network contains 6 nodes.');
        expect(registeredCaption('link-number', legacyNodes, legacyLinks)).toBe('The network contains 10 links.');
        expect(registeredCaption('total-link-weight', legacyNodes, legacyLinks)).toBe(
            'The sum of all link weights is 55.',
        );
        expect(registeredCaption('average-link-weight', legacyNodes, legacyLinks)).toBe(
            'The average link weight in this network is 5.50.',
        );
        expect(registeredCaption('node-number-regional', legacyNodes, legacyLinks, { ids: ['a', 'b', 'c'] })).toContain(
            '50.00% of all the nodes',
        );
        expect(registeredCaption('node-name', legacyNodes, legacyLinks, { ids: ['a'] })).toBe(
            'The selected node is A.',
        );
        expect(registeredCaption('node-geography', legacyNodes, legacyLinks, { ids: ['a'] })).toBe(
            'The selected node is located at [0.00, 0.00].',
        );
    });

    it('keeps every legacy slide connected to a static visual adapter', async () => {
        for (const [tourName, sections] of Object.entries(legacyTours)) {
            const selectedIds =
                tourName === 'subgraph-overview' ? ['a', 'b', 'c'] : tourName === 'ego-network-analysis' ? ['a'] : [];
            for (const [, slideNames] of sections) {
                for (const slideName of slideNames) {
                    expect(
                        staticMapLayers(slideName, legacyNodes, legacyLinks, selectedIds),
                        `${tourName}/${slideName}`,
                    ).not.toHaveLength(0);
                }
            }
        }
    });

    it('keeps every legacy slide connected to the interactive visual adapter', () => {
        const view = new GeoFlow({
            locations: legacyNodes,
            flows: legacyLinks,
            selectedLocationIds: [],
            mapDrawingControlVisible: false,
            slideName: 'node-number',
            onNodeSelectionChange: () => undefined,
        });
        for (const [tourName, sections] of Object.entries(legacyTours)) {
            const selectedIds =
                tourName === 'subgraph-overview' ? ['a', 'b', 'c'] : tourName === 'ego-network-analysis' ? ['a'] : [];
            for (const [, slideNames] of sections) {
                for (const slideName of slideNames) {
                    expect(
                        view.getSlideLayers(slideName, legacyNodes, legacyLinks, selectedIds),
                        `${tourName}/${slideName}`,
                    ).not.toHaveLength(0);
                }
            }
        }
    });

    it('preserves the neutral background and compact base layer geometry', () => {
        const nodes: NodeItem[] = [
            { _nid: 0, id: 'a', name: 'A', lat: 52, lon: 4 },
            { _nid: 1, id: 'b', name: 'B', lat: 53, lon: 5 },
        ];
        const links: LinkItem[] = [{ id: 'ab', origin: 'a', dest: 'b', weight: 1 }];
        const geographicLayers = staticMapLayers('geographic-position', nodes, links, []);
        expect(geographicLayers[0].props).toMatchObject({
            id: 'geo-flow-background-layer',
            opacity: 0.02,
            maxLocationCircleSize: 2,
            maxFlowThickness: 1,
        });
        expect(geographicLayers[1].props).toMatchObject({
            id: 'geo-flow-basic-layer',
            maxLocationCircleSize: 2,
            maxFlowThickness: 1,
        });
        const nodeLayers = staticMapLayers('node-number', nodes, links, []);
        expect(nodeLayers[0].props).toMatchObject({
            id: 'geo-flow-basic-location-layer',
            maxLocationCircleSize: 4,
            colors: { locationAreas: { selected: 'rgba(217,130,43,0.5)' } },
        });
        const weightedLayers = staticMapLayers('strongest-link', nodes, links, []);
        expect(weightedLayers[0].props).toMatchObject({
            id: 'geo-flow-background-layer',
            opacity: 0.02,
            maxLocationCircleSize: 4,
        });

        const liveView = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: [],
            mapDrawingControlVisible: false,
            slideName: 'geographic-position',
            onNodeSelectionChange: () => undefined,
        });
        const liveLayers = liveView.getSlideLayers('geographic-position', nodes, links, []);
        expect(liveLayers[0].props).toMatchObject({
            id: 'geo-flow-background-layer',
            opacity: 0.02,
            maxLocationCircleSize: 2,
            maxFlowThickness: 1,
        });
        expect(liveLayers[1].props).toMatchObject({
            id: 'geo-flow-basic-layer',
            maxLocationCircleSize: 2,
            maxFlowThickness: 1,
        });
    });

    it('keeps renderer calculations isolated and safe on empty input', () => {
        const sample = [
            { id: 'bc', origin: 'b', dest: 'c', weight: 4 },
            { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
            { id: 'cd', origin: 'c', dest: 'd', weight: 9 },
        ];
        const before = [...sample];
        const median = staticMapLayers('median-link-weight', legacyNodes, sample)[1];
        expect(sample).toEqual(before);
        expect(median.props.flows).toHaveLength(1);
        expect(median.props.flows[0]).toBe(sample[0]);
        expect(staticMapLayers('median-link-weight', legacyNodes, [])).toEqual([]);
        expect(staticMapLayers('highest-closeness-centrality', legacyNodes, [])).toEqual([]);
        const nextNodes = ['x', 'y', 'z'].map((id, _nid) => ({ _nid, id, name: id }));
        const nextLinks = [
            { id: 'xy', origin: 'x', dest: 'y', weight: 1 },
            { id: 'yz', origin: 'y', dest: 'z', weight: 1 },
        ];
        const slide = 'highest-closeness-centrality';
        expect(staticMapLayers(slide, nextNodes, nextLinks).flatMap(({ props }) => props.locations)).toEqual([]);
        const placed = nextNodes.map((node) => ({ ...node, lat: 52, lon: node._nid }));
        const mark = staticMapLayers(slide, placed, nextLinks)[1];
        expect(mark.props.highlightedLocationId).toBe('y');
        expect((mark.props.locations as NodeItem[]).map((node) => node.id)).toEqual(['y', 'x', 'z']);
        expect(mark.props.flows).toEqual(nextLinks);
    });

    it('keeps weighted slide highlights aligned between static and interactive adapters', () => {
        const sample = [
            { id: 'ab', origin: 'a', dest: 'b', weight: 2 },
            { id: 'bc', origin: 'b', dest: 'c', weight: 9 },
            { id: 'cd', origin: 'c', dest: 'd', weight: 4 },
        ];
        const staticLayers = staticMapLayers('strongest-link', legacyNodes, sample, []);
        const view = new GeoFlow({
            locations: legacyNodes,
            flows: sample,
            selectedLocationIds: [],
            mapDrawingControlVisible: false,
            slideName: 'strongest-link',
            onNodeSelectionChange: () => undefined,
        });
        const interactiveLayers = view.getSlideLayers('strongest-link', legacyNodes, sample, []);
        const staticHighlight = staticLayers[staticLayers.length - 1].props.flows as LinkItem[];
        const interactiveHighlight = interactiveLayers[interactiveLayers.length - 1].props.flows as LinkItem[];
        expect(staticHighlight.map((link) => link.id)).toEqual(['bc']);
        expect(interactiveHighlight.map((link) => link.id)).toEqual(['bc']);
    });
});
