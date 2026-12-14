import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import webpack from 'webpack';
import config from '../webpack.common.js';

const require = createRequire(import.meta.url);

test('Webpack exposes the fmin functions imported by G2Plot', async (t) => {
    // The UMD entry can bundle successfully as ESM with an empty export object.
    const directory = mkdtempSync(join(tmpdir(), 'network-narratives-fmin-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const plots = createRequire(require.resolve('@ant-design/plots'));
    const g2plot = createRequire(plots.resolve('@antv/g2plot'));
    const stats = await promisify(webpack)({
        mode: 'none',
        target: 'node',
        entry: g2plot.resolve('fmin'),
        module: config.module,
        output: { path: directory, filename: 'fmin.cjs', library: { type: 'commonjs2' } },
    });
    assert.equal(stats.hasErrors(), false, stats.toString({ all: false, errors: true }));
    const fmin = require(join(directory, 'fmin.cjs'));
    for (const fn of ['nelderMead', 'bisect', 'conjugateGradient', 'zeros', 'zerosM', 'norm2', 'scale']) {
        assert.equal(typeof fmin[fn], 'function', fn);
    }
    assert.equal(fmin.norm2([3, 4]), 5);
});
