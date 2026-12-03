import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

interface PackageManifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

describe('api deploy manifest', () => {
  it('declares no pnpm workspace: specifiers so Cloud Build npm install succeeds', () => {
    const manifest: PackageManifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );

    const workspaceSpecifiers = Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    }).filter(([, version]) => version.startsWith('workspace:'));

    assert.deepEqual(
      workspaceSpecifiers,
      [],
      'Cloud Build installs apps/api with npm, which rejects workspace: specifiers. Resolve shared code via tsconfig paths so esbuild inlines it instead.',
    );
  });
});
