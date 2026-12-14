import { describe, expect, it, vi } from 'vitest';
import egoTour from '../assets/walkthroughs/ego-network-analysis.json';
import type { LinkItem, NodeItem, Walkthrough } from '../src/interfaces';
import type { NetworkIds } from '../src/tour/adapters/network/ids';
import { marieApp } from './helpers/marie-app';

const slides = egoTour.children.flatMap((section) => section.children.map((slide) => slide.name));

async function egoViewer() {
    const { app, load } = marieApp();
    const { state, renderer } = await load(egoTour as Walkthrough);
    app.state.selectedWalkthrough = egoTour.name;
    const nodes: NodeItem[] = app.state.nodeData;
    const links: LinkItem[] = app.state.linkData;
    const ids: NetworkIds = app.networkIds;
    const center = nodes.find((node) => node.name === 'Marie Boucher')!;
    const selection = vi.spyOn(renderer, 'setSelection');
    function show(slide: string, nodeIds: string[]) {
        app.getCurrentSlideName = () => slide;
        app.state.tourSelection = { kind: 'one-node', nodeIds };
        app.state.selectionSnapshot.latestNodeIds = nodeIds;
        app.vistorianHighlightNodeIds = nodeIds;
        app.applyVisualizationIfNeeded();
    }
    return { app, state, ids, selection, center, links, show };
}

it('explains a filtered-out neighborhood on the main page without offering a nonexistent ranking', async () => {
    const { app, show, state } = await egoViewer();
    const slide = 'most-connected-node-neighbor';
    // Jacques has two Commerce events and one Travail event, but none in Famille.
    app.handleVistorianLinkTypeFilterChange(['Famille']);
    show(slide, ['1']);
    expect(app.selectCurrentPage()).toMatchObject({
        kind: 'ready',
        caption: expect.stringMatching(/Jacques Yvon.*no direct neighbors.*filters/i),
    });
    expect(state.tourEmphasis.nodes.map((node) => node.id)).toEqual(['marie-node-1']);
    expect(state.tourFocus.links).toEqual([]);
    expect(app.currentExtensionEligibility()(slide)).toBe(false);
    expect(app.currentExtensionEligibility()(slide + '-2')).toBe(false);

    app.handleVistorianLinkTypeFilterChange([]);
    show(slide, ['1']);
    expect(app.currentExtensionEligibility()(slide)).toBe(true);
    expect(app.selectCurrentPage().caption).toContain('Hubert Antheaume');
    expect(state.tourEmphasis.nodes.map((node) => node.id)).toEqual(['marie-node-0']);
});

describe('Ego-network slides without a selected node', () => {
    it.each(slides)('%s shows the plain network after the selection is reset', async (slide) => {
        const { center, show, state, selection } = await egoViewer();
        for (const selectedIds of [[], ['999999']]) {
            show('neighboring-node-node', [center.id]);
            expect(state.tourFocusActive).toBe(true);
            expect(() => show(slide, selectedIds)).not.toThrow();
            expect(state.tourFocusActive).toBe(false);
            expect(state.tourFocus).toEqual({ nodes: [], links: [] });
            expect(state.tourEmphasis).toEqual({ nodes: [], links: [] });
            expect(selection).not.toHaveBeenCalled();
        }
    });

    it('still highlights the selected node and its links once a node is picked again', async () => {
        const { state, ids, center, links, show, selection } = await egoViewer();
        show('neighboring-node-node', []);
        show('neighboring-node-node', [center.id]);
        expect(selection).not.toHaveBeenCalled();
        expect(state.tourEmphasis.nodes.map((node) => ids.nodes.externalToInternal.get(String(node.id)))).toEqual([
            center.id,
        ]);
        const incident = links.filter((link) => link.origin === center.id || link.dest === center.id);
        expect(state.tourFocus.links.map((link) => ids.edges.externalToInternal.get(String(link.id)))).toEqual(
            incident.map((link) => link.id),
        );
    });
});
