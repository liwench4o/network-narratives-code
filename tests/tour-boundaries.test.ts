import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (file: string) => readFileSync('src/' + file, 'utf8');
it('routes App commits only through the instance-owned network adapter', () => {
    const app = read('components/App.tsx');
    expect(app).not.toMatch(
        /vistorian-network|describeSlide|setVistorianRendererAdapter|visualizeVistorianNetwork|legacySelectionOverride/,
    );
    expect(app).toContain("from '../tour/adapters/network/apply'");
    for (const file of ['tour/adapters/network/apply.ts', 'tour/adapters/network/project.ts']) {
        expect(read(file), file).not.toMatch(/activeRendererAdapter|legacy-messenger|\.setSelection\(/);
    }
    expect(app).toMatch(/lazy\(\(\) => import\('\.\/GeoFlow'\)/);
});

it('keeps map modules and layer lookup out of network and computation code', () => {
    const files = readdirSync('src/tour', { recursive: true, encoding: 'utf8' }).filter(
        (name) => name.endsWith('.ts') && !name.startsWith('adapters/geo/'),
    );
    for (const file of files) {
        const code = read('tour/' + file);
        expect(code, file).not.toMatch(
            /^import (?!type ).*from ['"][^'"]*(?:@flowmap|mapbox|GeoFlow|geo-static-layer|adapters\/geo\/|geo-flow-util)/m,
        );
    }
    expect(read('slide-scene.ts')).not.toMatch(/WeakMap|createSlideScene/);
    for (const file of ['components/GeoFlow.tsx', 'tour/adapters/geo/plan.ts', 'tour/adapters/network/project.ts']) {
        expect(read(file), file).not.toMatch(/case ['"]temporal-|getLegacySlideLayers/);
    }
});
