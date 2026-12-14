import type { LinkItem, NodeItem, Section, Slide, Walkthrough } from './interfaces';
import { getPairAnalysis } from './path-metrics';
import { pairDetailEligible } from './tour/families/pair';
import { createSectionIndex, sectionKey } from './section-similarity';
import type { DatasetCapabilities } from './tour-capabilities';
import { filterSlidesByCapabilities } from './walkthrough-util';

interface MoreAboutRequest {
    /** All pages in the working copy, including those hidden by topic filters. */
    walkthrough: Walkthrough;
    /** Before filtering or expansion, for imported tours outside the catalog. */
    source?: Walkthrough;
    section: Section;
    slide: Slide;
    /** Omit for all topics. An empty array selects nothing. */
    topics?: readonly string[];
    capabilities: DatasetCapabilities;
    eligible?: (id: string) => boolean;
}

export function pairEligibility(nodes: NodeItem[], links: LinkItem[], [a, b]: readonly string[], directed: boolean) {
    const analysis = getPairAnalysis(nodes, links, a, b, directed);
    return (id: string) => pairDetailEligible(id, analysis);
}

export function createMoreAbout(tours: readonly Walkthrough[], library: readonly Slide[], limit: number) {
    const index = createSectionIndex(tours);
    const facts = new Map(library.map((f) => [f.name, f]));
    const original = new Map(
        tours.flatMap((t) =>
            t.children.map((section) => [sectionKey(t.name, section.name), { tour: t, section }] as const),
        ),
    );
    const legacy = new Map<string, string[]>();
    for (const fact of library) {
        if (fact.extension) {
            const ids = legacy.get(fact.extension) ?? [];
            ids.push(fact.name);
            legacy.set(fact.extension, ids);
        }
    }

    type Outline = Omit<MoreAboutRequest, 'slide' | 'section'>;

    function prepare({ walkthrough, topics, capabilities, eligible }: Outline) {
        // The caption controls and outline share this work only for the current render.
        const checked = new Map<string, boolean>();
        function allowed(id: string) {
            if (!eligible) return true;
            if (!checked.has(id)) checked.set(id, eligible(id));
            return checked.get(id)!;
        }
        const used = new Set<string>();
        const reserved = new Set<string>();
        function collect(page: Slide) {
            used.add(page.name);
            for (const id of page.moreAbout ?? []) reserved.add(id);
            page.children?.forEach(collect);
        }
        for (const s of walkthrough.children) s.children.forEach(collect);

        const matches = (page: Slide) => !topics || page.topic.some((t) => topics.includes(t));
        const visible = (page: Slide) => filterSlidesByCapabilities([page], capabilities)[0];
        function adjacentTo(slide: Slide) {
            const refs = slide.moreAbout ?? (slide.extensible ? legacy.get(slide.name) : undefined);
            const adjacent: Slide[] = [];
            for (const id of new Set(refs)) {
                const fact = facts.get(id);
                if (!fact || used.has(id) || fact.scope !== slide.scope) continue;
                const page = visible(fact);
                if (!page || !matches(page)) continue;
                if (!allowed(id)) continue;
                adjacent.push(page);
            }

            return adjacent;
        }
        return { used, reserved, matches, visible, adjacentTo, allowed };
    }

    function expandableSlides(request: Outline, { adjacentTo } = prepare(request)) {
        const ids = new Set<string>();
        for (const section of request.walkthrough.children) {
            for (const page of section.children) {
                if (adjacentTo(page).length) ids.add(page.name);
            }
        }
        return ids;
    }

    function recommend(request: MoreAboutRequest, prepared = prepare(request)) {
        const { walkthrough, source, section, slide } = request;
        const { used, reserved, matches, visible, adjacentTo, allowed } = prepared;
        const adjacent = adjacentTo(slide);
        const key = sectionKey(walkthrough.name, section.name);
        const query =
            original.get(key)?.section ?? (source ?? walkthrough).children.find((s) => s.name === section.name);
        const rule = section.moreAbout;
        const result: Slide[] = [];
        if (!query || rule?.sources?.length === 0) return { slide: adjacent, section: result };
        const scopes = new Set(query.children.map((s) => s.scope));
        const tags = new Set(query.children.flatMap((s) => s.topic));
        // Imported sections can query the catalog but never become donors for other tours.
        const corpus = original.has(key)
            ? index
            : createSectionIndex([...tours, { ...walkthrough, children: [query] }]);
        const pool = new Map<string, Slide>();
        // Keep only the best eligible score band per click by default. An explicit
        // source list may span bands (e.g. A and B have separate source sections).
        let best: number | undefined;
        for (const donor of corpus.rank(key)) {
            const origin = original.get(donor.key)!.tour;
            if (origin.name === walkthrough.name) continue;
            if (rule?.sources) {
                if (!rule.sources.includes(donor.key)) continue;
            } else {
                if (walkthrough.walkthroughType === 'custom') {
                    if (origin.walkthroughType === 'temporal' && !tags.has('temporal')) continue;
                } else if (origin.walkthroughType !== walkthrough.walkthroughType) continue;
                if (best !== undefined && best - donor.score > 1e-12 && !rule?.groups?.length) break;
            }
            for (const page of donor.section.children) {
                const id = page.name;
                const fact = facts.get(id);
                if (
                    !fact ||
                    fact.extension !== null ||
                    page.extension !== null ||
                    pool.has(id) ||
                    used.has(id) ||
                    reserved.has(id)
                )
                    continue;
                if (rule?.exclude?.includes(id) || (rule?.allow && !rule.allow.includes(id))) continue;
                if (!scopes.has(page.scope) || !scopes.has(fact.scope) || !page.topic.some((t) => tags.has(t)))
                    continue;
                const candidate = visible(page);
                if (!candidate || !matches(candidate) || !visible(fact) || !allowed(id)) continue;
                best ??= donor.score;
                pool.set(id, candidate);
            }
        }
        // A group can span two donors. Never return only one half of a comparison.
        const chosen = new Set<string>();
        for (const id of pool.keys()) {
            const group = rule?.groups?.find((g) => g.includes(id)) ?? [id];
            if (group.length + result.length > limit || !group.every((x) => pool.has(x) && !chosen.has(x))) continue;
            for (const member of group) {
                result.push({ ...pool.get(member)! });
                chosen.add(member);
            }
            if (result.length >= limit) break;
        }
        return { slide: adjacent, section: result };
    }

    function forOutline(request: Outline) {
        const prepared = prepare(request);
        return {
            candidates: (section: Section, slide: Slide) => recommend({ ...request, section, slide }, prepared),
            expandableSlides: () => expandableSlides(request, prepared),
        };
    }

    return Object.assign(recommend, { expandableSlides, forOutline });
}
