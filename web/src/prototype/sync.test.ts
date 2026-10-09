/**
 * Keeps Storybook and the prototype in lockstep. Fails when a screen exists in
 * one place but not the other.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCREENS } from './manifest';

const src = path.resolve(import.meta.dirname, '..');
const storyFile = (file: string) => {
  try {
    return readFileSync(path.join(src, `screens/${file}.stories.tsx`), 'utf8');
  } catch {
    return '';
  }
};
const prototypeStories = readFileSync(path.join(src, 'prototype/Prototype.stories.tsx'), 'utf8');
const app = readFileSync(path.join(src, 'App.tsx'), 'utf8');
const screenFiles = readdirSync(path.join(src, 'screens'))
  .filter((f) => /Screens?\.tsx$/.test(f) && !f.includes('.stories'))
  .map((f) => f.replace('.tsx', ''));

describe('Storybook ⇄ prototype sync', () => {
  it.each(screenFiles)('%s has its own Storybook file under its tab', (file) => {
    const s = storyFile(file);
    expect(s, `missing src/screens/${file}.stories.tsx`).not.toBe('');
    expect(s, `${file}.stories.tsx must render ${file}`).toContain(`from './${file}'`);
    expect(s, `${file}.stories.tsx must be titled 'Screens/<Tab>/…'`).toMatch(/export default \{ title: 'Screens\/[^/']+\/[^']+', \.\.\.screenMeta \}/);
  });

  it.each(screenFiles)('%s is used by the prototype', (file) => {
    expect(app, `${file} is not rendered in App.tsx`).toContain(`from './screens/${file}'`);
  });

  it.each(screenFiles)('%s is in the screen manifest', (file) => {
    expect(SCREENS.map((s) => s.file)).toContain(file);
  });

  it.each(SCREENS.map((s) => [s.id, s] as const))('manifest %s points at a real story', (_, s) => {
    expect(storyFile(s.file), `${s.file}.stories.tsx has no export "${s.story}"`).toMatch(new RegExp(`export const ${s.story}\\b`));
    expect(screenFiles).toContain(s.file);
  });

  it.each(SCREENS.map((s) => s.id))('manifest %s has a Prototype story', (id) => {
    expect(prototypeStories, `Prototype.stories.tsx has no "export const ${id} = at('${id}')"`).toContain(`export const ${id} = at('${id}')`);
  });
});
