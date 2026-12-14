import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const rank = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };

function reviewError(reviewBefore, now) {
    const dateOnly = typeof reviewBefore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(reviewBefore);
    const deadline = dateOnly ? Date.parse(reviewBefore) : NaN;
    // Round-trip the UTC date because Date.parse normalizes some impossible days into the next month.
    if (!Number.isFinite(deadline) || new Date(deadline).toISOString().slice(0, 10) !== reviewBefore)
        return 'Review the audit baseline and set reviewBefore to a valid YYYY-MM-DD date.';
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return 'Invalid audit time for baseline review.';
    if (now.getTime() >= deadline)
        return `Audit baseline review expired on ${reviewBefore} at 00:00 UTC. Review the remaining advisories.`;
}

export function evaluateAudit(audit, baseline, { online = false, now = new Date() } = {}) {
    const errors = [];
    if (online) {
        const error = reviewError(baseline?.reviewBefore, now);
        if (error) errors.push(error);
    }
    const remaining = new Map();
    const counts = audit?.metadata?.vulnerabilities;
    if (
        !Number.isSafeInteger(counts?.total) ||
        counts.total < 0 ||
        !Number.isSafeInteger(counts?.critical) ||
        counts.critical < 0 ||
        counts.critical > counts.total ||
        !audit.vulnerabilities ||
        typeof audit.vulnerabilities !== 'object' ||
        Array.isArray(audit.vulnerabilities) ||
        audit.error
    ) {
        errors.push('Audit did not return a complete vulnerability report');
        return { ok: false, errors, remaining: [] };
    }
    const nodes = Object.keys(audit.vulnerabilities);
    if (nodes.length !== counts.total) errors.push('Audit vulnerability count does not match its graph');
    const roots = new Set();
    if (audit.metadata.vulnerabilities.critical > 0) errors.push('Critical vulnerabilities are forbidden');
    for (const [name, vulnerability] of Object.entries(audit.vulnerabilities)) {
        if (
            !vulnerability ||
            !(vulnerability.severity in rank) ||
            !Array.isArray(vulnerability.via) ||
            !vulnerability.via.length
        ) {
            errors.push(`Malformed advisory for ${name}`);
            continue;
        }
        if (vulnerability.severity === 'critical') errors.push(`Critical vulnerability: ${name}`);
        for (const advisory of vulnerability.via) {
            if (typeof advisory === 'string') {
                if (!Object.hasOwn(audit.vulnerabilities, advisory))
                    errors.push(`Missing dependency advisory: ${name} -> ${advisory}`);
                continue;
            }
            if (!advisory?.url || !(advisory.severity in rank)) {
                errors.push(`Malformed advisory for ${name}`);
                continue;
            }
            roots.add(name);
            remaining.set(advisory.url, { url: advisory.url, title: advisory.title, severity: advisory.severity });
            const accepted = baseline?.advisories?.[advisory.url];
            if (!accepted) errors.push(`New advisory requires review: ${advisory.url}`);
            else if (!(accepted.severity in rank) || rank[advisory.severity] > rank[accepted.severity]) {
                errors.push(`Advisory severity increased: ${advisory.url}`);
            }
            if (advisory.severity === 'critical') errors.push(`Critical advisory: ${advisory.url}`);
        }
    }
    // Resolve propagated nodes to a real root; a dependency cycle alone is not a report.
    let changed = true;
    while (changed) {
        changed = false;
        for (const [name, vulnerability] of Object.entries(audit.vulnerabilities)) {
            if (
                !roots.has(name) &&
                Array.isArray(vulnerability?.via) &&
                vulnerability.via.some((via) => typeof via === 'string' && roots.has(via))
            ) {
                roots.add(name);
                changed = true;
            }
        }
    }
    for (const name of nodes) if (!roots.has(name)) errors.push(`Advisory has no reachable root: ${name}`);
    if (audit.metadata.vulnerabilities.total > 0 && remaining.size === 0) errors.push('Audit omitted root advisories');
    return {
        ok: errors.length === 0,
        errors: [...new Set(errors)],
        remaining: [...remaining.values()],
        counts: audit.metadata.vulnerabilities,
    };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const baseline = JSON.parse(readFileSync(new URL('./audit-baseline.json', import.meta.url), 'utf8'));
        const args = process.argv.slice(2);
        const inputIndex = args.indexOf('--input');
        let raw;
        if (inputIndex >= 0) raw = readFileSync(args[inputIndex + 1], 'utf8');
        else {
            const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
            const result = spawnSync(npm, ['audit', '--json'], {
                encoding: 'utf8',
                timeout: 120000,
                maxBuffer: 8 * 1024 * 1024,
            });
            if (result.error || ![0, 1].includes(result.status))
                throw new Error(result.error?.message || result.stderr || 'npm audit failed');
            raw = result.stdout;
        }
        const report = evaluateAudit(JSON.parse(raw), baseline, { online: inputIndex < 0 });
        console.log(JSON.stringify(report, null, 2));
        if (!report.ok) process.exitCode = 1;
    } catch (error) {
        console.error(`[audit] ${error.message}`);
        process.exitCode = 1;
    }
}
