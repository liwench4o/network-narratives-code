import type { LinkItem } from '../interfaces';
import { scopedEdges } from '../tour/scope';

/** Legacy timestamps omit the zone. Their calendar dates are the UTC dates of the source events. */
export function parseVistorianEventTime(value: string | number | Date): Date {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
        return new Date(value.replace(' ', 'T') + 'Z');
    }
    return new Date(value);
}

/** Restore the event-to-time index after DynamicGraph has created its time and link objects. */
export function restoreVistorianEventTimes<Id extends number | string>(graph: {
    timeArrays: { label: string[]; momentTime: Date[]; unixTime: number[]; links: Id[][] };
    linkArrays: { id: Id[]; presence: number[][] };
}): void {
    const { timeArrays, linkArrays } = graph;
    timeArrays.momentTime = timeArrays.label.map(parseVistorianEventTime);
    timeArrays.unixTime = timeArrays.momentTime.map((date) => date.getTime());
    // The legacy reverse index uses positions in a compacted weight array. The
    // presence list retains the actual time identifiers, including repeated weights.
    timeArrays.links = timeArrays.label.map(() => []);
    linkArrays.presence.forEach((times, index) => {
        // Ignore references outside the imported timeline. They have no date to associate with the event.
        new Set(times).forEach((timeId) => timeArrays.links[timeId]?.push(linkArrays.id[index]));
    });
}

/** Standalone callers use the same window semantics as an interactive tour. */
export function filterLinksByTimeRange(links: LinkItem[], range?: readonly [number, number]): LinkItem[] {
    return scopedEdges(links, { kind: 'visible', types: [], range });
}
