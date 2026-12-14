import type { LinkItem } from '../interfaces';

type Bar = { _lid: string; weight: number };
const distributions = new WeakMap<readonly LinkItem[], Bar[]>();

/** The dataset dialog always displays the original, unfiltered link weights. */
export function linkDistribution(links: readonly LinkItem[]) {
    const previous = distributions.get(links);
    if (previous) return previous;
    const bars: Bar[] = [];
    for (const { _lid, weight } of links) {
        if (Number.isFinite(weight)) bars.push({ _lid: String(_lid), weight });
    }
    bars.sort((a, b) => a.weight - b.weight);
    distributions.set(links, bars);
    return bars;
}
