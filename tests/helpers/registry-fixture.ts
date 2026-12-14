import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** Run the JSON validator on a disposable copy with no application sources. */
export function validateRegistryFixture(edit?: (folder: string) => void) {
    const cwd = mkdtempSync(join(tmpdir(), 'tour-registry-'));
    try {
        const folder = join(cwd, 'assets/walkthroughs');
        cpSync('assets/walkthroughs', folder, { recursive: true });
        edit?.(folder);
        const result = spawnSync(process.execPath, [resolve('scripts/validate-walkthrough-registry.mjs')], {
            cwd,
            encoding: 'utf8',
        });
        if (result.error) throw result.error;
        return result;
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}
