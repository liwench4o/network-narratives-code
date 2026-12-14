// Test-only runner. It executes real published files in a child process with a
// parent-enforced deadline, so regression to a slow parser cannot hang the suite.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';

const [rootArg, mode = 'semantics'] = process.argv.slice(2);
const root = resolve(rootArg);
const sourceRoot = resolve(process.env.SECURITY_TEST_SOURCE_ROOT || process.cwd());
const require = createRequire(join(sourceRoot, 'package.json'));
const quiet = { log() {}, warn() {}, error() {} };
const variants = [];
function umd(path, globalName) {
    const context = vm.createContext({ console: quiet });
    vm.runInContext(readFileSync(path, 'utf8'), context, { filename: path, timeout: 2000 });
    return context[globalName];
}
for (const [label, relative] of [
    ['d3-color-1', 'node_modules/d3-color'],
    ['d3-color-2', 'node_modules/@flowmap.gl/core/node_modules/d3-color'],
]) {
    const directory = join(root, relative);
    variants.push({ label: `${label}:cjs`, kind: 'd3', api: require(join(directory, 'dist/d3-color.js')) });
    variants.push({ label: `${label}:umd-min`, kind: 'd3', api: umd(join(directory, 'dist/d3-color.min.js'), 'd3') });
}
const threeDirectory = join(root, 'node_modules/three');
const three = require(join(threeDirectory, 'build/three.js'));
variants.push({ label: 'three:cjs', kind: 'three', api: three });
variants.push({ label: 'three:umd-min', kind: 'three', api: umd(join(threeDirectory, 'build/three.min.js'), 'THREE') });
const threeModule = await import(
    `data:text/javascript;base64,${readFileSync(join(threeDirectory, 'build/three.module.js')).toString('base64')}`
);
variants.push({ label: 'three:esm', kind: 'three', api: threeModule });

const netclustering = await import(
    `data:text/javascript;base64,${readFileSync(
        join(sourceRoot, 'node_modules/netclustering/dist/netclustering.esm.js'),
    ).toString('base64')}`
);
const legacyPath = join(root, 'node_modules/vistorian-core/lib/vistorian-core.js');
const module = { exports: {} };
const dependencies = { 'reorder.js': require('reorder.js'), netclustering: netclustering.default, three };
const context = vm.createContext({
    module,
    exports: module.exports,
    console: quiet,
    require(name) {
        if (!(name in dependencies)) throw new Error(`Unexpected legacy dependency ${name}`);
        return dependencies[name];
    },
    window: { addEventListener() {}, location: { search: '' } },
    localStorage: {},
    document: { createElement: () => ({ getContext: () => ({}) }) },
});
vm.runInContext(readFileSync(legacyPath, 'utf8'), context, { filename: legacyPath, timeout: 2000 });
const core = module.exports;
function legacyScale(color) {
    const graph = {
        times: () => ({ toArray: () => [{ moment: () => new Date(0), unixTime: () => 0 }] }),
        gran_min: 0,
        gran_max: 7,
    };
    // This public API reaches the bundle's actual private D3 parser/interpolator.
    return new core.timeslider.TimeSlider(graph, 100).tickHeightFunction.domain([0, 1]).range(['#000', color])(0.5);
}

if (mode === 'semantics') {
    const colors = [
        'red',
        '#abc',
        '#aabbcc',
        '#abcd',
        '#aabbccdd',
        'transparent',
        'rebeccapurple',
        'rgb(255, 0, 0)',
        'rgb( 255,0,0)',
        'rgb(\t255,0,0)',
        'rgb(\n255,0,0)',
        'rgb(100%,0%,50%)',
        'rgba( 255,0,0,0.5)',
        'rgba(100%,0%,0%,.25)',
        'hsl( 120,50%,50%)',
        'hsla(\t240,100%,50%,0.5)',
        'hsl(1e2,50%,50%)',
        'hsl(-120,50%,50%)',
        'rgba(1,2,3,1e-1)',
        'rgb(256, -1, 2)',
        'rgb(255,0,0)trailing',
        'RGB(255,0,0)',
        'invalid',
        '',
    ];
    const output = {};
    for (const { label, kind, api } of variants) {
        if (kind === 'd3') {
            output[label] = {
                exports: Object.keys(api).sort(),
                colors: colors.map((input) => {
                    const color = api.color(input);
                    return color
                        ? [color.rgb().r, color.rgb().g, color.rgb().b, color.opacity, color.toString()]
                        : null;
                }),
            };
            assert.equal(api.rgb('red').toString(), 'rgb(255, 0, 0)');
            assert.equal(api.color('invalid'), null);
        } else {
            // Capture alpha/unknown-color warnings: preserving them catches shifted
            // capture indices as well as changes in accepted syntax.
            const warnings = [];
            const originalWarn = console.warn;
            const originalQuietWarn = quiet.warn;
            console.warn = quiet.warn = (...args) => warnings.push(args.join(' '));
            try {
                output[label] = {
                    colors: colors.map((input) => {
                        const color = new api.Color(input);
                        return [color.r, color.g, color.b, color.getHexString()];
                    }),
                    warnings,
                };
                assert.equal(new api.Color('rgb(\t255,0,0)').getHexString(), 'ff0000');
                assert.equal(new api.Color('rgb(100%,0%,0%)').getHexString(), 'ff0000');
            } finally {
                console.warn = originalWarn;
                quiet.warn = originalQuietWarn;
            }
        }
    }
    output.legacy = colors.map((color) => legacyScale(color));
    assert.equal(legacyScale('rgb(100%,0%,0%)'), 'rgb(128, 0, 0)');
    assert.equal(typeof core.dynamicgraph.DynamicGraph, 'function');
    assert.equal(typeof core.utils, 'object');
    console.log(JSON.stringify(output));
} else if (mode === 'timing') {
    const measurements = [];
    const family = process.env.SECURITY_TEST_FAMILY;
    // D3 PR100 addresses malformed, oversized fractional/percent numbers.
    // Three PR21143 addresses whitespace before a missing close parenthesis.
    for (const size of [20000, 80000]) {
        for (const { label, kind, api } of variants) {
            if (family && family !== kind) continue;
            const begin = performance.now();
            if (kind === 'd3') {
                for (const input of [`rgb(${'9'.repeat(size)}%,0%,0%X)`, `hsl(${'9'.repeat(size)}x,0%,0%)`])
                    assert.equal(api.color(input), null);
            } else {
                const originalWarn = console.warn;
                console.warn = () => {};
                try {
                    for (const prefix of ['rgb(', 'hsl('])
                        assert.equal(new api.Color(prefix + ' '.repeat(size)).getHexString(), 'ffffff');
                } finally {
                    console.warn = originalWarn;
                }
            }
            measurements.push({ label, size, milliseconds: performance.now() - begin });
        }
        if (!family || family === 'legacy') {
            const input = `rgb(${'9'.repeat(size)}%,0%,0%X)`;
            const begin = performance.now();
            // An invalid color follows D3's existing string-interpolation fallback;
            // the oversized digit run becomes Infinity when parsed as a JS number.
            assert.equal(legacyScale(input), 'rgb(Infinity%,0%,0%X)');
            measurements.push({ label: 'legacy:public-scale', size, milliseconds: performance.now() - begin });
        }
    }
    assert.ok(
        measurements.every((row) => row.milliseconds < 1000),
        JSON.stringify(measurements),
    );
    console.log(JSON.stringify(measurements));
} else throw new Error(`Unknown test mode: ${mode}`);
