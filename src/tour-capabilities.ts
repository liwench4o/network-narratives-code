import type { LinkItem, NodeItem, SlideRequirement } from './interfaces';
import type { DataSet } from './vistorian/legacy-types';

export interface DatasetCapabilities {
    /** Set by the loader. Weights, coordinates and timestamps do not determine the source format. */
    eventNetwork?: boolean;
    hasNodes: boolean;
    hasLinks: boolean;
    hasDirectedLinks: boolean;
    hasLinkTypes: boolean;
    hasMeaningfulLinkWeights: boolean;
    hasTime: boolean;
    hasNodeGeography: boolean;
    canComputeDensity: boolean;
    canComputeDegree: boolean;
    canCluster: boolean;
}

/** Older callers supply only inferred capabilities for dated correspondence networks. */
export function usesEventRates(capabilities: DatasetCapabilities): boolean {
    return (
        capabilities.eventNetwork ??
        (capabilities.hasTime && !capabilities.hasNodeGeography && !capabilities.hasMeaningfulLinkWeights)
    );
}

export function usesEventCounts(capabilities: DatasetCapabilities): boolean {
    return usesEventRates(capabilities) && !capabilities.hasMeaningfulLinkWeights;
}

export function createEmptyDatasetCapabilities(): DatasetCapabilities {
    return {
        hasNodes: false,
        hasLinks: false,
        hasDirectedLinks: false,
        hasLinkTypes: false,
        hasMeaningfulLinkWeights: false,
        hasTime: false,
        hasNodeGeography: false,
        canComputeDensity: false,
        canComputeDegree: false,
        canCluster: false,
    };
}

function isValidTime(value: unknown): boolean {
    if (value instanceof Date) return Number.isFinite(value.getTime());
    if (typeof value !== 'string' && typeof value !== 'number') return false;
    return Number.isFinite(new Date(value).getTime());
}

export function parseFiniteNumber(value: unknown): number | undefined {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}

export function analyzeDatasetCapabilities(
    dataset: Pick<DataSet, 'directed'>,
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
): DatasetCapabilities {
    let firstWeight: number | undefined;
    let hasMeaningfulLinkWeights = false;
    let hasLinkTypes = false;
    let hasTime = false;
    for (const link of links) {
        if (!hasMeaningfulLinkWeights) {
            const weight = parseFiniteNumber(link.weight);
            if (firstWeight === undefined) firstWeight = weight;
            else if (weight !== undefined && weight !== firstWeight) hasMeaningfulLinkWeights = true;
        }
        if (!hasLinkTypes) {
            const type = link.type;
            hasLinkTypes = typeof type === 'string' && type.trim().length > 0;
        }
        if (!hasTime) hasTime = isValidTime(link.time);
        if (hasMeaningfulLinkWeights && hasLinkTypes && hasTime) break;
    }
    const hasValidNodeGeography = nodes.some((node) => {
        const lat = parseFiniteNumber(node.lat);
        const lon = parseFiniteNumber(node.lon);
        return lat !== undefined && lon !== undefined && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    });

    return {
        hasNodes: nodes.length > 0,
        hasLinks: links.length > 0,
        hasDirectedLinks: dataset.directed === true,
        hasLinkTypes,
        hasMeaningfulLinkWeights,
        hasTime,
        hasNodeGeography: hasValidNodeGeography,
        canComputeDensity: nodes.length >= 2,
        canComputeDegree: nodes.length > 0,
        canCluster: nodes.length >= 2 && links.length > 0,
    };
}

export function requirementIsSupported(requirement: SlideRequirement, capabilities: DatasetCapabilities): boolean {
    switch (requirement) {
        case 'nodes':
            return capabilities.hasNodes;
        case 'links':
            return capabilities.hasLinks;
        case 'directed-links':
            return capabilities.hasDirectedLinks;
        case 'meaningful-link-weights':
            return capabilities.hasMeaningfulLinkWeights;
        case 'time':
            return capabilities.hasTime;
        case 'node-geography':
            return capabilities.hasNodeGeography;
        case 'density':
            return capabilities.canComputeDensity;
        case 'degree':
            return capabilities.canComputeDegree;
        case 'clusterable':
            return capabilities.canCluster;
        default:
            return false;
    }
}
