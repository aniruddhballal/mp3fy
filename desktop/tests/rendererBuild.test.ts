import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { mergeConfig, resolveConfig } from 'vite';
import rendererConfig from '../vite.renderer.config';

test('production renderer output matches the path loaded by the packaged app', async () => {
  const projectRoot = path.resolve(import.meta.dirname, '..');
  // Forge supplies an output path relative to its project root. A custom Vite
  // renderer root must not move that output into the renderer source directory.
  const config = await resolveConfig(mergeConfig({
    configFile: false,
    root: projectRoot,
    build: { outDir: '.vite/renderer/main_window' },
  }, rendererConfig), 'build');
  assert.equal(path.resolve(config.root, config.build.outDir), path.join(projectRoot, '.vite/renderer/main_window'));
});
