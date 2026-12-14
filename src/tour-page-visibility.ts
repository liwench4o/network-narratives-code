import type { LinkItem, NodeItem, Section, Slide, TourSelection, Walkthrough } from './interfaces';
import { copy, slideTitleFields } from './tour/terminology';
import { addedFrom } from './tour/bookmarks';
import { temporalEligible } from './tour/families/temporal';
import { pairEligible } from './tour/families/pair';
import { groupEligible } from './tour/families/groups';
import { standaloneSession } from './tour/resolve-page';
import type { GraphView } from './tour/graph-view';
import { eventRateTitles } from './tour/density';
import { routeEligible } from './tour/route-page';
import type { TemporalSummary } from './temporal-metrics';
import type { DatasetCapabilities } from './tour-capabilities';
import { filterSlidesByCapabilities, filterWalkthroughByCapabilities } from './walkthrough-util';

type PageContext = {
    selection: TourSelection;
    capabilities: DatasetCapabilities;
    temporal?: TemporalSummary;
} & ({ view: GraphView } | { view?: undefined; nodes: NodeItem[]; links: LinkItem[] });

/** Selection-specific gates apply to both main facts and any detours restored after a change. */
function pageEligibility(name: string, context: PageContext, graph: GraphView | undefined) {
    const { selection, capabilities } = context;
    if (name === 'temporal-network-exploration')
        return (id: string) => temporalEligible(graph?.history ?? context.temporal, id);
    if (!graph) return () => true;
    const query = {
        tourName: name,
        hasMeaningfulLinkWeights: capabilities.hasMeaningfulLinkWeights,
        ids: selection.kind === 'two-subgraphs' ? [] : selection.nodeIds,
        groups: selection.kind === 'two-subgraphs' ? selection.groups : undefined,
    };
    switch (selection.kind) {
        case 'two-nodes':
            return (id: string) => pairEligible(id, graph, query);
        case 'two-subgraphs':
            return (id: string) => groupEligible(id, graph, query);
        case 'path':
            return (id: string) => routeEligible(id, graph, query);
        default:
            return () => true;
    }
}

/** Reuse the first stop's structural templates for every station. The last stop has no outgoing leg. */
function stations(section: Section, ids: string[], graph: GraphView): Slide[] {
    const templates = section.children.filter((s) => s.name.startsWith('path-node-a-'));
    const label = (id: string) => graph.nodeById.get(id)?.name || id;
    return ids.flatMap((id, index) => {
        const token = ['a', 'b'][index] ?? String(index);
        const name = label(id);
        const next = ids[index + 1];
        return templates
            .filter((page) => next !== undefined || !page.name.endsWith('-next-link'))
            .map((page) => ({
                ...page,
                name: page.name.replace('path-node-a-', 'path-node-' + token + '-'),
                ...slideTitleFields(
                    page.name.endsWith('-degree')
                        ? copy`Stop ${index + 1} · ${name}`
                        : page.name.endsWith('-next-link')
                        ? copy`Next link · ${name} → ${label(next)}`
                        : copy`Outside neighbors of ${name}`,
                ),
            }));
    });
}

const eventTitles: Record<string, string> = {
    ...eventRateTitles,
    'temporal-node-link-number': 'Nodes and recorded events',
};

/** Preserve the first matching entry when an imported outline repeats a name. */
function indexByName<T extends { name: string }>(items: readonly T[]) {
    const index = new Map<string, T>();
    for (const item of items) if (!index.has(item.name)) index.set(item.name, item);
    return index;
}

/** Materialize the working tree from an immutable template before the user's topic filter is applied. */
export function createTourPages(source: Walkthrough, context: PageContext, previous?: Walkthrough) {
    const { capabilities, selection } = context;
    let graph = context.view;
    if (
        !context.view &&
        (selection.kind === 'path' || selection.kind === 'two-nodes' || selection.kind === 'two-subgraphs')
    ) {
        const session = standaloneSession(context.nodes, context.links, capabilities.hasDirectedLinks);
        // An imported draft may still reference nodes from a previous dataset. Reject it before indexing edges.
        if (selection.kind === 'path') {
            const ids = selection.nodeIds;
            if (ids.length < 2 || new Set(ids).size !== ids.length || ids.some((id) => !session.nodeById.has(id)))
                return { walkthrough: { ...source, children: [] }, eligible: () => false };
        }
        graph = session.view({ kind: 'visible', types: [] });
    }
    const temporal = graph?.history ?? context.temporal;
    const eligible = pageEligibility(source.name, context, graph);
    const walkthrough = filterWalkthroughByCapabilities(source, capabilities);
    const previousSections = previous?.name === source.name ? indexByName(previous.children) : undefined;
    const keep = (pages: Slide[], ids?: string[]) =>
        filterSlidesByCapabilities(
            pages.filter((p) => ids?.includes(p.name) && eligible(p.name)),
            capabilities,
        );
    for (const section of walkthrough.children) {
        if (section.name === 'follow-path' && selection.kind === 'path' && graph) {
            section.children = stations(section, selection.nodeIds, graph);
        }
        section.children = section.children.filter((p) => eligible(p.name));
        if (!section.children.length) continue;
        const prior = previousSections?.get(section.name);
        const priorPages = prior && indexByName(prior.children);
        for (const page of section.children) {
            if (temporal?.isEventNetwork && eventTitles[page.name]) page.title = eventTitles[page.name];
            const expanded = priorPages?.get(page.name)?.children;
            if (expanded?.length) {
                const children = keep(expanded, page.moreAbout);
                if (children.length) page.children = children;
            }
        }
        // Main pages removed by a condition must never be restored as section extras.
        if (prior && section.moreAbout?.allow) {
            const additional = keep(prior.children, section.moreAbout.allow);
            section.children.push(...additional);
        }
    }
    walkthrough.children = walkthrough.children.filter((s) => s.children.length > 0);
    return { walkthrough, eligible };
}

/** Saved outlines may predate the insertion marker. Match a child within its section and parent. */
export function pruneExtensions(source: Walkthrough, working: Walkthrough, eligible: (id: string) => boolean) {
    if (source === working) return working;
    let changed = false;
    let originals: Map<string, Section> | undefined;
    const children = working.children.map((section) => {
        const pages: Slide[] = [];
        let originalPages: Map<string, Slide> | undefined;
        for (const page of section.children) {
            if (addedFrom(page) && !eligible(page.name)) {
                changed = true;
                continue;
            }
            if (!page.children?.length) {
                pages.push(page);
                continue;
            }
            originals ??= indexByName(source.children);
            originalPages ??= indexByName(originals.get(section.name)?.children ?? []);
            const original = originalPages.get(page.name);
            const kept = page.children.filter((child) => {
                const declared = !addedFrom(child) && original?.children?.some((item) => item.name === child.name);
                return declared || eligible(child.name);
            });
            if (kept.length !== page.children.length) {
                changed = true;
                pages.push({ ...page, children: kept });
            } else pages.push(page);
        }
        return { ...section, children: pages };
    });
    return changed ? { ...working, children: children.filter((section) => section.children.length) } : working;
}
