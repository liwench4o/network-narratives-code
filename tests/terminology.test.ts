import { describe, expect, it } from 'vitest';
import { createTourSession } from '../src/tour/session';
import { resolveDefinition, unavailableSlideMessage } from '../src/tour/registry';
import { copy, defaultTerminology, formatCaption, noun, plainText } from '../src/tour/terminology';

const terms = { ...defaultTerminology, node: 'city', link: 'flow', network: 'dataset', weight: 'cost' };
const nodes = ['LINK', 'Network Rail', 'Linköping'].map((name, _nid) => ({ id: String(_nid), _nid, name }));
const edges = nodes.map(({ id }, i) => ({ origin: id, dest: nodes[(i + 1) % nodes.length].id, weight: i + 1 }));
const session = createTourSession(nodes, edges, true);
const view = session.view({ kind: 'visible', types: [] });

describe('terminology on cached tour pages', () => {
    it('uses the requested forms without changing the page or replacing the results again', () => {
        const definition = resolveDefinition('node-number')!;
        const page = definition.evaluate(view);
        expect(formatCaption(page, terms)).toBe('This dataset contains 3 cities.');
        expect(formatCaption(page, { ...terms, node: 'person' })).toBe('This dataset contains 3 people.');
        expect(formatCaption(page, { ...terms, node: 'site(s)' })).toBe('This dataset contains 3 site(s).');
        expect(formatCaption(page, { ...terms, node: '  ', network: '' })).toBe(page.caption);
        expect(formatCaption(page, { ...terms, node: 'link', plurals: { node: 'link groups' } })).toBe(
            'This dataset contains 3 link groups.',
        );
        expect(definition.evaluate(view)).toBe(page);
        expect(page.caption).toBe('This network contains 3 nodes.');
    });

    it('protects names and keeps scope notes in rankings', () => {
        const page = resolveDefinition('highest-closeness-centrality')!.evaluate(view);
        expect(formatCaption(page, terms)).toMatch(/^LINK .*3 cities.*reachable cities.*directed flows/);
        const filtered = createTourSession(
            nodes,
            edges.map((e) => ({ ...e, type: e.origin === '0' ? 'other' : 'sample' })),
            true,
        ).view({ kind: 'visible', types: ['sample'] });
        expect(formatCaption(resolveDefinition('node-number')!.evaluate(filtered), terms)).toBe(
            'This dataset contains 3 cities. These results use the current filters.',
        );
        const ranked = resolveDefinition('most-connected-node')!.evaluate(view);
        expect(formatCaption(ranked, terms)).toMatch(/^LINK .*connected city.*2 flows.*3 cities/);
        expect(formatCaption({ caption: unavailableSlideMessage('link-weight-outlier-top') }, terms)).toContain(
            '“link-weight-outlier-top”',
        );
    });

    it('keeps unavailable slide IDs separate from the explanation', () => {
        expect(unavailableSlideMessage('link-weight-outlier-top', terms)).toBe(
            'Slide “link-weight-outlier-top” is unavailable. The upper flow-cost outlier rule is not implemented.',
        );
        expect(unavailableSlideMessage('node-unknown', terms)).toContain('“node-unknown”');
    });

    it('selects the indefinite article for ordinary English nouns only in the authored text', () => {
        const subject = copy`A link from a node to itself counts twice. ${'A link'}`;
        expect(plainText(subject, { ...terms, node: 'actor', link: 'event' })).toBe(
            'An event from an actor to itself counts twice. A link',
        );
        expect(plainText(subject, { ...terms, node: 'user', link: 'connection' })).toBe(
            'A connection from a user to itself counts twice. A link',
        );
    });

    it('recognizes whole nouns in authored text and keeps interpolated data opaque', () => {
        const label = 'Network Rail LINK $& {node}';
        const fragment = copy`Network, networks, Nodes, links, weighted and hyperlink. ${label}`;
        expect(plainText(fragment, terms)).toBe('Dataset, datasets, Cities, flows, weighted and hyperlink. ' + label);
        expect(plainText(copy`${noun('node', 1)} · ${noun('node', 0)}`, terms)).toBe('city · cities');
        expect(plainText(copy`Nodes`, { ...terms, node: 'station', plurals: { node: '  ' } })).toBe('Stations');
    });
});
