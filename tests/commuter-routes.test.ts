import { describe, expect, it } from 'vitest';
import { registeredCaption } from './helpers/caption';
import type { TourSelection } from '../src/interfaces';
import { flows as links, locations as nodes } from './helpers/commuters';
import { pairFocus } from '../src/tour/comparison-focus';
import { standaloneView } from '../src/tour/resolve-page';

const amsterdam = '0363',
    groningen = '0014',
    bedum = '0005';

const pairView = standaloneView(nodes, links, true);
function pair(a: string, b: string): Extract<TourSelection, { kind: 'two-nodes' }> {
    return { kind: 'two-nodes', nodeIds: [a, b] };
}
function caption(selection: TourSelection, slide: string, tourName = 'two-nodes-comparison') {
    return registeredCaption(slide, nodes, links, {
        selection,
        tourName,
        directed: true,
        hasGeography: true,
        hasMeaningfulLinkWeights: true,
    });
}
describe('Netherlands Commuters pair and route evidence', () => {
    it('names the same three alternatives as the selected map routes', () => {
        const selection = pair(amsterdam, groningen);
        expect(caption(selection, 'direct-connection')).toContain('Its weight is 400.');
        expect(caption(selection, 'common-neighbors')).toContain('share 51 neighbors');
        expect(caption(selection, 'node-a-degree')).toContain('416 links');
        expect(caption(selection, 'node-b-degree')).toContain(
            'Groningen ranks 16th in the network with 149 links, compared with 416 for Amsterdam',
        );
        for (const [index, name] of ['Meppel', 'Deventer', 'Noordoostpolder'].entries()) {
            const slide = 'alternative-path-' + (index + 1);
            const focus = pairFocus(slide, pairView, selection.nodeIds);
            expect(nodes.find((n) => n.id === focus.nodeIds[1])?.name).toBe(name);
            const text = caption(selection, slide, 'possible-paths-between-two-nodes');
            expect(text).toContain('through ' + name + ' uses 2 links, 1 more than the shortest path');
            expect(text).toContain('Each link has a weight of 100, for a total of 200.');
            expect(text.includes('More about')).toBe(index === 0);
        }
    });

    it('uses direction for the representative route and every equal-hop shortest path', () => {
        const forward = pair(amsterdam, bedum);
        expect(caption(forward, 'shortest-path-summary')).toContain('Its total weight is 900.');
        expect(caption(forward, 'shortest-path-minimum-weight')).toContain(
            'The link from Amsterdam to Groningen has the lowest weight on this path (400).',
        );
        const reverse = pair(bedum, amsterdam);
        expect(caption(reverse, 'shortest-path-summary')).toContain(
            'Each link has a weight of 100, for a total of 200.',
        );
        expect(caption(reverse, 'shortest-path-count')).toContain(
            '5 shortest paths from Bedum to Amsterdam. Each uses 2 links.',
        );
        expect(pairFocus('shortest-path-count', pairView, reverse.nodeIds).linkIds).toHaveLength(10);
        expect(pairFocus('shortest-path-summary', pairView, reverse.nodeIds).linkIds).toHaveLength(2);
    });

    it('compares the mean of the two actual steps with the whole network', () => {
        const selection: TourSelection = { kind: 'path', nodeIds: [amsterdam, groningen, bedum] };
        const text = caption(selection, 'path-average-weight-comparison', 'follow-a-path');
        expect(caption(selection, 'path-node-b-degree', 'follow-a-path')).toContain('149 links across the network');
        expect(text).toContain('450.00 on this path and 389.75 across the network');
        expect(text).toContain('15.46% higher');
    });
});
