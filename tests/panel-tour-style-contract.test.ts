import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const panelCss = readFileSync(new URL('../src/css/PanelConfiguration.css', import.meta.url), 'utf8');

describe('tour selection appearance contract', () => {
    // Tooltip abstracts and unavailable reasons are tested through Panel rendering
    // in panel-tour-availability.test.ts, rather than matching JSX source strings.
    it('uses transparent backgrounds and muted text for unavailable tours', () => {
        expect(panelCss).toContain('#walkthrough-select .ant-radio-button-wrapper-disabled');
        expect(panelCss).toContain('#walkthrough-select .ant-radio-button-wrapper-disabled .ant-typography');
        expect(panelCss).toContain('color: rgba(0, 0, 0, 0.45) !important');
        expect(panelCss).toContain('background: transparent');
        expect(panelCss).toContain('background: #e6f4ff');
    });

    it('applies the same light-blue hover background to every unselected tour', () => {
        expect(panelCss).toContain(
            '#walkthrough-select .ant-radio-button-wrapper:not(.ant-radio-button-wrapper-checked):hover',
        );
        expect(panelCss).toContain('border-color: #91d5ff');
    });
});
