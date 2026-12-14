import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { inspectRelease } from './check-release.mjs';

const scriptName = 'js/index.111111111111.js';
const tourName = 'js/tours.222222222222.js';
const styleName = 'css/shared.333333333333.css';
const lazyName = 'js/editor.444444444444.js';
const required = [
    'vistorian2/lib/netpanorama-template-viewer/index.js',
    'vistorian2/templates/nodelink.json',
    'assets/data/marie-boucher/marieboucher.csv',
    'assets/walkthroughs/walkthrough-list.json',
];
const put = (root, path, body) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
};

function fixture(t, assetPath = '/', appBasePath = '/') {
    const root = mkdtempSync(join(tmpdir(), 'release-fixture-'));
    const outputDirectory = join(root, 'release');
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const file of required) {
        const source = file.startsWith('vistorian2/') ? `public/${file}` : file;
        put(root, source, file.endsWith('.js') ? 'export const viewer = true;' : 'fixture data');
        put(outputDirectory, file, file.endsWith('.js') ? 'export const viewer=true;' : 'fixture data');
    }
    put(outputDirectory, 'editor.worker.js', 'self.onmessage=()=>{};');
    put(outputDirectory, 'json.worker.js', 'self.onmessage=()=>{};');
    put(outputDirectory, scriptName, 'console.log("index");');
    put(outputDirectory, tourName, 'console.log("tours");');
    put(outputDirectory, styleName, 'body{color:navy}');
    put(outputDirectory, lazyName, 'export const deferred="large";'.repeat(4000));
    put(
        outputDirectory,
        'index.html',
        `<script defer src="${assetPath}${scriptName}"></script><link rel="stylesheet" href="${assetPath}${styleName}">`,
    );
    put(
        outputDirectory,
        'tours/index.html',
        `<link href='${assetPath}${styleName}' rel='stylesheet'><script src='${assetPath}${tourName}' defer></script>`,
    );
    return { root, outputDirectory, assetPath, appBasePath, budgets: { index: 1000, tours: 1000 } };
}

function changeHtml(options, transform, entry = 'index.html') {
    put(options.outputDirectory, entry, transform(readFileSync(join(options.outputDirectory, entry), 'utf8')));
}

for (const [name, assetPath, appBasePath] of [
    ['root', '/', '/'],
    ['subdirectory', '/network-narratives/', '/network-narratives/'],
    ['CDN', 'https://cdn.example.com/releases/v1/', '/network-narratives/'],
]) {
    test(`maps ${name} HTML references to the correct local files`, (t) => {
        const result = inspectRelease(fixture(t, assetPath, appBasePath));
        assert.equal(result.ok, true, JSON.stringify(result.errors));
        assert.deepEqual(
            result.entries.map((entry) => entry.name),
            ['index', 'tours'],
        );
        assert.deepEqual(result.entries[1].assets.map((asset) => asset.path).sort(), [styleName, tourName]);
    });
}

test('compresses actual entry files once and excludes lazy chunks from initial budgets', (t) => {
    const options = fixture(t);
    changeHtml(options, (html) => html + `<script src="/${scriptName}"></script>`);
    const result = inspectRelease(options);
    const expected =
        gzipSync('console.log("index");', { level: 6 }).length + gzipSync('body{color:navy}', { level: 6 }).length;
    assert.equal(result.entries[0]?.gzipBytes, expected);
    assert.equal(result.entries[0]?.assets.length, 2);
    assert.ok(result.totals.bytes > 100000);
    assert.ok(result.totals.gzipBytes > result.entries[0].gzipBytes);
});

test('requires the original Tour PNG resources in the release', (t) => {
    const options = fixture(t);
    const diagram = 'assets/images/tour-overview.png';
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
    put(options.root, diagram, bytes);
    put(options.outputDirectory, diagram, bytes);
    const result = inspectRelease(options);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    bytes[5] = 0xfe;
    put(options.outputDirectory, diagram, bytes);
    const changed = inspectRelease(options);
    assert.equal(changed.ok, false);
    assert.match(changed.errors.join('\n'), /bytes.*tour-overview\.png/);
    rmSync(join(options.root, diagram));
    assert.match(inspectRelease(options).errors.join('\n'), /source.*tour-overview\.png/);
    put(options.root, diagram, bytes);
    rmSync(join(options.outputDirectory, diagram));
    const missing = inspectRelease(options);
    assert.equal(missing.ok, false);
    assert.match(missing.errors.join('\n'), /missing.*tour-overview\.png/);
});

test('rejects environment files at any release depth without flagging similar names', (t) => {
    const options = fixture(t);
    put(options.root, 'assets/.env.local', 'excluded from copying');
    put(options.root, 'public/vistorian2/templates/.env', 'excluded from copying');
    for (const path of ['assets/.environment', 'assets/demo.env.local', 'tours/.env-cache', 'env.json']) {
        put(options.outputDirectory, path, 'ordinary asset');
    }
    assert.equal(inspectRelease(options).ok, true);
    const forbidden = ['.env', 'assets/.env.local', 'tours/.env.example', 'assets/data/bike/.env.production.local'];
    for (const path of forbidden) put(options.outputDirectory, path, 'fixture only');
    const result = inspectRelease(options);
    assert.equal(result.ok, false);
    for (const path of forbidden) {
        assert.ok(
            result.errors.some((error) => error.endsWith(`: ${path}`)),
            path,
        );
    }
});

test('ignores macOS metadata in source directories and rejects it in the release', (t) => {
    const options = fixture(t);
    for (const path of ['assets/.DS_Store', 'assets/data/._example.csv', 'vistorian2/.DS_Store']) {
        put(options.root, path.startsWith('vistorian2/') ? `public/${path}` : path, 'local metadata');
    }
    assert.equal(inspectRelease(options).ok, true);
    for (const path of ['assets/.DS_Store', 'assets/data/._example.csv', 'vistorian2/.DS_Store']) {
        put(options.outputDirectory, path, 'local metadata');
        const result = inspectRelease(options);
        assert.equal(result.ok, false);
        assert.ok(result.errors.some((error) => error.includes('OS metadata') && error.includes(path)));
        rmSync(join(options.outputDirectory, path));
    }
});

for (const [name, replacement] of [
    ['incorrect CDN origin', 'https://other.example.com/releases/v1/'],
    ['incorrect prefix boundary', 'https://cdn.example.com/releases/v10/'],
    ['application origin instead of CDN', '/releases/v1/'],
]) {
    test(`rejects ${name} even when the pathname tail exists locally`, (t) => {
        const options = fixture(t, 'https://cdn.example.com/releases/v1/', '/app/');
        changeHtml(options, (html) => html.replaceAll(options.assetPath, replacement));
        const result = inspectRelease(options);
        assert.equal(result.ok, false);
        assert.match(result.errors.join('\n'), /prefix|origin/i);
    });
}

test('rejects root URLs for a subdirectory deployment', (t) => {
    const options = fixture(t, '/app/', '/app/');
    changeHtml(options, (html) => html.replaceAll('/app/', '/'));
    const result = inspectRelease(options);
    assert.equal(result.ok, false);
    assert.match(result.errors.join('\n'), /prefix/i);
});

for (const [name, mutate, message] of [
    ['missing entry JS', (o) => rmSync(join(o.outputDirectory, scriptName)), /missing.*index\.111/i],
    [
        'missing Tours CSS',
        (o) => changeHtml(o, (html) => html.replace(styleName, 'css/missing.555555555555.css'), 'tours/index.html'),
        /missing.*css\/missing/i,
    ],
    [
        'old whole-build query hashes',
        (o) => changeHtml(o, (html) => html.replace(scriptName, `${scriptName}?oldBuildHash`)),
        /query|fragment/i,
    ],
    [
        'unhashed initial JS',
        (o) => {
            put(o.outputDirectory, 'js/index.bundle.js', 'old');
            changeHtml(o, (html) => html.replace(scriptName, 'js/index.bundle.js'));
        },
        /hash/i,
    ],
    ['unhashed lazy JS', (o) => put(o.outputDirectory, 'js/lazy.bundle.js', 'old'), /hash/i],
    ['public source map files', (o) => put(o.outputDirectory, 'js/lazy.js.map', '{}'), /source.map/i],
    [
        'inline source maps',
        (o) =>
            put(
                o.outputDirectory,
                scriptName,
                'console.log(1);\n//# sourceMappingURL=data:application/json;base64,e30=',
            ),
        /source.map/i,
    ],
    [
        'same-line inline source maps',
        (o) =>
            put(o.outputDirectory, scriptName, 'console.log(1);//# sourceMappingURL=data:application/json;base64,e30='),
        /source.map/i,
    ],
    ['CSS files used as scripts', (o) => changeHtml(o, (html) => html.replace(scriptName, styleName)), /asset type/i],
    [
        'JS files used as stylesheets',
        (o) => changeHtml(o, (html) => html.replace(styleName, scriptName)),
        /asset type/i,
    ],
    ['missing renderer runtime', (o) => rmSync(join(o.outputDirectory, required[0])), /missing.*vistorian2/i],
    ['missing templates', (o) => rmSync(join(o.outputDirectory, required[1])), /missing.*templates/i],
    ['missing copied data', (o) => rmSync(join(o.outputDirectory, required[2])), /missing.*marieboucher/i],
    ['missing workers', (o) => rmSync(join(o.outputDirectory, 'json.worker.js')), /missing.*worker/i],
    [
        'missing additional copied image',
        (o) => put(o.root, 'assets/images/added.webp', 'image'),
        /missing.*added\.webp/i,
    ],
    [
        'empty HTML entry',
        (o) => put(o.outputDirectory, 'tours/index.html', '<div>nothing</div>'),
        /tours.*script|tours.*stylesheet/i,
    ],
    ['empty asset', (o) => put(o.outputDirectory, scriptName, ''), /empty.*index\.111/i],
    [
        'entry gzip over budget',
        (o) => {
            o.budgets.index = 1;
        },
        /index.*budget/i,
    ],
    [
        'missing entry budget',
        (o) => {
            delete o.budgets.tours;
        },
        /tours.*budget/i,
    ],
]) {
    test(`rejects ${name}`, (t) => {
        const options = fixture(t);
        mutate(options);
        const result = inspectRelease(options);
        assert.equal(result.ok, false);
        assert.match(result.errors.join('\n'), message);
    });
}

function runCli(options, reportPath = '', args = []) {
    put(options.root, 'config/deployment.cjs', 'exports.deploymentPaths=()=>({assetPath:"/",appBasePath:"/"});');
    return spawnSync(
        process.execPath,
        [fileURLToPath(new URL('./check-release.mjs', import.meta.url)), '--root', options.root, ...args],
        {
            encoding: 'utf8',
            env: { ...process.env, BUILD_DIR: options.outputDirectory, RELEASE_REPORT_PATH: reportPath },
        },
    );
}

test('CLI writes only a requested report and retains its normal summary', (t) => {
    const options = fixture(t);
    const report = join(options.root, 'release-report.json');
    const json = runCli(options, '', ['--json']);
    assert.equal(json.status, 0, json.stderr);
    assert.equal(existsSync(report), false);
    const run = runCli(options, 'release-report.json');
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /\[release\] passed/);
    assert.equal(readFileSync(report, 'utf8'), json.stdout);
});

test('CLI preserves JSON, errors and the failing exit code in report mode', (t) => {
    const options = fixture(t);
    rmSync(join(options.outputDirectory, tourName));
    const report = join(options.root, 'failure.json');
    const run = runCli(options, report, ['--json']);
    assert.equal(run.status, 1);
    assert.equal(JSON.parse(run.stdout).ok, false);
    assert.match(JSON.parse(run.stdout).errors.join('\n'), /missing.*tours\.222/);
    assert.equal(readFileSync(report, 'utf8'), run.stdout);
});

test('CLI keeps reports outside the release even through a directory alias and never overwrites inputs', (t) => {
    const options = fixture(t);
    const alias = join(options.root, 'alias');
    symlinkSync(options.outputDirectory, alias, 'junction');
    for (const directory of [options.outputDirectory, alias]) {
        const report = join(directory, 'tours', 'report.json');
        const run = runCli(options, report);
        assert.equal(run.status, 1);
        assert.match(run.stderr, /outside.*build/i);
        assert.equal(existsSync(report), false);
    }
    const input = join(options.root, required[3]);
    const before = readFileSync(input);
    assert.equal(runCli(options, input).status, 1);
    assert.deepEqual(readFileSync(input), before);
});
