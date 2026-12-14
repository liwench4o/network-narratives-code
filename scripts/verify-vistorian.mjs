import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outputDirectory = resolve(root, process.env.BUILD_DIR || 'dist');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(label, args) {
    console.log(`\n[verify:vistorian] ${label}`);
    const result = spawnSync(npm, args, { cwd: root, stdio: 'inherit' });
    if (result.status !== 0) {
        process.exit(result.status ?? 1);
    }
}

function walk(directory) {
    const files = [];
    if (!existsSync(directory)) return files;
    for (const entry of readdirSync(directory)) {
        const path = join(directory, entry);
        if (statSync(path).isDirectory()) files.push(...walk(path));
        else files.push(path);
    }
    return files;
}

run('legacy security backports', ['run', 'check:patches']);
run('embedded source provenance', ['run', 'check:provenance']);
run('TypeScript', ['run', 'typecheck']);
run('Vitest including the walkthrough and tour registries', ['test', '--', '--run']);
run('production bundle', ['run', 'build-prod']);

const sourceFiles = walk(join(root, 'src')).filter((file) => /\.(ts|tsx|js)$/.test(file));
const source = sourceFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
for (const forbidden of [
    'vistorian-core/src',
    'vistorian_message',
    'networkcube_message',
    'VistorianBridge',
    'legacy-iframe',
    'vistorian-nodelink',
    'main.importData',
    'clearAllDataManagerSessionCaches',
]) {
    if (source.includes(forbidden)) {
        throw new Error(`[verify:vistorian] forbidden legacy bridge reference: ${forbidden}`);
    }
}

for (const required of [
    'vistorian2',
    'vistorian2/lib/netpanorama-template-viewer/index.js',
    'vistorian2/templates/nodelink.json',
]) {
    if (!existsSync(join(outputDirectory, required))) {
        throw new Error(`[verify:vistorian] missing build asset: ${required}`);
    }
}

run('record built artifact provenance', ['run', 'record:provenance']);
console.log('\n[verify:vistorian] all checks passed');
