import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (file: string) => readFileSync('src/' + file, 'utf8');
const components = readdirSync('src/components').filter((name) => name.endsWith('.tsx'));

function styleName(component: string) {
    if (component === 'Col' || component === 'Row') return 'grid';
    return component.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

it.each(['index.tsx', 'tours/index.tsx'])('loads the Ant Design styles used by %s and its lazy components', (file) => {
    const entry = read(file);
    const pages = components
        .filter((name) => (name === 'TourApp.tsx') === (file === 'tours/index.tsx'))
        .map((name) => read('components/' + name))
        .join('\n');
    expect(entry + pages).not.toContain('antd/dist/antd');

    const modules = [...entry.matchAll(/import ['"]antd\/es\/([^/]+)\/style\/css['"]/g)];
    const used = [...pages.matchAll(/import\s*\{([^{}]+)\}\s*from ['"]antd['"]/g)]
        .flatMap(([, names]) => names.split(',').map((name) => name.trim()))
        .filter((name) => name && !name.startsWith('type '))
        .map((name) => styleName(name.split(' as ')[0]));
    expect(new Set(modules.map((match) => match[1]))).toEqual(new Set(used));
    expect(modules[0].index).toBeGreaterThan(entry.indexOf('css/index.css'));
    expect(modules[modules.length - 1].index).toBeLessThan(entry.indexOf('components/'));
});
