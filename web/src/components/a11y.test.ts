import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { srOnly } from './a11y';

// In MUI's sx, a width or height of 1 or less is a fraction (1 = 100%), not pixels. A hidden
// screen-reader block at 100% width hangs past the screen edge and lets the page scroll sideways.
describe('srOnly', () => {
  it('is 1px by 1px, not 100% wide', () => {
    expect(srOnly.width).toBe('1px');
    expect(srOnly.height).toBe('1px');
  });

  it('no absolutely positioned sx block uses width: 1 or height: 1', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && !/\.test\./.test(f)) files.push(p);
      }
    };
    walk(join(__dirname, '..'));
    const bad = files.filter((f) => /position: 'absolute',[^}]*\b(width|height): 1\b(?!\.)/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
