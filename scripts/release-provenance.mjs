import { createHash, randomUUID } from 'node:crypto';
import {
    existsSync,
    readFileSync,
    readdirSync,
    realpathSync,
    statSync,
    writeFileSync,
    renameSync,
    rmSync,
} from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const MANIFEST_PATH = 'public/vistorian2/source-manifest.json';
const SIDECAR = 'release-provenance.json';
const REQUIRED_SOURCES = [
    'public/vistorian2/lib/netpanorama-template-viewer/index.js',
    'public/vistorian2/templates/nodelink.json',
];
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const portable = (path) => path.split(sep).join('/');

function fileIdentity(path, label) {
    if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`missing ${label}: ${path}`);
    const bytes = readFileSync(path);
    return { sha256: sha256(bytes), bytes: bytes.length };
}

export function verifySourceManifest({ root, manifestPath = join(root, MANIFEST_PATH) }) {
    const manifestIdentity = fileIdentity(manifestPath, 'source manifest');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.assets))
        throw new Error('unsupported source manifest schema');
    if (
        manifest.assets.length !== REQUIRED_SOURCES.length ||
        REQUIRED_SOURCES.some((path) => manifest.assets.filter((asset) => asset.sourcePath === path).length !== 1)
    ) {
        throw new Error('source manifest must include each required source exactly once');
    }
    const assets = manifest.assets.map((asset) => {
        if (
            !/^[a-f0-9]{64}$/.test(asset.sha256) ||
            !Number.isSafeInteger(asset.bytes) ||
            asset.bytes < 1 ||
            asset.outputPath !== asset.sourcePath.slice('public/'.length)
        ) {
            throw new Error(`invalid source identity or output mapping: ${asset.sourcePath}`);
        }
        const identity = fileIdentity(join(root, asset.sourcePath), 'source file');
        if (identity.sha256 !== asset.sha256 || identity.bytes !== asset.bytes) {
            throw new Error(
                `source checksum mismatch: ${asset.sourcePath}; expected ${asset.sha256}, observed ${identity.sha256}. Review and explicitly update the local manifest for intentional source changes.`,
            );
        }
        return { id: asset.id, sourcePath: asset.sourcePath, outputPath: asset.outputPath, ...identity };
    });
    return {
        manifest: {
            path: portable(relative(root, manifestPath)),
            ...manifestIdentity,
            upstreamBaseline: manifest.upstreamBaseline,
            localSnapshot: manifest.localSnapshot,
        },
        assets,
    };
}

function distributionFiles(outputDirectory, prefix = '') {
    if (!existsSync(outputDirectory) || !statSync(outputDirectory).isDirectory())
        throw new Error(`missing build distribution: ${outputDirectory}`);
    const files = [];
    for (const entry of readdirSync(outputDirectory, { withFileTypes: true })) {
        const path = prefix + entry.name;
        if (entry.isSymbolicLink()) throw new Error(`distribution contains a symbolic link: ${path}`);
        if (path === SIDECAR) continue;
        if (entry.isDirectory()) files.push(...distributionFiles(join(outputDirectory, entry.name), `${path}/`));
        else if (entry.isFile())
            files.push({ path, ...fileIdentity(join(outputDirectory, entry.name), 'distribution file') });
    }
    return files.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
}

function collectToolVersions(root) {
    const npm = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], {
        cwd: root,
        encoding: 'utf8',
    });
    if (npm.error || npm.status !== 0)
        throw new Error(`unable to record npm version: ${npm.error?.message ?? npm.stderr}`);
    return {
        node: process.versions.node,
        npm: npm.stdout.trim(),
        webpack: JSON.parse(readFileSync(join(root, 'node_modules/webpack/package.json'), 'utf8')).version,
        typescript: JSON.parse(readFileSync(join(root, 'node_modules/typescript/package.json'), 'utf8')).version,
    };
}

export function createReleaseProvenance({ root, outputDirectory, manifestPath, toolVersions }) {
    const source = verifySourceManifest({ root, manifestPath });
    const files = distributionFiles(outputDirectory);
    const resources = source.assets.map((asset) => {
        const output = files.find((file) => file.path === asset.outputPath);
        if (!output) throw new Error(`missing built distribution resource: ${asset.outputPath}`);
        if (!output.bytes) throw new Error(`empty built distribution resource: ${asset.outputPath}`);
        return { id: asset.id, source: { path: asset.sourcePath, sha256: asset.sha256, bytes: asset.bytes }, output };
    });
    const packageInfo = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const observedVersions = toolVersions ?? collectToolVersions(root);
    if (
        ['node', 'npm', 'webpack', 'typescript'].some(
            (name) => typeof observedVersions[name] !== 'string' || !observedVersions[name],
        )
    ) {
        throw new Error('missing required build tool version');
    }
    const versions = Object.fromEntries(
        Object.entries(observedVersions).sort(([left], [right]) => left.localeCompare(right)),
    );
    return {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        description:
            'Observed local source and distribution identities. This record does not assert upstream equivalence, a complete patch history, or reproducibility from the historical upstream revision. JavaScript output may be transformed by the build.',
        sourceManifest: source.manifest,
        resources,
        lockfile: { path: 'package-lock.json', ...fileIdentity(join(root, 'package-lock.json'), 'lockfile') },
        package: {
            name: packageInfo.name,
            version: packageInfo.version,
            declaredPackageManager: packageInfo.packageManager,
            declaredEngines: packageInfo.engines,
        },
        tools: {
            versions,
            versionRecordSha256: sha256(JSON.stringify(versions)),
            hashDefinition:
                'SHA-256 of JSON.stringify(versions) with version keys sorted lexically; identifies this version record, not executable binaries.',
        },
        distribution: {
            files,
            bytes: files.reduce((sum, file) => sum + file.bytes, 0),
            sha256: sha256(JSON.stringify(files)),
            hashDefinition:
                'SHA-256 of JSON.stringify(files), sorted lexically by relative path; release-provenance.json itself is excluded.',
        },
    };
}

export function writeReleaseProvenance(options) {
    const result = createReleaseProvenance(options);
    const temporary = join(options.outputDirectory, `.release-provenance-${randomUUID()}.tmp`);
    try {
        writeFileSync(temporary, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' });
        // Rename replaces the directory entry instead of following a concurrent sidecar symlink.
        renameSync(temporary, join(options.outputDirectory, SIDECAR));
    } finally {
        rmSync(temporary, { force: true });
    }
    return result;
}

function main() {
    const args = process.argv.slice(2);
    const mode = args[0];
    if (!['verify', 'write'].includes(mode))
        throw new Error('usage: release-provenance.mjs verify|write [--root PATH] [--manifest PATH]');
    const rootIndex = args.indexOf('--root');
    const root = resolve(rootIndex >= 0 ? args[rootIndex + 1] : fileURLToPath(new URL('..', import.meta.url)));
    const manifestIndex = args.indexOf('--manifest');
    const options = {
        root,
        manifestPath: manifestIndex >= 0 ? resolve(args[manifestIndex + 1]) : join(root, MANIFEST_PATH),
        outputDirectory: resolve(root, process.env.BUILD_DIR || 'dist'),
    };
    const result = mode === 'verify' ? verifySourceManifest(options) : writeReleaseProvenance(options);
    console.log(
        `[provenance] ${
            mode === 'verify'
                ? `verified ${result.assets.length} local source identities`
                : `wrote ${join(options.outputDirectory, SIDECAR)}`
        }`,
    );
}

if (
    process.argv[1] &&
    existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
    try {
        main();
    } catch (error) {
        console.error(`[provenance] ${error.message}`);
        process.exitCode = 1;
    }
}
