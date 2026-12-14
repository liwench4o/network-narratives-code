import { hsl } from 'd3-color';
import { schemeCategory10 } from 'd3-scale-chromatic';

const palettes = new WeakMap<readonly string[], ReadonlyMap<string, string>>();

/** Both views follow the map's full partition order, even on a single-cluster slide. */
export function clusterPalette(order: readonly string[]): ReadonlyMap<string, string> {
    const cached = palettes.get(order);
    if (cached) return cached;
    const palette = new Map<string, string>();
    order.forEach((group, index) => {
        // Extend Category10 by the golden angle so larger partitions don't repeat the first colors.
        const extra = index - schemeCategory10.length;
        const color =
            schemeCategory10[index] ?? hsl(173 + extra * 137.508, 0.78, 0.34 + (extra % 3) * 0.07).formatHex();
        palette.set(group, color);
    });
    palettes.set(order, palette);
    return palette;
}
