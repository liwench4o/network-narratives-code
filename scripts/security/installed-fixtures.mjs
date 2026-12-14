// Test-only, offline fixture preparation. Never writes to the source installation.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const count = (text, needle) => text.split(needle).length - 1;
function fail(message) {
    throw new Error(`[security-test-fixture] ${message}; finish dependency installation before running these tests`);
}

// The manifest hashes are frozen against official publications. An installed
// repaired file may be reversed only after its complete repaired hash matches;
// the resulting original must also match the independently pinned original hash.
function originalBytes(bytes, file, label) {
    const current = digest(bytes);
    if (current === file.beforeSha256) return bytes;
    if (current !== file.afterSha256) fail(`Unrecognized content: ${label}`);
    let original = bytes.toString('utf8');
    for (const operation of [...file.replacements].reverse()) {
        if (count(original, operation.after) !== operation.count || count(original, operation.before) !== 0) {
            fail(`Unexpected reverse replacement count: ${label}`);
        }
        original = original.split(operation.after).join(operation.before);
    }
    const restored = Buffer.from(original);
    if (digest(restored) !== file.beforeSha256) fail(`Original hash mismatch after reversal: ${label}`);
    return restored;
}

export function snapshotOriginalPackages(sourceRoot, manifest) {
    const installation = realpathSync(join(resolve(sourceRoot), 'node_modules'));
    const originals = new Map();
    const visited = new Set();
    function within(path) {
        const actual = realpathSync(path);
        const rel = relative(installation, actual);
        if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
            fail(`Path leaves source installation: ${path}`);
        return actual;
    }
    function inspect(path) {
        const directory = within(path);
        if (visited.has(directory)) return;
        visited.add(directory);
        const metadataPath = join(directory, 'package.json');
        if (existsSync(metadataPath)) {
            const metadata = readFileSync(within(metadataPath));
            const pkg = JSON.parse(metadata);
            const key = `${pkg.name}@${pkg.version}`;
            const spec = manifest.packages[key];
            if (spec) {
                if (digest(metadata) !== spec.packageJsonSha256) fail(`Unrecognized content: ${key}/package.json`);
                const files = new Map([['package.json', metadata]]);
                for (const file of spec.files) {
                    files.set(
                        file.path,
                        originalBytes(readFileSync(within(join(directory, file.path))), file, `${key}/${file.path}`),
                    );
                }
                // Validate duplicate installed copies too; retain one immutable snapshot
                // of each exact publication, independent of npm's hoisting decisions.
                if (!originals.has(key)) originals.set(key, files);
            }
        }
        const nested = join(directory, 'node_modules');
        if (existsSync(nested)) walk(nested);
    }
    function walk(path) {
        const directory = within(path);
        for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
            a.name.localeCompare(b.name),
        )) {
            if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
            const child = within(join(directory, entry.name));
            if (!statSync(child).isDirectory()) continue;
            if (entry.name.startsWith('@')) {
                for (const scoped of readdirSync(child, { withFileTypes: true })) {
                    if (scoped.isDirectory() || scoped.isSymbolicLink()) inspect(join(child, scoped.name));
                }
            } else inspect(child);
        }
    }
    walk(installation);
    for (const key of Object.keys(manifest.packages)) {
        if (!originals.has(key)) fail(`Required exact fixture publication is absent: ${key}`);
    }
    return originals;
}

export function writeOriginalPackage(originals, key, destination) {
    const files = originals.get(key);
    if (!files) throw new Error(`Missing verified fixture ${key}`);
    for (const [relativePath, bytes] of files) {
        const path = join(destination, relativePath);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, bytes);
    }
}
