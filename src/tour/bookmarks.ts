import type { Section, Slide, Walkthrough } from '../interfaces';
import type { DatasetCapabilities } from '../tour-capabilities';
import { filterSlidesByCapabilities, getWalkthroughSlidePositions } from '../walkthrough-util';

// Session-only navigation data survives working-copy spreads, but never enters exported JSON.
const location = Symbol('bookmark');
const origin = Symbol('addedFrom');
interface Address {
    key: string;
    tour: string;
    title: string;
    revision: number;
    section: string;
    base: string;
    extension?: string;
    addedBase?: Slide;
}
type LocalSlide = Slide & { [location]?: Address; [origin]?: string };

export const bookmarkOf = (slide: LocalSlide) => slide[location];
export const addedFrom = (slide: LocalSlide) => slide[origin];
export const addition = (slide: Slide, from: string): LocalSlide => ({ ...slide, [origin]: from });

function single(slide: Slide) {
    const copy = { ...slide };
    delete copy.children;
    return copy;
}

export function addressOf(
    tour: Walkthrough,
    section: Section,
    base: Slide,
    extension: Slide | undefined,
    customRevision: number,
): Address {
    const revision = tour.name === 'custom' ? customRevision : 0;
    return {
        key: JSON.stringify([tour.name, revision, section.name, base.name, extension?.name]),
        tour: tour.name,
        title: tour.title,
        revision,
        section: section.name,
        base: base.name,
        extension: extension?.name,
        addedBase: addedFrom(base) ? single(base) : undefined,
    };
}

export function toggleBookmark(list: Walkthrough, page: Slide, address: Address): Walkthrough {
    const section = list.children[0];
    const children: LocalSlide[] = section.children.filter((item) => bookmarkOf(item)?.key !== address.key);
    if (children.length === section.children.length) children.push({ ...single(page), [location]: address });
    return { ...list, children: [{ ...section, children }] };
}

/** Only restore an actual More about insertion. A filtered main page must stay filtered. */
export function restoreBookmark(
    working: Walkthrough,
    saved: Slide,
    address: Address,
    capabilities: DatasetCapabilities,
    eligible: (id: string) => boolean,
): Walkthrough | undefined {
    const section = working.children.find((s) => s.name === address.section);
    if (!section) return;
    const insert = (page: Slide, items: Slide[]) => {
        if (!addedFrom(page)) return;
        const copy = filterSlidesByCapabilities([page], capabilities)[0];
        if (copy) items.push(copy);
        return copy;
    };
    const base =
        section.children.find((p) => p.name === address.base) ??
        (address.addedBase && insert(address.addedBase, section.children));
    if (!base || (addedFrom(base) && !eligible(base.name))) return;
    if (address.extension) {
        const page = base.children?.find((p) => p.name === address.extension) ?? insert(saved, (base.children ??= []));
        if (!page || !eligible(page.name)) return;
    }
    return working;
}

export function bookmarkIndex(tour: Walkthrough, address: Address) {
    return getWalkthroughSlidePositions(tour).findIndex(({ sectionIndex, slideIndex, extensionIndex, slide }) => {
        const section = tour.children[sectionIndex];
        return (
            section.name === address.section &&
            section.children[slideIndex].name === address.base &&
            (address.extension ? extensionIndex >= 0 && slide.name === address.extension : extensionIndex < 0)
        );
    });
}
