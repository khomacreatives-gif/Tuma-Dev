import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const scriptsDirectory = resolve(process.cwd(), 'scripts');
const legacyScripts = [
  {
    filename: 'runCustomerTaskCreationIntegration.cjs',
    expectedMessage: 'This CommonJS integration runner is disabled',
  },
  {
    filename: 'seedTestFixture.cjs',
    expectedMessage: 'This CommonJS fixture seeder is disabled',
  },
];

describe('deprecated CommonJS integration scripts', () => {
  it('documents the TypeScript runner as the authoritative entry point', () => {
    const runner = readFileSync(resolve(scriptsDirectory, 'runCustomerTaskCreationIntegration.ts'), 'utf8');
    const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };

    expect(runner).toContain('scripts/runCustomerTaskCreationIntegration.ts');
    expect(runner).toContain('runAfterPilotConfigurationFixtureValidation');
    expect(Object.values(packageJson.scripts).join('\n')).not.toContain('runCustomerTaskCreationIntegration.cjs');
    expect(Object.values(packageJson.scripts).join('\n')).not.toContain('seedTestFixture.cjs');
  });

  it.each(legacyScripts)('$filename fails before loading services or performing integration actions', ({
    filename,
    expectedMessage,
  }) => {
    const scriptPath = resolve(scriptsDirectory, filename);
    const source = readFileSync(scriptPath, 'utf8');
    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(expectedMessage);
    expect(source).not.toMatch(/firebase-admin/);
    expect(source).not.toMatch(/pilotRef\.set/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/NetlifyDevOrchestrator/);
  });
});
