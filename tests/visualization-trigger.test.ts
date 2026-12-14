import { describe, expect, it } from 'vitest';
import { shouldApplyVisualization, VisualizationRevision } from '../src/vistorian/visualization-trigger';

function revision(overrides: Partial<VisualizationRevision> = {}): VisualizationRevision {
    return {
        datasetKey: 'dataset-1',
        slideName: 'most-connected-node',
        selectedIds: ['n1'],
        selectionKey: 'one-node:n1',
        timeRange: undefined,
        ...overrides,
    };
}

describe('visualization trigger', () => {
    it('does not reapply visualization when only the configuration width changes', () => {
        expect(shouldApplyVisualization(revision(), revision())).toBe(false);
    });

    it('reapplies visualization when the selected slide changes', () => {
        expect(shouldApplyVisualization(revision(), revision({ slideName: 'node-cluster' }))).toBe(true);
    });

    it('reapplies visualization when selection or time range changes', () => {
        expect(shouldApplyVisualization(revision(), revision({ selectedIds: ['n1', 'n2'] }))).toBe(true);
        expect(
            shouldApplyVisualization(revision(), revision({ timeRange: [Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 2)] })),
        ).toBe(true);
    });

    it('replays the same slide for a replacement renderer or a new resolved page', () => {
        const previous = revision({ rendererKey: {}, pageKey: {} });
        expect(shouldApplyVisualization(previous, { ...previous })).toBe(false);
        expect(shouldApplyVisualization(previous, { ...previous, rendererKey: {} })).toBe(true);
        expect(shouldApplyVisualization(previous, { ...previous, pageKey: {} })).toBe(true);
    });

    it('reapplies visualization when dataset direction changes', () => {
        expect(shouldApplyVisualization(revision({ directed: false }), revision({ directed: true }))).toBe(true);
        expect(shouldApplyVisualization(revision({ directed: true }), revision({ directed: true }))).toBe(false);
    });
});
