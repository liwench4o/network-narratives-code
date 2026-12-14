import React from 'react';
import type FlowMapLayer from '@flowmap.gl/core';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import TourFocusLegend from '../src/components/TourFocusLegend';
import { staticMapLayers } from './helpers/tour-map';
import type { LinkItem, NodeItem, TourSelection } from '../src/interfaces';
import { getPathSlideHighlights, PATH_COLORS } from '../src/path-slide-focus';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import { TOUR_PALETTE } from '../src/tour-palette';
import { pairFocus } from '../src/tour/comparison-focus';
import { endpointShades, TOUR_FOCUS_COLORS as colors } from '../src/tour/focus';

const nodes: NodeItem[] = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => ({
    id,
    _nid,
    name: id.toUpperCase(),
    lon: _nid,
    lat: _nid,
}));
const links: LinkItem[] = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 2 },
    { id: 'cd', origin: 'c', dest: 'd', weight: 3 },
    { id: 'de', origin: 'd', dest: 'e', weight: 4 },
    { id: 'ea', origin: 'e', dest: 'a', weight: 5 },
];
const groups: TourSelection = { kind: 'two-subgraphs', groups: { a: ['a', 'b'], b: ['c', 'd'] } };

const geoView = (selectedLocationIds: string[] = []) =>
    new GeoFlow({
        locations: nodes,
        flows: links,
        selectedLocationIds,
        mapDrawingControlVisible: false,
        slideName: '',
        onNodeSelectionChange: () => undefined,
    });

describe('subgraph comparison is drawn as a two-class classification', () => {
    it.each(['number-of-nodes-a', 'most-connected-node-b', 'inter-subgraph-link-number'])(
        'keeps A steel, B plum and every other node slate gray on %s',
        (slide) => {
            for (const layers of [
                geoView().getSlideLayers(slide, nodes, links, [], groups, true),
                staticMapLayers(slide, nodes, links, [], groups, true),
            ]) {
                const a = layers.find((layer) => layer.props.id.endsWith('subgraph-a-layer'));
                const b = layers.find((layer) => layer.props.id.endsWith('subgraph-b-layer'));
                const context = layers.find((layer) => layer.props.id.endsWith('semantic-background-nodes-layer'));
                expect(a?.props.colors.locationCircles.inner).toBe(colors.subgraphA);
                expect(b?.props.colors.locationCircles.inner).toBe(colors.subgraphB);
                expect(a?.props.opacity).toBe(1);
                expect(b?.props.opacity).toBe(1);
                expect(context?.props.colors.locationCircles.inner).toBe(colors.background);
                expect(context?.props.locations).toEqual(nodes);
                expect(context?.props.flows).toEqual([]);
            }
        },
    );

    it('uses the same classes in the node-link view, with slate gray context in the template', () => {
        const view = standaloneView(nodes, links, false);
        const page = resolveDefinition('number-of-nodes-a')!.evaluate(view, { ids: [], groups: groups.groups });
        const focus = page.scene.paint!;
        expect(focus.nodeColors).toMatchObject({
            a: colors.subgraphA,
            b: colors.subgraphA,
            c: colors.subgraphB,
            d: colors.subgraphB,
        });
        expect(focus.nodeColors?.e).toBeUndefined();
        expect(focus.nodeOpacities).toMatchObject({ a: 1, b: 1, c: 1, d: 1 });
        const template = readFileSync('public/vistorian2/templates/nodelink.json', 'utf8');
        expect(template).not.toContain('#94a3b8');
        expect(template.match(new RegExp(`"value": "${colors.background}"`, 'g'))).toHaveLength(1);
        expect(template.match(new RegExp(`"value": "${colors.backgroundLink}"`, 'g'))).toHaveLength(1);
        // Highlighted nodes get a white ring rather than a dark outline.
        expect(template).not.toContain('#111827');
    });
});

describe('color meaning is consistent across the newer tours', () => {
    it("draws a node's degree, ranking and in/out links in shades of that node's own color", () => {
        const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['a', 'c'] };
        const view = standaloneView(nodes, links, true);
        const degree = pairFocus('node-b-degree', view, pair.nodeIds);
        expect(degree.nodeColors).toMatchObject({
            b: colors.subgraphBLight,
            d: colors.subgraphBLight,
            c: colors.subgraphB,
        });
        expect(Object.values(degree.linkColors ?? {})).toEqual([colors.subgraphB, colors.subgraphB]);
        const ranking = pairFocus('node-a-ranking', view, pair.nodeIds);
        expect(ranking.linkIds).toEqual(['ab', 'ea']);
        expect(ranking.emphasizedNodeIds).toEqual(['a']);
        const balance = pairFocus('node-a-in-out-balance', view, pair.nodeIds);
        const shades = endpointShades(0);
        expect(balance.linkColors).toEqual({ ab: shades.light, ea: shades.node });
    });

    it("keeps sand for what two selections share, not for a path node's neighbors", () => {
        const route = ['a', 'b', 'c'];
        const pathLinks = links.slice(0, 2);
        const [neighbors] = getPathSlideHighlights('path-node-b-degree', route, pathLinks, links);
        expect(neighbors.color).toBe(PATH_COLORS.neighbors);
        expect(PATH_COLORS.neighbors).not.toBe(colors.commonNeighbor);
        expect(Object.values(colors)).not.toContain('#0f766e');
    });

    it('labels the degree key relative to the active node', () => {
        const page = resolveDefinition('node-b-degree')!.evaluate(standaloneView(nodes, links, false), {
            tourName: 'two-nodes-comparison',
            ids: ['a', 'c'],
        });
        const markup = renderToStaticMarkup(React.createElement(TourFocusLegend, { entries: page.scene.legend ?? [] }));
        expect(markup).toContain('Links of B');
        expect(markup).toContain('Neighbors of B');
        expect(markup).toContain(colors.subgraphBLight);
    });
});

describe('picked nodes before a tour starts', () => {
    const overlays = (ids: string[]): FlowMapLayer[] => geoView(ids).render().props.children[0].props.layers.slice(1);
    const markers = (ids: string[]) => overlays(ids).filter((layer) => !layer.props.id.endsWith('-links-layer'));

    const solid = (ids: string[]) => markers(ids).filter((layer) => !layer.props.id.endsWith('-halo'));

    it('previews a picked pair as A and B in click order', () => {
        const [a, b] = solid(['d', 'b']);
        expect(a.props.locations.map((node: NodeItem) => node.id)).toEqual(['d']);
        expect(a.props.colors.locationCircles.inner).toBe(colors.subgraphA);
        expect(b.props.locations.map((node: NodeItem) => node.id)).toEqual(['b']);
        expect(b.props.colors.locationCircles.inner).toBe(colors.subgraphB);
        expect(a.props.pickable).toBe(false);
    });

    it('sets each picked node on a halo in the tint of its own color', () => {
        const [halo, marker] = markers(['d']);
        expect(halo.props.id).toBe(`${marker.props.id}-halo`);
        expect(marker.props.colors.locationCircles.inner).toBe(TOUR_PALETTE.primary);
        expect(halo.props.colors.locationCircles.inner).toBe(TOUR_PALETTE.primaryTint);
        expect(halo.props.maxLocationCircleSize).toBeGreaterThan(marker.props.maxLocationCircleSize);
        const [, , bHalo] = markers(['d', 'b']);
        expect(bHalo.props.colors.locationCircles.inner).toBe(TOUR_PALETTE.secondaryTint);
    });

    const pickedLinks = (ids: string[]) => overlays(ids).filter((layer) => layer.props.id.endsWith('-links-layer'));

    it("draws each picked node's links in its own tour color, with neighbors in the light shade", () => {
        const [a, b] = pickedLinks(['a', 'c']);
        expect(a.props.flows.map((link: LinkItem) => link.id)).toEqual(['ab', 'ea']);
        expect(a.props.colors.flows.scheme[1]).toBe(colors.subgraphA);
        expect(a.props.colors.locationCircles.inner).toBe(colors.subgraphALight);
        expect(b.props.flows.map((link: LinkItem) => link.id)).toEqual(['bc', 'cd']);
        expect(b.props.colors.flows.scheme[1]).toBe(colors.subgraphB);
        expect(b.props.colors.locationCircles.inner).toBe(colors.subgraphBLight);
        expect(a.props.pickable).toBe(false);
    });

    it('draws only the links inside a lasso group, and nothing when everything is selected', () => {
        const [group] = pickedLinks(['a', 'b', 'c']);
        expect(group.props.flows.map((link: LinkItem) => link.id)).toEqual(['ab', 'bc']);
        expect(group.props.colors.flows.scheme[1]).toBe(colors.subgraphA);
        expect(pickedLinks(nodes.map((node) => node.id))).toEqual([]);
    });

    it('marks a single pick or a lasso group, and nothing when everything is selected', () => {
        expect(solid(['c'])[0].props.locations.map((node: NodeItem) => node.id)).toEqual(['c']);
        expect(solid(['c'])[0].props.colors.locationCircles.inner).toBe(colors.subgraphA);
        expect(solid(['a', 'b', 'c'])[0].props.locations).toHaveLength(3);
        expect(markers(nodes.map((node) => node.id))).toEqual([]);
        expect(markers([])).toEqual([]);
    });
});
