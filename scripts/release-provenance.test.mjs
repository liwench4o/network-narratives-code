import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { verifySourceManifest, createReleaseProvenance, writeReleaseProvenance } from './release-provenance.mjs';

const VIEWER = 'public/vistorian2/lib/netpanorama-template-viewer/index.js';
const TEMPLATE = 'public/vistorian2/templates/nodelink.json';
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const put = (root, path, body) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
};

function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'provenance-fixture-'));
    const outputDirectory = join(root, 'custom-release');
    const manifestPath = join(root, 'public/vistorian2/source-manifest.json');
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const manifest = {
        schemaVersion: 1,
        upstreamBaseline: {
            repository: 'https://example.invalid/upstream',
            commit: 'historical-record',
            verification: 'not-reverified',
        },
        localSnapshot: {
            relationshipToUpstream: 'Locally maintained; full modification history is not reconstructed.',
        },
        assets: [
            {
                id: 'viewer',
                sourcePath: VIEWER,
                outputPath: VIEWER.slice('public/'.length),
                sha256: sha256('abc'),
                bytes: 3,
            },
            {
                id: 'template',
                sourcePath: TEMPLATE,
                outputPath: TEMPLATE.slice('public/'.length),
                sha256: sha256('{}'),
                bytes: 2,
            },
        ],
    };
    put(root, VIEWER, 'abc');
    put(root, TEMPLATE, '{}');
    put(root, 'public/vistorian2/source-manifest.json', JSON.stringify(manifest));
    put(root, 'package.json', JSON.stringify({ name: 'fixture', version: '1.0.0', packageManager: 'npm@11.16.0' }));
    put(root, 'package-lock.json', '{"lockfileVersion":3}');
    put(outputDirectory, manifest.assets[0].outputPath, 'minified');
    put(outputDirectory, manifest.assets[1].outputPath, '{}');
    put(outputDirectory, 'index.html', '<div id="app"></div>');
    put(outputDirectory, 'tours/index.html', '<div id="tours"></div>');
    put(outputDirectory, 'js/lazy.111111111111.js', 'export const deferred=true;');
    return {
        root,
        outputDirectory,
        manifestPath,
        toolVersions: { node: '24.18.0', npm: '11.16.0', webpack: '5.100.0', typescript: '6.0.3' },
    };
}

test('verifies the local source snapshot without requiring a Git checkout', (t) => {
    const options = fixture(t);
    assert.equal(existsSync(join(options.root, '.git')), false);
    const result = verifySourceManifest(options);
    assert.equal(result.assets[0]?.sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(result.assets[1]?.sourcePath, TEMPLATE);
});

test('can be imported by a Node stdin caller without running the CLI', () => {
    const run = spawnSync(process.execPath, ['--input-type=module', '-'], {
        encoding: 'utf8',
        input: `await import(${JSON.stringify(
            new URL('./release-provenance.mjs', import.meta.url).href,
        )}); console.log('imported');`,
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout.trim(), 'imported');
});

for (const path of [VIEWER, TEMPLATE]) {
    test(`rejects an unrecorded source change: ${path}`, (t) => {
        const options = fixture(t);
        put(options.root, path, 'changed');
        assert.throws(() => verifySourceManifest(options), /source checksum mismatch/i);
    });
}

test('rejects a manifest that omits a required source', (t) => {
    const options = fixture(t);
    const manifest = JSON.parse(readFileSync(options.manifestPath));
    manifest.assets.pop();
    writeFileSync(options.manifestPath, JSON.stringify(manifest));
    assert.throws(() => verifySourceManifest(options), /required source/i);
});

test('records independent source/output hashes and every distribution file', (t) => {
    const options = fixture(t);
    const result = createReleaseProvenance(options);
    assert.equal(
        result.resources[0]?.source.sha256,
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    assert.equal(result.resources[0]?.output.sha256, sha256('minified'));
    assert.notEqual(result.resources[0]?.source.sha256, result.resources[0]?.output.sha256);
    assert.ok(result.distribution.files.some((file) => file.path === 'js/lazy.111111111111.js'));
    assert.equal(result.lockfile.sha256, sha256('{"lockfileVersion":3}'));
    assert.deepEqual(result.tools.versions, options.toolVersions);
    assert.match(result.tools.versionRecordSha256, /^[a-f0-9]{64}$/);
});

for (const name of ['directory', 'viewer', 'template']) {
    test(`rejects a missing built ${name}`, (t) => {
        const options = fixture(t);
        const target =
            name === 'directory'
                ? options.outputDirectory
                : join(options.outputDirectory, (name === 'viewer' ? VIEWER : TEMPLATE).slice('public/'.length));
        rmSync(target, { recursive: true, force: true });
        assert.throws(() => writeReleaseProvenance(options), /missing.*(build|distribution)/i);
        assert.equal(existsSync(join(options.outputDirectory, 'release-provenance.json')), false);
    });
}

for (const path of [VIEWER, TEMPLATE]) {
    test(`rejects an empty built resource: ${path}`, (t) => {
        const options = fixture(t);
        put(options.outputDirectory, path.slice('public/'.length), '');
        assert.throws(() => writeReleaseProvenance(options), /empty.*distribution/i);
        assert.equal(existsSync(join(options.outputDirectory, 'release-provenance.json')), false);
    });
}

test('rejects a sidecar symbolic link without overwriting its destination', (t) => {
    const options = fixture(t);
    const protectedFile = join(options.root, 'keep.txt');
    writeFileSync(protectedFile, 'keep this file');
    symlinkSync(protectedFile, join(options.outputDirectory, 'release-provenance.json'));
    assert.throws(() => writeReleaseProvenance(options), /symbolic link/i);
    assert.equal(readFileSync(protectedFile, 'utf8'), 'keep this file');
});

test('writes the requested sidecar without including itself in its distribution digest', (t) => {
    const options = fixture(t);
    const first = writeReleaseProvenance(options);
    const written = JSON.parse(readFileSync(join(options.outputDirectory, 'release-provenance.json')));
    assert.equal(written.distribution.sha256, first.distribution.sha256);
    const second = writeReleaseProvenance(options);
    assert.equal(first.distribution.sha256, second.distribution.sha256);
    assert.equal(
        second.distribution.files.some((file) => file.path === 'release-provenance.json'),
        false,
    );
});

test('records changed lockfile and tool-version identities without altering source claims', (t) => {
    const options = fixture(t);
    const first = createReleaseProvenance(options);
    put(options.root, 'package-lock.json', '{"lockfileVersion":3,"changed":true}');
    const second = createReleaseProvenance({
        ...options,
        toolVersions: { ...options.toolVersions, webpack: '5.101.0' },
    });
    assert.notEqual(first.lockfile.sha256, second.lockfile.sha256);
    assert.notEqual(first.tools.versionRecordSha256, second.tools.versionRecordSha256);
    assert.deepEqual(first.resources, second.resources);
});
