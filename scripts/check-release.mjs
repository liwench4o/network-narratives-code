import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';

const APP_ORIGIN = 'https://release-check.invalid';
const GZIP_LEVEL = 6;
const ENTRIES = [
    ['index', 'index.html'],
    ['tours', 'tours/index.html'],
];
const WORKERS = ['editor.worker.js', 'json.worker.js'];
const REQUIRED = [
    'vistorian2/lib/netpanorama-template-viewer/index.js',
    'vistorian2/templates/nodelink.json',
    'assets/data/marie-boucher/marieboucher.csv',
    'assets/walkthroughs/walkthrough-list.json',
    ...WORKERS,
];
const HASHED_ASSET = /^(?:js\/[^/]+\.[a-f0-9]{12}\.js|css\/[^/]+\.[a-f0-9]{12}\.css)$/;
const OS_METADATA = /(?:^|\/)(?:\.DS_Store|\._[^/]*)(?:\/|$)/;
const ENV_FILE = /(?:^|\/)\.env(?:\.|$)/;

function walkFiles(directory, errors, prefix = '') {
    if (!existsSync(directory)) {
        errors.push(`missing directory: ${directory}`);
        return [];
    }
    const files = [];
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const name = prefix + entry.name;
        if (entry.isSymbolicLink()) errors.push(`symbolic link is not a self-contained release asset: ${name}`);
        else if (entry.isDirectory()) files.push(...walkFiles(join(directory, entry.name), errors, `${name}/`));
        else if (entry.isFile()) files.push(name);
    }
    return files.sort();
}

function decodeAttribute(value) {
    return value.replace(/&(?:amp|quot|apos|#\d+|#x[a-f0-9]+);/gi, (entity) => {
        const named = { '&amp;': '&', '&quot;': '"', '&apos;': "'" };
        if (named[entity.toLowerCase()]) return named[entity.toLowerCase()];
        const number = entity.slice(2, -1);
        return String.fromCodePoint(number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number));
    });
}

// Webpack emits ordinary script/link tags. This deliberately needs no browser or new dependency.
function htmlAssets(html) {
    const references = [];
    for (const match of html.matchAll(/<(script|link)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
        const attributes = {};
        for (const attribute of match[2].matchAll(/([^\s=/'">]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
            attributes[attribute[1].toLowerCase()] = decodeAttribute(attribute[2] ?? attribute[3] ?? attribute[4]);
        }
        if (match[1].toLowerCase() === 'script' && attributes.src) {
            references.push({ url: attributes.src, kind: 'js' });
        } else if (
            attributes.href &&
            (/\.(?:js|css)(?:[?#]|$)/i.test(attributes.href) ||
                /^(?:stylesheet|modulepreload)$/i.test(attributes.rel ?? '') ||
                /^(?:script|style)$/i.test(attributes.as ?? ''))
        ) {
            const stylesheet =
                /^(?:stylesheet)$/i.test(attributes.rel ?? '') || attributes.as?.toLowerCase() === 'style';
            const script =
                attributes.rel?.toLowerCase() === 'modulepreload' || attributes.as?.toLowerCase() === 'script';
            references.push({
                url: attributes.href,
                kind: stylesheet ? 'css' : script || /\.js(?:[?#]|$)/i.test(attributes.href) ? 'js' : 'css',
            });
        }
    }
    return references;
}

function localAssetPath(reference, documentUrl, assetBase, errors, entry, kind) {
    let url;
    try {
        url = new URL(reference, documentUrl);
    } catch {
        errors.push(`${entry}: invalid asset URL ${reference}`);
        return;
    }
    if (/[?#]/.test(reference))
        errors.push(`${entry}: query or fragment is forbidden on generated assets: ${reference}`);
    if (url.origin !== assetBase.origin || !url.pathname.startsWith(assetBase.pathname)) {
        errors.push(`${entry}: asset origin/prefix differs from ASSET_PATH ${assetBase.href}: ${reference}`);
        return;
    }
    let path;
    try {
        path = decodeURIComponent(url.pathname.slice(assetBase.pathname.length));
    } catch {
        errors.push(`${entry}: invalid encoded path: ${reference}`);
        return;
    }
    if (
        !path ||
        path.startsWith('/') ||
        /[\\\0]/.test(path) ||
        path.split('/').some((part) => part === '.' || part === '..')
    ) {
        errors.push(`${entry}: unsafe asset path: ${reference}`);
        return;
    }
    if (!HASHED_ASSET.test(path))
        errors.push(`${entry}: generated JS/CSS must have a 12-character content hash: ${path}`);
    if (!path.endsWith(`.${kind}`)) errors.push(`${entry}: asset type mismatch, expected ${kind}: ${path}`);
    return path;
}

export function inspectRelease({ root, outputDirectory, assetPath = '/', appBasePath = '/', budgets }) {
    const errors = [];
    const output = resolve(outputDirectory);
    const assets = new Map();
    const paths = walkFiles(output, errors);
    for (const path of paths) {
        if (ENV_FILE.test(path)) {
            errors.push(`Environment files must not be published: ${path}`);
            continue;
        }
        if (OS_METADATA.test(path)) errors.push(`OS metadata must not be published: ${path}`);
        const contents = readFileSync(join(output, path));
        if (/^assets\/images\/tour-[^/]+\.png$/.test(path)) {
            const original = join(root, path);
            if (!existsSync(original)) errors.push(`Missing source diagram: ${path}`);
            else if (!contents.equals(readFileSync(original)))
                errors.push(`Tour diagram bytes differ from source: ${path}`);
        }
        assets.set(path, { path, bytes: contents.length, gzipBytes: gzipSync(contents, { level: GZIP_LEVEL }).length });
        if (path.endsWith('.map')) errors.push(`public source map file: ${path}`);
        if (/\.(?:js|css)$/.test(path)) {
            // Catch line-end JS directives (including after code) and CSS block directives.
            if (
                /\/\/[#@]\s*sourceMappingURL\s*=\s*[^\s"'`]+\s*$|\/\*[#@]\s*sourceMappingURL\s*=\s*[^\s"'`*]+\s*\*\//m.test(
                    contents.toString('utf8'),
                )
            ) {
                errors.push(`public source map directive: ${path}`);
            }
            if (!path.startsWith('vistorian2/') && !WORKERS.includes(path) && !HASHED_ASSET.test(path)) {
                errors.push(`generated JS/CSS must have a 12-character content hash: ${path}`);
            }
        }
    }
    const requireAsset = (path, context) => {
        const asset = assets.get(path);
        if (!asset) errors.push(`${context}: missing asset ${path}`);
        else if (!asset.bytes) errors.push(`${context}: empty asset ${path}`);
        return asset;
    };
    for (const path of REQUIRED) requireAsset(path, 'required release resource');
    for (const [source, destination] of [
        ['assets', 'assets'],
        ['public/vistorian2', 'vistorian2'],
    ]) {
        for (const path of walkFiles(join(root, source), errors)) {
            const outputPath = `${destination}/${path}`;
            if (OS_METADATA.test(path) || ENV_FILE.test(path)) continue;
            requireAsset(outputPath, 'copied resource');
        }
    }
    const assetBase = new URL(assetPath.endsWith('/') ? assetPath : `${assetPath}/`, APP_ORIGIN);
    const appBase = new URL(appBasePath.endsWith('/') ? appBasePath : `${appBasePath}/`, APP_ORIGIN);
    const entries = [];
    for (const [name, htmlPath] of ENTRIES) {
        const entry = {
            name,
            html: htmlPath,
            assets: [],
            bytes: 0,
            gzipBytes: 0,
            budgetBytes: budgets?.[name] ?? null,
        };
        entries.push(entry);
        if (!Number.isSafeInteger(entry.budgetBytes) || entry.budgetBytes <= 0)
            errors.push(`${name}: missing or invalid initial gzip budget`);
        if (!requireAsset(htmlPath, name)) continue;
        const html = readFileSync(join(output, htmlPath), 'utf8');
        if (/<base\b/i.test(html)) errors.push(`${name}: a base element would change deployment URL resolution`);
        const references = htmlAssets(html);
        if (!references.some((reference) => reference.kind === 'js'))
            errors.push(`${name}: HTML has no external script`);
        if (!references.some((reference) => reference.kind === 'css')) errors.push(`${name}: HTML has no stylesheet`);
        const seen = new Set();
        for (const reference of references) {
            const path = localAssetPath(
                reference.url,
                new URL(htmlPath, appBase),
                assetBase,
                errors,
                name,
                reference.kind,
            );
            if (!path || seen.has(path)) continue;
            seen.add(path);
            const asset = requireAsset(path, name);
            if (!asset) continue;
            entry.assets.push(asset);
            entry.bytes += asset.bytes;
            entry.gzipBytes += asset.gzipBytes;
        }
        if (Number.isSafeInteger(entry.budgetBytes) && entry.gzipBytes > entry.budgetBytes) {
            errors.push(`${name}: initial gzip ${entry.gzipBytes} B exceeds budget ${entry.budgetBytes} B`);
        }
    }
    const totals = [...assets.values()].reduce(
        (sum, asset) => ({
            files: sum.files + 1,
            bytes: sum.bytes + asset.bytes,
            gzipBytes: sum.gzipBytes + asset.gzipBytes,
        }),
        { files: 0, bytes: 0, gzipBytes: 0 },
    );
    return {
        ok: errors.length === 0,
        outputDirectory: output,
        appBasePath,
        assetPath,
        gzipLevel: GZIP_LEVEL,
        initialDefinition:
            'Unique JS/CSS files referenced by each emitted HTML entry; excludes lazy chunks, data, images, workers and external requests.',
        entries,
        totals,
        errors: [...new Set(errors)],
    };
}

function writeReport(path, outputDirectory, json) {
    // Check the actual parent in case an alias points into the artifact.
    const report = join(realpathSync(dirname(path)), basename(path));
    const output = existsSync(outputDirectory) ? realpathSync(outputDirectory) : outputDirectory;
    const location = relative(output, report);
    if (!isAbsolute(location) && !location.startsWith('..' + sep)) {
        throw new Error('RELEASE_REPORT_PATH must be outside the build directory');
    }
    writeFileSync(report, json + '\n', { flag: 'wx' });
}

function main() {
    const args = process.argv.slice(2);
    const rootIndex = args.indexOf('--root');
    const root = resolve(rootIndex >= 0 ? args[rootIndex + 1] : fileURLToPath(new URL('..', import.meta.url)));
    const require = createRequire(import.meta.url);
    const { deploymentPaths } = require(join(root, 'config/deployment.cjs'));
    const budgets = JSON.parse(readFileSync(new URL('./release-budgets.json', import.meta.url), 'utf8'));
    const result = inspectRelease({
        root,
        outputDirectory: resolve(root, process.env.BUILD_DIR || 'dist'),
        ...deploymentPaths(),
        budgets: budgets.maxInitialGzipBytes,
    });
    const json = JSON.stringify(result, null, 2);
    const report = process.env.RELEASE_REPORT_PATH;
    if (report) writeReport(resolve(root, report), result.outputDirectory, json);
    if (args.includes('--json')) console.log(json);
    else {
        for (const entry of result.entries)
            console.log(
                `[release] ${entry.name}: ${entry.assets.length} initial JS/CSS files, ${entry.bytes} B raw, ${entry.gzipBytes} B gzip / ${entry.budgetBytes} B budget`,
            );
        console.log(
            `[release] complete artifact: ${result.totals.files} files, ${result.totals.bytes} B raw, ${result.totals.gzipBytes} B gzip (sum of individual files)`,
        );
        for (const error of result.errors) console.error(`[release] ${error}`);
        console.log(`[release] ${result.ok ? 'passed' : 'failed'}`);
    }
    if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
    try {
        main();
    } catch (error) {
        const result = { ok: false, errors: [error.message] };
        if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
        else console.error(`[release] ${error.message}`);
        process.exitCode = 1;
    }
}
