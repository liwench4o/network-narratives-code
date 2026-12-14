import { readFileSync } from 'node:fs';
import { parse } from 'postcss';
import { describe, expect, it } from 'vitest';
import { elements } from './helpers/elements';
import { marieApp } from './helpers/marie-app';

const stylesheet = parse(readFileSync(new URL('../src/css/App.css', import.meta.url), 'utf8'));
const style: Record<string, string> = {};
stylesheet.walkRules('.slide-caption-scroll', (rule) => {
    rule.walkDecls((decl) => {
        style[decl.prop] = decl.value;
    });
});

function captionRegion() {
    const { app } = marieApp();
    return elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption')!;
}

describe('walkthrough captions', () => {
    it('reserves three full line boxes at the existing text size, independently of viewport height', () => {
        const caption = captionRegion();
        const classes = caption.props.className.split(/\s+/);
        expect(classes).toEqual(expect.arrayContaining(['slide-caption-scroll', 'text-2xl']));
        expect(classes.some((name: string) => /^p[ytb]?-/.test(name))).toBe(false);
        expect(style.height).toBe('3lh');
        expect(style['max-height']).toBeUndefined();
    });

    it('shares extra height equally above and below short text without shrinking longer text', () => {
        const caption = captionRegion();
        expect(caption.props.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex', 'flex-col']));
        expect(caption.props.children.props.className.split(/\s+/)).toEqual(
            expect.arrayContaining(['my-auto', 'shrink-0', 'font-bold', 'whitespace-pre-line']),
        );
    });

    it('keeps longer captions keyboard-scrollable and wraps unbroken names', () => {
        const caption = captionRegion();
        expect(caption.props.role).toBe('region');
        expect(caption.props.tabIndex).toBe(0);
        expect(caption.props.className.split(/\s+/)).toContain('overflow-y-auto');
        expect(style['overflow-wrap']).toBe('anywhere');
        expect(style['scrollbar-gutter']).toBe('stable');
        expect(style['scrollbar-width']).toBe('thin');
    });
});
