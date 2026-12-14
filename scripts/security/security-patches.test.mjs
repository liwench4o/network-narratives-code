import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, symlinkSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { snapshotOriginalPackages, writeOriginalPackage } from './installed-fixtures.mjs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, '../apply-legacy-security-patches.mjs');
const manifest = JSON.parse(readFileSync(join(here, '../legacy-security-patches.json'), 'utf8'));
const sourceRoot = resolve(process.env.SECURITY_TEST_SOURCE_ROOT || process.cwd());
// Snapshot once: subsequent tests work only with verified bytes in temporary
// directories, and never patch or otherwise write to the actual installation.
const originals = snapshotOriginalPackages(sourceRoot, manifest);
function fixture(t, samples = originals) {
    const root = mkdtempSync(join(tmpdir(), 'network-security-test-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const [key, target] of [
        ['d3-color@1.4.1', 'd3-color'],
        ['d3-color@2.0.0', '@flowmap.gl/core/node_modules/d3-color'],
        ['d3-color@3.1.0', 'vistorian-core/node_modules/d3-color'],
        ['three@0.100.0', 'three'],
        ['vistorian-core@0.1.5', 'vistorian-core'],
    ])
        writeOriginalPackage(samples, key, join(root, 'node_modules', target));
    return root;
}
function run(root, ...args) {
    return spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8', timeout: 10000 });
}
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

test('repairs nested published packages and succeeds again without changing repaired bytes', (t) => {
    const root = fixture(t);
    const first = run(root);
    assert.equal(first.status, 0, first.stderr);
    const report = JSON.parse(first.stdout);
    assert.equal(report.changedFiles, 11);
    assert.equal(report.packages.length, 5);
    const path = join(root, 'node_modules/vistorian-core/lib/vistorian-core.js');
    const repaired = hash(path);
    const second = run(root);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(JSON.parse(second.stdout).changedFiles, 0);
    assert.equal(hash(path), repaired);
    // CI normally runs after postinstall. Prove the test-only helper can recover
    // pinned original samples from a fully repaired installation, without writing
    // there and without storing or downloading duplicate third-party bundles.
    const restored = fixture(t, snapshotOriginalPackages(root, manifest));
    const originalLegacy = join(restored, 'node_modules/vistorian-core/lib/vistorian-core.js');
    assert.equal(hash(originalLegacy), manifest.packages['vistorian-core@0.1.5'].files[0].beforeSha256);
    assert.match(run(restored, '--check').stderr, /require security backports/);
    assert.equal(hash(path), repaired);
});

test('checks the entire installation before writing when one published file is unexpected', (t) => {
    const root = fixture(t);
    const d3 = join(root, 'node_modules/d3-color/dist/d3-color.js');
    const legacy = join(root, 'node_modules/vistorian-core/lib/vistorian-core.js');
    const original = hash(d3);
    writeFileSync(legacy, readFileSync(legacy, 'utf8') + '\n/* unexpected local change */\n');
    assert.throws(() => snapshotOriginalPackages(root, manifest), /Unrecognized content.*vistorian-core/);
    const result = run(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unrecognized content/i);
    assert.equal(hash(d3), original, 'a failed preflight must leave earlier packages unchanged');
});

test('rejects an unknown package upgrade without pretending it is patched', (t) => {
    const root = fixture(t);
    const path = join(root, 'node_modules/three/package.json');
    const pkg = JSON.parse(readFileSync(path, 'utf8'));
    pkg.version = '0.101.0';
    writeFileSync(path, JSON.stringify(pkg));
    const result = run(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unsupported.*three.*0\.101\.0/i);
});

test('check mode fails before applying patches and passes afterwards without writing', (t) => {
    const root = fixture(t);
    const path = join(root, 'node_modules/three/build/three.js');
    const original = hash(path);
    const before = run(root, '--check');
    assert.notEqual(before.status, 0);
    assert.equal(hash(path), original);
    assert.equal(run(root).status, 0);
    const repaired = hash(path);
    assert.equal(run(root, '--check').status, 0);
    assert.equal(hash(path), repaired);
});

test('invoking the command through a symlink still performs its checks', (t) => {
    const root = fixture(t);
    const alias = join(root, 'patch-command.mjs');
    symlinkSync(script, alias);
    const result = spawnSync(process.execPath, [alias, '--root', root, '--check'], {
        encoding: 'utf8',
        timeout: 10000,
    });
    assert.notEqual(result.status, 0, 'a symlink must not bypass the CLI entry point');
    assert.match(result.stderr, /require security backports/);
});

function behavior(root, mode) {
    return spawnSync(process.execPath, [join(here, 'color-behavior.mjs'), root, mode], {
        encoding: 'utf8',
        timeout: 6000,
        maxBuffer: 2 * 1024 * 1024,
    });
}

test('actual CJS, minified UMD, ESM and Vistorian public APIs preserve benign color semantics', (t) => {
    const root = fixture(t);
    const before = behavior(root, 'semantics');
    assert.equal(before.status, 0, before.stderr);
    assert.equal(run(root).status, 0);
    const after = behavior(root, 'semantics');
    assert.equal(after.status, 0, after.stderr);
    assert.deepEqual(JSON.parse(after.stdout), JSON.parse(before.stdout));
});

test('actual patched release files reject known oversized malformed inputs within a hard deadline', (t) => {
    const root = fixture(t);
    assert.equal(run(root).status, 0);
    const result = behavior(root, 'timing');
    assert.equal(result.status, 0, `${result.error || ''}\n${result.stderr}`);
    const measurements = JSON.parse(result.stdout);
    assert.equal(measurements.length, 16);
    assert.ok(measurements.every((row) => row.milliseconds < 1000));
    t.diagnostic(JSON.stringify(measurements));
});

for (const family of ['d3', 'three', 'legacy']) {
    test(`the bounded timing regression detects an unpatched ${family} release`, (t) => {
        const root = fixture(t);
        const result = spawnSync(process.execPath, [join(here, 'color-behavior.mjs'), root, 'timing'], {
            encoding: 'utf8',
            timeout: 1500,
            killSignal: 'SIGKILL',
            maxBuffer: 100000,
            env: { ...process.env, SECURITY_TEST_FAMILY: family },
        });
        assert.notEqual(result.status, 0, `The ${family} regression did not detect the old release`);
        if (result.error) assert.equal(result.error.code, 'ETIMEDOUT');
        else assert.match(result.stderr, /AssertionError/);
    });
}

test('a nested target symlink cannot cause writes outside the chosen installation', (t) => {
    const root = fixture(t);
    const external = mkdtempSync(join(tmpdir(), 'network-security-external-'));
    t.after(() => rmSync(external, { recursive: true, force: true }));
    writeOriginalPackage(originals, 'd3-color@2.0.0', join(external, 'd3-color'));
    const file = join(external, 'd3-color/dist/d3-color.js');
    const original = hash(file);
    mkdirSync(join(root, 'node_modules/extra/node_modules'), { recursive: true });
    symlinkSync(join(external, 'd3-color'), join(root, 'node_modules/extra/node_modules/d3-color'));
    const result = run(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /leaves installation/);
    assert.equal(hash(file), original);
});
