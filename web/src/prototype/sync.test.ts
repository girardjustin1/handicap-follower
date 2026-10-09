/**
 * Keeps Storybook and the prototype in lockstep. Fails when a screen exists in
 * one place but not the other.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROTOTYPE_TITLE, SCREENS } from './manifest';
import { SCREEN_STATUS } from '../docs/status';
import { EDGES, NODES } from '../docs/flowMapData';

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
const flowFiles = readdirSync(path.join(src, 'flows')).filter((f) => f.endsWith('.stories.tsx'));
const flowSource = (f: string) => readFileSync(path.join(src, 'flows', f), 'utf8');
const preview = readFileSync(path.join(src, '../.storybook/preview.tsx'), 'utf8');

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

  it('Prototype stories are titled PROTOTYPE_TITLE (the Screen tracker links to them)', () => {
    expect(prototypeStories).toContain(`title: '${PROTOTYPE_TITLE}'`);
  });

  it.each(SCREENS.map((s) => s.id))('manifest %s has a Prototype story', (id) => {
    expect(prototypeStories, `Prototype.stories.tsx has no "export const ${id} = at('${id}')"`).toContain(`export const ${id} = at('${id}')`);
  });
});

describe('Overview pages stay true to the code', () => {
  it.each(screenFiles)('%s has a status in src/docs/status.ts', (file) => {
    expect(SCREEN_STATUS[file], `add ${file} to SCREEN_STATUS in src/docs/status.ts`).toBeDefined();
  });

  it('status.ts lists only screens that exist', () => {
    expect(Object.keys(SCREEN_STATUS).filter((f) => !screenFiles.includes(f))).toEqual([]);
  });

  it.each(screenFiles)('%s is on the flow map', (file) => {
    expect(NODES.map((n) => n.file), `add ${file} to NODES in src/docs/flowMapData.ts`).toContain(file);
  });

  it.each(EDGES.map((e) => [`${e.from} → ${e.to}`, e] as const))('flow map link %s still exists in App.tsx', (_, e) => {
    expect(NODES.map((n) => n.id)).toContain(e.from);
    expect(NODES.map((n) => n.id)).toContain(e.to);
    expect(app, `App.tsx no longer uses ${e.via}`).toContain(e.via);
  });

  it('the Icons page lists exactly the icons the app imports', () => {
    const icons = (text: string) => [...text.matchAll(/from '@mui\/icons-material\/(\w+)'/g)].map((m) => m[1]);
    const appIcons = new Set(
      (readdirSync(src, { recursive: true }) as string[])
        .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('docs'))
        .flatMap((f) => icons(readFileSync(path.join(src, f), 'utf8'))),
    );
    const listed = new Set(icons(readFileSync(path.join(src, 'docs/icons.ts'), 'utf8')));
    expect([...appIcons].filter((i) => !listed.has(i)), 'missing from src/docs/icons.ts').toEqual([]);
    expect([...listed].filter((i) => !appIcons.has(i)), 'no longer used by the app').toEqual([]);
  });
});

describe('Flows are made of real screen stories', () => {
  it('there are flows', () => {
    expect(flowFiles.length).toBeGreaterThan(0);
  });

  it.each(flowFiles)('%s is titled Flows/<Name> and uses flowMeta', (f) => {
    const s = flowSource(f);
    const m = s.match(/export default \{\s*title: 'Flows\/([^/']+)',\s*\.\.\.flowMeta\(/);
    expect(m, `${f} must be "export default { title: 'Flows/<Name>', ...flowMeta(…) } satisfies Meta"`).not.toBeNull();
    expect(preview, `add '${m![1]}' to the Flows order in .storybook/preview.tsx`).toContain(`'${m![1]}'`);
    expect(s, `${f} needs a literal tags: ['autodocs'] so its Docs page lists the steps`).toContain(`tags: ['autodocs']`);
  });

  it.each(flowFiles)('%s only steps through existing screen stories', (f) => {
    const s = flowSource(f);
    const imports = new Map([...s.matchAll(/import \* as (\w+) from '\.\.\/screens\/(\w+)\.stories'/g)].map((m) => [m[1], m[2]]));
    expect(imports.size, `${f} must import screen stories from '../screens/'`).toBeGreaterThan(0);
    for (const file of imports.values()) expect(screenFiles, `${file} is not a screen in src/screens`).toContain(file);
    const steps = [...s.matchAll(/export const (\w+): Story = \{\s*\.\.\.(\w+)\.(\w+),/g)];
    expect(steps.length, `every step in ${f} must spread a screen story: { ...Screen.Story, name: '1 · …' }`).toBe([...s.matchAll(/^export const /gm)].length);
    for (const [, step, ns, story] of steps) {
      const file = imports.get(ns);
      expect(file, `${step}: ${ns} is not imported from '../screens/'`).toBeDefined();
      expect(storyFile(file!), `${step}: ${file}.stories.tsx has no export "${story}"`).toMatch(new RegExp(`export const ${story}\\b`));
    }
  });

  it.each(flowFiles)('%s numbers its steps 1, 2, 3… and matches its step list', (f) => {
    const s = flowSource(f);
    const names = [...s.matchAll(/name: '(\d+) · ([^']+)'/g)];
    expect(names.map((m) => Number(m[1]))).toEqual(names.map((_, i) => i + 1));
    const list = s.match(/flowMeta\('[^']*',\s*\[([\s\S]*?)\]\)/);
    expect(list, `${f}: flowMeta needs a summary and a step list`).not.toBeNull();
    const described = [...list![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(described).toEqual(names.map((m) => m[2]));
  });
});
