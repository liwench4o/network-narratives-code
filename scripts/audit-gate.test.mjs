import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAudit } from './audit-gate.mjs';

const url = 'https://github.com/advisories/GHSA-example';
const baseline = { advisories: { [url]: { severity: 'high' } } };
const audit = (severity = 'high', advisory = url) => ({
    metadata: { vulnerabilities: { total: 1, critical: severity === 'critical' ? 1 : 0 } },
    vulnerabilities: { example: { severity, via: [{ url: advisory, severity, title: 'Known issue' }] } },
});

test('requires online review starting at midnight UTC on reviewBefore, even for a clean audit', () => {
    const reviewed = { ...baseline, reviewBefore: '2028-02-29' };
    const before = { online: true, now: new Date('2028-02-29T02:59:59.999+03:00') };
    const deadline = { online: true, now: new Date('2028-02-29T03:00:00+03:00') };
    assert.equal(evaluateAudit(audit(), reviewed, before).ok, true);
    const clean = { metadata: { vulnerabilities: { total: 0, critical: 0 } }, vulnerabilities: {} };
    const report = evaluateAudit(clean, reviewed, deadline);
    assert.equal(report.ok, false);
    assert.match(report.errors.join(' '), /review.*2028-02-29.*UTC/i);
});

test('rejects missing, malformed and impossible review dates on online runs', () => {
    const options = { online: true, now: new Date('2026-01-01T00:00:00Z') };
    const invalid = [
        undefined,
        null,
        20271231,
        '',
        '2027-2-03',
        '2027-02-29',
        '2027-13-01',
        '2027-12-31T00:00:00Z',
        '+010000-01-01',
    ];
    for (const reviewBefore of invalid) {
        const result = evaluateAudit(audit(), { ...baseline, reviewBefore }, options);
        assert.equal(result.ok, false, String(reviewBefore));
        assert.match(result.errors.join(' '), /reviewBefore.*YYYY-MM-DD/i);
    }
});

test('retains a review error when npm returns an incomplete audit', () => {
    const options = { online: true, now: new Date('2026-12-14T00:00:00Z') };
    const result = evaluateAudit({ error: { message: 'unavailable' } }, baseline, options);
    assert.equal(result.ok, false);
    assert.match(result.errors.join(' '), /reviewBefore/);
    assert.match(result.errors.join(' '), /complete vulnerability report/);
});

test('does not allow an invalid clock to bypass online review', () => {
    const reviewed = { ...baseline, reviewBefore: '2026-11-23' };
    const result = evaluateAudit(audit(), reviewed, { online: true, now: new Date(NaN) });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(' '), /invalid.*time/i);
});

test('reports overdue review alongside new findings and preserves their details', () => {
    const reviewed = { ...baseline, reviewBefore: '2026-11-23' };
    const options = { online: true, now: new Date('2026-12-14T00:00:00Z') };
    const report = evaluateAudit(audit('high', `${url}-new`), reviewed, options);
    assert.equal(report.ok, false);
    assert.match(report.errors.join(' '), /review.*2026-11-23/i);
    assert.match(report.errors.join(' '), /New advisory/);
    assert.deepEqual(report.remaining, [{ url: `${url}-new`, severity: 'high', title: 'Known issue' }]);
    assert.deepEqual(report.counts, { total: 1, critical: 0 });
});

test('keeps offline replay independent of the date while checking advisory changes', () => {
    const old = { ...baseline, reviewBefore: '2001-01-01' };
    assert.equal(evaluateAudit(audit(), old).ok, true);
    assert.equal(evaluateAudit(audit('high', `${url}-new`), old).ok, false);
});

test('keeps documented residual advisories visible while accepting the reviewed baseline', () => {
    const result = evaluateAudit(audit(), baseline);
    assert.equal(result.ok, true);
    assert.equal(result.remaining[0].url, url);
});
test('blocks new advisories instead of ignoring audit exit status', () => {
    assert.equal(evaluateAudit(audit('moderate', `${url}-new`), baseline).ok, false);
});
test('always blocks critical advisories even if a baseline was edited to include one', () => {
    assert.equal(evaluateAudit(audit('critical'), { advisories: { [url]: { severity: 'critical' } } }).ok, false);
});
test('blocks severity increases', () => {
    assert.equal(evaluateAudit(audit(), { advisories: { [url]: { severity: 'moderate' } } }).ok, false);
});
test('does not treat network or malformed audit responses as clean reports', () => {
    for (const value of [
        { error: { message: 'network unavailable' } },
        {},
        null,
        { metadata: { vulnerabilities: {} }, vulnerabilities: {} },
    ]) {
        assert.equal(evaluateAudit(value, baseline).ok, false);
    }
});
test('accepts a complete clean report', () => {
    assert.equal(
        evaluateAudit({ metadata: { vulnerabilities: { total: 0, critical: 0 } }, vulnerabilities: {} }, baseline).ok,
        true,
    );
});
test('rejects dangling, cyclic and scalar vulnerability graphs', () => {
    for (const vulnerabilities of [
        42,
        { a: { severity: 'high', via: ['missing'] } },
        { a: { severity: 'high', via: ['b'] }, b: { severity: 'high', via: ['a'] } },
    ]) {
        assert.equal(
            evaluateAudit(
                {
                    metadata: { vulnerabilities: { total: Object.keys(vulnerabilities).length, critical: 0 } },
                    vulnerabilities,
                },
                baseline,
            ).ok,
            false,
        );
    }
});
test('rejects missing graph entries even when another accepted root remains', () => {
    const value = audit();
    value.vulnerabilities.transitive = { severity: 'high', via: ['missing'] };
    value.metadata.vulnerabilities.total = 2;
    assert.equal(evaluateAudit(value, baseline).ok, false);
});
test('rejects a count mismatch and accepts a complete propagated graph', () => {
    const value = audit();
    value.vulnerabilities.transitive = { severity: 'high', via: ['example'] };
    assert.equal(evaluateAudit(value, baseline).ok, false);
    value.metadata.vulnerabilities.total = 2;
    assert.equal(evaluateAudit(value, baseline).ok, true);
});
