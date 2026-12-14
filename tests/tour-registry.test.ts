import { expect, it } from 'vitest';
import library from '../assets/walkthroughs/library.json';
import { createTourSession } from '../src/tour/session';
import { tourCatalog } from '../src/tour-catalog';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { createRegistry, resolveDefinition, unavailableSlideMessage, type RegisteredSlide } from '../src/tour/registry';
import { filterSlidesByCapabilities } from '../src/walkthrough-util';

const main = tourCatalog.flatMap((tour) => tour.children.flatMap((section) => section.children));
const catalog = library.children[0].children;
const focus = { geo: 'focus', network: 'focus' } as const;
// Independent of production registration so removing an entry cannot silently fall back to a legacy case.
const overviewIds = new Set([
    'node-cluster',
    'node-number',
    'link-number',
    'network-density',
    'average-degree-centrality',
    'total-link-weight',
    'average-link-weight',
]);
const geographic = new Set(['geographic-position', 'node-geography', 'farthest-node-neighbor']);
const gaps = new Set([
    'link-weight-outlier-top',
    'link-weight-outlier-bottom',
    'link-sum-outlier-top',
    'link-sum-outlier-bottom',
    'neighboring-link-weight-proportion-neighbor',
]);
function expectedSupport(name: string, scope: string): RegisteredSlide['support'] | undefined {
    if (name.startsWith('temporal-'))
        return { geo: 'overview', network: name.startsWith('temporal-most-connected-node-') ? 'focus' : 'overview' };
    if (!['overall', 'node', 'nodes', 'region', 'two-nodes', 'two-subgraphs', 'path'].includes(scope) || gaps.has(name))
        return undefined;
    if (geographic.has(name))
        return { geo: name === 'geographic-position' ? 'overview' : 'focus', network: 'unsupported' };
    if (overviewIds.has(name)) return { geo: 'overview', network: 'overview' };
    return focus;
}

function checkDefinition(
    id: string,
    expected: RegisteredSlide['support'],
    entry?: Pick<RegisteredSlide, 'id' | 'support'> & { evaluate?: unknown; eligible?: unknown },
) {
    expect(entry?.id, id).toBe(id);
    expect(entry?.support, id).toEqual(expected);
    expect(typeof entry?.evaluate, id).toBe('function');
    expect(typeof entry?.eligible, id).toBe('function');
}

it('preserves every template position and distinct library ID', () => {
    expect(tourCatalog).toHaveLength(10);
    expect(main).toHaveLength(105);
    expect(new Set(main.map((slide) => slide.name)).size).toBe(98);
    expect(catalog).toHaveLength(171);
    expect(new Set(catalog.map((slide) => slide.name)).size).toBe(171);
    expect(resolveDefinition('missing-slide')).toBeUndefined();
});

it('rejects duplicate registrations with their slide ID', () => {
    const slide = { id: 'duplicate-slide', support: focus };
    expect(() => createRegistry([slide, { ...slide }])).toThrow(slide.id);
});

it('uses exact entries before resolving template and numeric path stops', () => {
    const exact = { id: 'path-node-a-degree', support: focus, index: -1 };
    const resolve = createRegistry([exact], (id, step) => ({ id, support: focus, index: step.index }));
    expect(resolve(exact.id)).toBe(exact);
    expect(resolve('path-node-b-degree')?.index).toBe(1);
    expect(resolve('path-node-2-next-link')?.index).toBe(2);
    expect(resolve('path-node-2-invalid')).toBeUndefined();
});

it('requires an executable definition with the promised support on both views', () => {
    const id = 'highest-closeness-centrality';
    const missing = createRegistry([]);
    expect(() => checkDefinition(id, focus, missing(id))).toThrow(id);
    const wrong = { id, support: { geo: 'focus', network: 'overview' }, evaluate: () => undefined } as const;
    expect(() => checkDefinition(id, focus, wrong)).toThrow(id);
    expect(() => checkDefinition(id, focus, { id, support: focus })).toThrow(id);
    checkDefinition(id, focus, resolveDefinition(id));
});

it('executes every registered position on a tied cycle', () => {
    const nodes = ['2', '10', '30'].map((id, _nid) => ({ id, name: 'Name ' + id, _nid }));
    const edges = nodes.map(({ id }, i) => ({ origin: id, dest: nodes[(i + 1) % 3].id, weight: 1 }));
    const view = createTourSession(nodes, edges, true).view({ kind: 'visible', types: [] });
    for (const [suffix, winner] of [
        ['', '10'],
        ['-2', '2'],
        ['-3', '30'],
    ]) {
        const entry = resolveDefinition('highest-closeness-centrality' + suffix)!;
        expect(entry.eligible(view)).toBe(true);
        const page = entry.evaluate(view);
        expect(page.kind).toBe('ready');
        expect(page.caption).toContain('Name ' + winner + ' has');
        expect(page.scene.emphasis.nodes).toEqual([winner]);
    }
});

it('checks both adapters for each library ID and tracks missing Network branches separately from geography', () => {
    const mainIds = new Set(main.map((slide) => slide.name));
    const unsupported: string[] = [];
    const networkGaps: string[] = [];
    for (const { name, scope } of catalog) {
        const registered = resolveDefinition(name);
        const expected = expectedSupport(name, scope);
        if (expected) {
            checkDefinition(name, expected, registered);
            if (registered!.support.network === 'unsupported') networkGaps.push(name);
            continue;
        }
        expect(registered, name).toBeUndefined();
        expect(gaps.has(name), name).toBe(true);
        expect(mainIds.has(name), name).toBe(false);
        unsupported.push(name);
    }

    // Library only. None of these five has a caption, map implementation or Network implementation.
    expect(new Set(unsupported)).toEqual(gaps);
    expect(new Set(networkGaps)).toEqual(geographic);

    const ids = ['a', 'b', 'c', 'd'];
    const caps = analyzeDatasetCapabilities(
        { directed: true },
        ids.map((id, _nid) => ({ id, name: id, _nid })),
        ids.map((origin, i) => ({ origin, dest: ids[(i + 1) % ids.length], weight: i + 1 })),
    );
    const visible = filterSlidesByCapabilities(main, caps);
    expect(visible).toHaveLength(89);
    expect(visible.filter(({ name }) => networkGaps.includes(name))).toEqual([]);
});

it('uses display positions for tied ranking extensions', () => {
    const extensions = catalog.filter(
        ({ name, scope }) =>
            expectedSupport(name, scope) && !name.startsWith('alternative-path-') && /-[23]$/.test(name),
    );
    for (const { name, title } of extensions) {
        expect(title, name).toContain('position ' + name.slice(-1));
    }
});

it('evaluates all migrated library pages with no coordinates or time', () => {
    const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => ({ id, _nid, name: id.toUpperCase() }));
    const edges = ['ab', 'ab', 'ca', 'bc', 'cd', 'ed', 'de'].map(([origin, dest], i) => ({
        origin,
        dest,
        weight: i + 1,
    }));
    const view = createTourSession(nodes, edges, true).view({ kind: 'visible', types: [] });
    let checked = 0;
    for (const { name, scope } of catalog) {
        const entry = resolveDefinition(name);
        if (!entry) continue;
        checked++;
        const ids =
            scope === 'region'
                ? ['a', 'b', 'c']
                : scope === 'two-nodes'
                ? ['a', 'd']
                : scope === 'path'
                ? ['a', 'b', 'c', 'd']
                : ['b'];
        const groups = scope === 'two-subgraphs' ? { a: ['a', 'b'], b: ['c', 'd'] } : undefined;
        const page = entry.evaluate(view, { ids, groups });
        expect(page.caption.trim(), name).not.toBe('');
        expect(page.caption, name).not.toMatch(/undefined|NaN|Infinity/);
        if (entry.support.network === 'unsupported' || name.startsWith('temporal-'))
            expect(page.kind, name).toBe('unavailable');
        if (page.kind === 'unavailable') expect(page.scene.focus, name).toBe('neutral');
        else if (entry.support.network === 'overview') expect(page.scene.focus, name).toBe('neutral');
        else expect(page.scene.focus, name).not.toBe('neutral');
    }
    expect(checked).toBe(166);
});

it('explains every unsupported library entry and identifies unknown custom pages', () => {
    for (const id of [...gaps, 'custom-missing-page']) {
        expect(resolveDefinition(id)).toBeUndefined();
        const reason = unavailableSlideMessage(id);
        expect(reason).toContain(id);
        expect(reason).toMatch(gaps.has(id) ? /not implemented/i : /unknown/i);
    }
});
