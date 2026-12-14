import { describe, expect, it } from 'vitest';
import { buildClusterColorOverrides, projectClusterColors } from '../src/vistorian/cluster-colors';

describe('cluster color overrides', () => {
    it('assigns the cluster color to every node in the cluster', () => {
        const overrides = buildClusterColorOverrides(
            [
                { id: 'node-a', cluster: '0' },
                { id: 'node-b', cluster: '1' },
                { id: 'node-c', cluster: '0' },
            ],
            (clusterId) => (clusterId === '0' ? '#a6cee3' : '#1f78b4'),
        );

        expect(overrides).toEqual({
            'node-a': '#a6cee3',
            'node-b': '#1f78b4',
            'node-c': '#a6cee3',
        });
    });

    it('does not emit an override for nodes without a cluster color', () => {
        const overrides = buildClusterColorOverrides(
            [{ id: 'node-a', cluster: '0' }, { id: 'node-b' }],
            () => undefined,
        );

        expect(overrides).toEqual({});
    });

    it('uses Geo partition order even when group IDs are out of order and the slide focuses a single cluster', () => {
        const clusterOrder = Object.freeze(Array.from({ length: 32 }, (_, i) => String(31 - i)));
        const scene = {
            clusterOrder,
            clusterByNode: new Map(clusterOrder.map((group) => ['person-' + group, group])),
        };
        const overview = projectClusterColors(scene);
        expect(new Set(Object.values(overview)).size).toBe(32);
        expect(overview).toMatchObject({ 'person-31': '#1f77b4', 'person-30': '#ff7f0e' });
        for (const color of Object.values(overview)) expect(color).toMatch(/^#[\da-f]{6}$/i);
        const ranked = { ...scene, clusterByNode: new Map([['person-12', '12']]) };
        expect(projectClusterColors(ranked, (id) => 'external-' + id)).toEqual({
            'external-person-12': overview['person-12'],
        });
    });
});
