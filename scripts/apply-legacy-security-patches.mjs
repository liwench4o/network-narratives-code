#!/usr/bin/env node
// Backports only the upstream color-parser fixes listed in the adjacent manifest.
// Run sequentially after dependency installation; this is not a package manager.
import { createHash, randomUUID } from 'node:crypto';
import {
    existsSync,
    lstatSync,
    readFileSync,
    readdirSync,
    realpathSync,
    renameSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const manifest = JSON.parse(readFileSync(new URL('./legacy-security-patches.json', import.meta.url), 'utf8'));
const supportedNames = new Set(['d3-color', 'three', 'vistorian-core']);
const digest = (value) => createHash('sha256').update(value).digest('hex');
function fail(message) {
    throw new Error(`[legacy-security] ${message}`);
}
function count(text, needle) {
    return text.split(needle).length - 1;
}

export function applySecurityPatches({ root = process.cwd(), check = false } = {}) {
    if (manifest.schemaVersion !== 1) fail('Unsupported patch manifest schema');
    const installation = realpathSync(join(resolve(root), 'node_modules'));
    const plans = [];
    const packages = [];
    const visited = new Set();
    function within(path) {
        const actual = realpathSync(path);
        const rel = relative(installation, actual);
        if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) fail(`Path leaves installation: ${path}`);
        return actual;
    }
    function inspect(directory) {
        const actual = within(directory);
        if (visited.has(actual)) return;
        visited.add(actual);
        const metadataPath = join(actual, 'package.json');
        if (existsSync(metadataPath)) {
            const metadata = readFileSync(within(metadataPath));
            const pkg = JSON.parse(metadata);
            if (supportedNames.has(pkg.name)) {
                const key = `${pkg.name}@${pkg.version}`;
                const spec = manifest.packages[key];
                if (!spec)
                    fail(`Unsupported package ${key}; review the upstream release before updating this manifest`);
                if (digest(metadata) !== spec.packageJsonSha256) fail(`Unrecognized content: ${key}/package.json`);
                const entry = { name: pkg.name, version: pkg.version, path: relative(installation, actual), files: [] };
                for (const file of spec.files) {
                    const path = within(join(actual, file.path));
                    const content = readFileSync(path, 'utf8');
                    const current = digest(content);
                    if (current === file.afterSha256) {
                        entry.files.push({
                            path: file.path,
                            state: file.replacements.length ? 'already-patched' : 'upstream-fixed',
                            sha256: current,
                        });
                        continue;
                    }
                    if (current !== file.beforeSha256) fail(`Unrecognized content: ${key}/${file.path}`);
                    let patched = content;
                    for (const operation of file.replacements) {
                        if (
                            count(patched, operation.before) !== operation.count ||
                            count(patched, operation.after) !== 0
                        ) {
                            fail(`Unexpected replacement count: ${key}/${file.path}`);
                        }
                        patched = patched.split(operation.before).join(operation.after);
                        if (
                            count(patched, operation.before) !== 0 ||
                            count(patched, operation.after) !== operation.count
                        ) {
                            fail(`Replacement verification failed: ${key}/${file.path}`);
                        }
                    }
                    if (digest(patched) !== file.afterSha256) fail(`Repaired hash mismatch: ${key}/${file.path}`);
                    plans.push({ path, content, patched });
                    entry.files.push({
                        path: file.path,
                        state: check ? 'needs-patch' : 'patched',
                        sha256: file.afterSha256,
                    });
                }
                packages.push(entry);
            }
        }
        const nested = join(actual, 'node_modules');
        if (existsSync(nested)) walk(nested);
    }
    function walk(directory) {
        const base = within(directory);
        for (const entry of readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            if (entry.name.startsWith('.')) continue;
            const path = join(base, entry.name);
            if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
            if (!statSync(within(path)).isDirectory()) continue;
            if (entry.name.startsWith('@')) {
                for (const child of readdirSync(path, { withFileTypes: true })) {
                    if (child.isDirectory() || child.isSymbolicLink()) inspect(join(path, child.name));
                }
            } else inspect(path);
        }
    }
    walk(installation);
    // Removal or an altered dependency graph must be reviewed, not silently accepted.
    for (const name of supportedNames) {
        if (!packages.some((pkg) => pkg.name === name))
            fail(`Required package ${name} is absent; review the dependency graph`);
    }
    if (check && plans.length)
        fail(`${plans.length} file(s) require security backports; run this script without --check`);
    if (!check) {
        // Validate every target before any writes. Prepare siblings for atomic per-file replacement.
        const staged = [];
        try {
            for (const plan of plans) {
                if (readFileSync(plan.path, 'utf8') !== plan.content)
                    fail(`File changed during preflight: ${plan.path}`);
                const temporary = `${plan.path}.security-${randomUUID()}.tmp`;
                writeFileSync(temporary, plan.patched, { flag: 'wx', mode: lstatSync(plan.path).mode });
                staged.push({ ...plan, temporary });
            }
            for (const plan of staged) renameSync(plan.temporary, plan.path);
        } finally {
            for (const plan of staged) rmSync(plan.temporary, { force: true });
        }
    }
    return { schemaVersion: 1, checked: check, changedFiles: check ? 0 : plans.length, packages };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const args = process.argv.slice(2);
        let root = process.cwd();
        let check = false;
        for (let i = 0; i < args.length; i++) {
            if (args[i] === '--check') check = true;
            else if (args[i] === '--root' && args[i + 1]) root = args[++i];
            else fail(`Unknown or incomplete argument: ${args[i]}`);
        }
        console.log(JSON.stringify(applySecurityPatches({ root, check }), null, 2));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
