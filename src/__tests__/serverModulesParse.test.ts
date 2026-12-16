/**
 * Every server module must be parseable by the *Netlify bundler*, not just by
 * Vite.
 *
 * WHY THIS TEST EXISTS
 * --------------------
 * `netlify/functions/utils/serverAuth.mjs` shipped with TypeScript annotations
 * left in a `.mjs` file:
 *
 *   function validateServiceAccount(resolvedProjectId: string): { sa: … } {
 *
 * Every Vitest suite passed, because Vitest transforms the file through Vite's
 * esbuild pipeline, which is perfectly happy to see `.ts` syntax inside `.mjs`.
 * The Netlify bundler (`@netlify/zip-it-and-ship-it` → esbuild with
 * `loader: 'js'`) is not, and it rejected the module:
 *
 *   ERROR: Expected ")" but found ":"
 *   location: { functionName: 'tasks-reassign', bundler: 'nft' }
 *
 * The symptom was every function returning 500 "Could not proxy request" at
 * runtime while the whole test suite was green — the worst possible failure
 * shape. This test closes that gap by parsing each file the way the bundler
 * does, with the `.js` loader and no transformation.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { transformSync } from 'esbuild';

const FUNCTIONS_DIR = path.resolve(__dirname, '../../netlify/functions');

function collectServerFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectServerFiles(full));
      continue;
    }
    if (entry.endsWith('.mjs') || entry.endsWith('.js')) out.push(full);
  }
  return out;
}

describe('server modules parse as plain JavaScript', () => {
  const files = collectServerFiles(FUNCTIONS_DIR);

  it('finds the server modules', () => {
    // Guards against the walker silently returning nothing and the suite
    // passing vacuously.
    expect(files.length).toBeGreaterThan(15);
  });

  for (const file of files) {
    const rel = path.relative(FUNCTIONS_DIR, file).replace(/\\/g, '/');

    it(`${rel} parses with the bundler's loader`, () => {
      const source = readFileSync(file, 'utf8');
      // `loader: 'js'` is what zisi uses for .mjs/.js. Any TypeScript syntax
      // in the file throws here instead of at request time in production.
      expect(() =>
        transformSync(source, {
          loader: 'js',
          format: 'esm',
          sourcefile: file,
        })
      ).not.toThrow();
    });
  }

  it('does not contain TypeScript return annotations', () => {
    // A cheap, readable secondary check: the exact shape that broke us.
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const lines = source.split('\n');
      lines.forEach((line, index) => {
        if (/^\s*(\/\/|\*)/.test(line)) return; // comments are fine
        if (/function\s+\w+\s*\([^)]*\)\s*:\s*[A-Za-z{]/.test(line)) {
          offenders.push(`${path.relative(FUNCTIONS_DIR, file)}:${index + 1}`);
        }
        if (/^\s*(let|const)\s+\w+\s*:\s*(string|number|boolean|unknown|any)\b/.test(line)) {
          offenders.push(`${path.relative(FUNCTIONS_DIR, file)}:${index + 1}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
