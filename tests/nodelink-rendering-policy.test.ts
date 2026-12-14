import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

type TemplateEntry = {
    entries?: string;
    mark?: {
        fill?: {
            conditions?: Array<{ test?: string; value?: string }>;
        };
        stroke?: {
            conditions?: Array<{ test?: string; value?: string }>;
            field?: string;
            scale?: string;
        };
        opacity?: {
            conditions?: Array<{ test?: string }>;
        };
    };
};

const template = JSON.parse(
    readFileSync(new URL('../public/vistorian2/templates/nodelink.json', import.meta.url), 'utf8').replace(
        /^\s*\/\/.*$/gm,
        '',
    ),
) as { vis: TemplateEntry[] };
const links = template.vis.find((entry) => entry.entries === 'network.links');

describe('Vistorian nodelink rendering policy', () => {
    it('uses link type colors and reserves neutral gray for untyped links', () => {
        const stroke = links?.mark?.stroke;
        expect(stroke?.field).toBe('linkType');
        expect(stroke?.scale).toBe('edgeColor');
        expect(stroke?.conditions).toContainEqual({
            test: "datum.linkType == null || datum.linkType == ''",
            value: '#999999',
        });
        expect(stroke?.conditions).not.toContainEqual({ test: '!params.nodeTypeInShape', value: 'grey' });
    });

    it('does not hide links when no time range is provided', () => {
        const timeCondition = links?.mark?.opacity?.conditions?.find((condition) => condition.test?.includes('_time'));
        expect(timeCondition?.test).toContain('params.time != null');
        expect(timeCondition?.test).toContain('datum.data._time != null');
    });

    it('keeps untyped nodes on the Vistorian neutral node color', () => {
        const nodes = template.vis
            .filter((entry) => entry.entries === 'network.nodes')
            .find((entry) => entry.mark?.fill?.field === 'data.type0');
        expect(nodes?.mark?.fill?.conditions).toContainEqual({
            test: "datum.data.type0 == null || datum.data.type0 == ''",
            value: '#333333',
        });
    });
});
