import moment from 'moment';
import {
    getTemporalNodeLabel,
    type TemporalGraphLike,
    type TemporalPeriod,
    type TemporalSummary,
} from '../../temporal-metrics';
import { copy, noun, type Copy } from '../terminology';
import { formatNumber } from './connectivity';

const pluralize = require('pluralize');

function temporalDate(unix: number, summary: TemporalSummary): string {
    const date = moment.utc(unix);
    if (!summary.hasTimeOfDay) return date.format('MMMM D, YYYY');
    const time = unix % 1000 ? 'HH:mm:ss.SSS' : unix % 60_000 ? 'HH:mm:ss' : 'HH:mm';
    return date.format(`${time} [UTC on] MMMM D, YYYY`);
}

function temporalRange(period: TemporalPeriod, summary: TemporalSummary): string {
    const start = temporalDate(period.startUnix, summary);
    return period.startUnix === period.endUnix ? start : `${start} to ${temporalDate(period.endUnix, summary)}`;
}

function periodDates(period: TemporalPeriod, summary: TemporalSummary): string {
    const when = period.observationCount > 1 ? 'From' : summary.hasTimeOfDay ? 'At' : 'On';
    return `${when} ${temporalRange(period, summary)}`;
}

function temporalList(items: string[]): string {
    return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function timeSpan(summary: TemporalSummary, inTour: boolean) {
    const { startDate, endDate, periods, duration } = summary;
    if (!periods.length) return copy`This network has no recorded time points.`;
    if (inTour) {
        const start = temporalDate(+startDate, summary);
        if (periods.length === 1) return copy`The network was recorded ${summary.hasTimeOfDay ? 'at' : 'on'} ${start}.`;
        const unit = summary.hasTimeOfDay ? 'times' : 'dates';
        return (
            `The records run from ${start} to ${temporalDate(+endDate, summary)}. ` +
            `The ${periods.length} periods have about the same number of recorded ${unit}.`
        );
    }
    const momentStartDate = moment.utc(startDate).format('MMMM Do YYYY');
    const momentEndDate = moment.utc(endDate).format('MMMM Do YYYY');

    return copy`This network spans from ${momentStartDate} to ${momentEndDate} and contains ${formatNumber(
        duration,
    )} ${pluralize('day', duration)}.`;
}

export function nodeLinkNumber(summary: TemporalSummary, inTour: boolean) {
    const { totalNodeCount, totalLinkCount } = summary;
    const nodes = copy`${formatNumber(totalNodeCount)} ${noun('node', totalNodeCount)}`;
    const unit =
        inTour && summary.isEventNetwork ? pluralize('recorded event', totalLinkCount) : noun('link', totalLinkCount);
    const links = copy`${formatNumber(totalLinkCount)} ${unit}`;
    if (!inTour) return copy`The network has a total of ${nodes} and ${links} throughout its entire history.`;
    const overview = copy`This network contains ${nodes} and ${links}.`;
    if (summary.periods.length < 2) return overview;
    const activity = summary.isEventNetwork ? 'takes part in at least one event' : copy`has at least one link`;
    return copy`${overview} A node is active in a period if it ${activity}.`;
}

function periodOrdinal(periodIndex: number): string {
    return ['first', 'second', 'third'][periodIndex] || `${periodIndex + 1}th`;
}

export function topThree(summary: TemporalSummary, graph: TemporalGraphLike, inTour: boolean): Copy {
    if (!summary.topConnectedNodeIds.length) return copy`No connected nodes were found in this network history.`;
    const names = summary.topConnectedNodeIds.map((id) => getTemporalNodeLabel(graph, id));
    if (!inTour) return copy`Across the full history, the most connected nodes are ${names.join(', ')}.`;
    const ranked =
        names.length === 1
            ? `${names[0]} had the highest total degree.`
            : `${temporalList(names)} rank in the top ${names.length} by total degree.`;
    const explanation =
        graph.directed === true
            ? 'This counts incoming and outgoing events together.'
            : summary.isEventNetwork
            ? 'Each event adds 1 to the degree at each end.'
            : copy`Each link adds 1 to the degree at each end.`;
    const tied = summary.additionalTiedNodeCount;
    const tie = tied ? copy` ${formatNumber(tied)} other ${noun('node', tied)} tied for the last spot.` : '';
    return copy`${ranked} ${explanation}${tie}`;
}

export function periodLinks(summary: TemporalSummary, periodIndex: number, label: string, inTour: boolean): Copy {
    const period = summary.periods[periodIndex];
    if (!period) return '';
    const unit = (count: number): Copy => (summary.isEventNetwork ? pluralize('event', count) : noun('link', count));
    const when = summary.hasTimeOfDay ? 'At' : 'On';
    if (label === 'initial') {
        const initialCount = summary.initialLinkCount;
        if (inTour) {
            const count = copy`${formatNumber(initialCount)} ${unit(initialCount)}`;
            return copy`${when} ${temporalDate(+summary.startDate, summary)}, the network recorded ${count}.`;
        }
        return copy`The network initially contains ${formatNumber(initialCount)} ${noun('link', initialCount)}.`;
    }
    const { linkCount, nodeCount } = period;
    if (!inTour) return copy`The ${label} period contains ${formatNumber(linkCount)} ${noun('link', linkCount)}.`;
    const range = periodDates(period, summary);
    if (!linkCount) return copy`${range}, there were no ${unit(0)} and no active nodes.`;
    const links = copy`${formatNumber(linkCount)} ${unit(linkCount)}`;
    const nodes = copy`${formatNumber(nodeCount)} active ${noun('node', nodeCount)}`;
    const activity = copy`${range}, ${links} involved ${nodes}.`;
    if (periodIndex === 0 && summary.totalLinkCount) {
        const share = ((100 * linkCount) / summary.totalLinkCount).toFixed(1);
        const subject =
            linkCount === 1 ? copy`This ${unit(linkCount)} accounts` : copy`These ${unit(linkCount)} account`;
        const all = summary.isEventNetwork ? 'events' : copy`links`;
        return copy`${activity} ${subject} for ${share}% of all recorded ${all}.`;
    }
    if (!summary.isEventNetwork && nodeCount >= 2) {
        return copy`${activity} Density was ${(100 * period.density).toFixed(2)}%.`;
    }
    return activity;
}

export function periodCentralNode(
    summary: TemporalSummary,
    graph: TemporalGraphLike,
    periodIndex: number,
    inTour: boolean,
): Copy {
    const { periods } = summary;
    const period = periods[periodIndex];
    if (!period) return '';
    if (!period.mostCentralNodeId) {
        return copy`No connected node was found in the ${periodOrdinal(periodIndex)} period.`;
    }
    if (!inTour)
        return copy`${getTemporalNodeLabel(
            graph,
            period.mostCentralNodeId,
        )} is the most connected node in the ${periodOrdinal(periodIndex)} period.`;
    const degree = `in period ${periodIndex + 1} with a total degree of ${formatNumber(period.highestDegree)}`;
    const ids = period.mostCentralNodeIds;
    if (ids.length > 1) {
        const names =
            ids.length > 3
                ? copy`${formatNumber(ids.length)} nodes`
                : temporalList(ids.map((id) => getTemporalNodeLabel(graph, id)));
        return copy`${names} tied for first ${degree} each.`;
    }
    const nodeName = getTemporalNodeLabel(graph, period.mostCentralNodeId);
    const again = periods[periodIndex - 1]?.mostCentralNodeIds.includes(ids[0]) ? ' again' : '';
    return `${nodeName}${again} ranked first ${degree}.`;
}

export function trend(summary: TemporalSummary, metric: 'density' | 'connected nodes', inTour: boolean): Copy {
    const { periods, isEventNetwork } = summary;
    const density = metric === 'density';
    if (!inTour && !(density && isEventNetwork)) {
        return density
            ? copy`Network density ${summary.densityTrend} across the three periods.`
            : copy`The number of connected nodes ${summary.connectedNodeTrend} across the three periods.`;
    }
    if (periods.length < 2) return '';
    const subject = !density
        ? copy`The number of active nodes`
        : isEventNetwork
        ? copy`The number of events per 100 pairs of active nodes`
        : 'Density';
    const values = periods.map((period) => (density ? period.density : period.nodeCount));
    const labels = values.map((value) =>
        density ? `${(value * 100).toFixed(2)}${isEventNetwork ? '' : '%'}` : formatNumber(value),
    );
    if (density && periods.some((period) => period.nodeCount < 2)) {
        const results = periods.map((period, i) =>
            period.nodeCount < 2
                ? copy`Period ${i + 1} had fewer than two active nodes.`
                : copy`Period ${i + 1} had ${labels[i]}${
                      isEventNetwork ? copy` events per 100 pairs of active nodes` : ' density'
                  }.`,
        );
        return results.reduce((before, next) => copy`${before} ${next}`);
    }
    const [first, second, third] = values;
    if (values.every((value) => value === first)) return copy`${subject} remained stable at ${labels[0]}.`;
    const direction = (from: number, to: number) => (to > from ? 'rose' : 'fell');
    const start =
        first === second
            ? copy`${subject} held steady at ${labels[0]}`
            : copy`${subject} ${direction(first, second)} from ${labels[0]} to ${labels[1]}`;
    if (third === undefined) return copy`${start}.`;
    if (third === second) return copy`${start}, then held steady.`;
    return copy`${start}, then ${direction(second, third)} to ${labels[2]}.`;
}

export function extremePeriod(summary: TemporalSummary, mostDense: boolean, inTour: boolean): Copy {
    const index = mostDense ? summary.mostDensePeriod : summary.leastDensePeriod;
    const period = summary.periods[index];
    if (!period) return '';
    if (inTour || summary.isEventNetwork) {
        if (summary.mostDensePeriod === summary.leastDensePeriod) return trend(summary, 'density', true);
        const value = (100 * period.density).toFixed(2);
        const metric = summary.isEventNetwork ? 'event rate' : 'density';
        const rank = `the ${mostDense ? 'highest' : 'lowest'} ${metric}`;
        const amount = summary.isEventNetwork ? copy`${value} events per 100 pairs of active nodes` : `${value}%`;
        const tied = summary.periods.filter((p) => p.density === period.density).map((p) => String(p.index + 1));
        if (tied.length > 1) {
            const shown = `Period ${index + 1} is shown (${temporalRange(period, summary)}).`;
            return copy`At ${amount}, periods ${temporalList(tied)} tied for ${rank}. ${shown}`;
        }
        const measure = summary.isEventNetwork ? copy`there were ${amount}` : copy`density was ${amount}`;
        return copy`Period ${index + 1} had ${rank}. ${periodDates(period, summary)}, ${measure}.`;
    }
    const descriptor = mostDense ? 'densest' : 'least dense';
    return `The ${periodOrdinal(index)} period is the ${descriptor}, with density ${(period.density * 100).toFixed(
        2,
    )}%.`;
}
