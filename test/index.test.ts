import { describe, it, expect, beforeEach, vi } from 'vitest';
import { verifyConditions } from '../src/index.js';
import type { PluginContext } from '@vmvarela/semantic-release-shared';

const validConfig = {
  tap_repo: 'vmvarela/homebrew-tap',
  formula_template: 'formula.rb.hbs',
  assets: ['my-cli-x86_64-macos', 'my-cli-aarch64-macos'],
};

const context: PluginContext = {
  logger: { log: vi.fn(), error: vi.fn() },
  nextRelease: { version: '1.0.0' },
  branch: { name: 'main' },
  repositoryUrl: 'https://github.com/vmvarela/my-cli.git',
  env: {},
  cwd: '/tmp/test',
};

describe('homebrew', () => {
  describe('verifyConditions', () => {
    beforeEach(() => {
      delete process.env.GH_TOKEN;
      delete process.env.HOMEBREW_TAP_TOKEN;
    });

    it('requires token', async () => {
      await expect(verifyConditions(validConfig, context)).rejects.toThrow(
        /GH_TOKEN or HOMEBREW_TAP_TOKEN required/,
      );
    });

    it('accepts GH_TOKEN', async () => {
      process.env.GH_TOKEN = 'gh_test';
      await expect(verifyConditions(validConfig, context)).resolves.toBeUndefined();
    });

    it('accepts HOMEBREW_TAP_TOKEN', async () => {
      process.env.HOMEBREW_TAP_TOKEN = 'tap_test';
      await expect(verifyConditions(validConfig, context)).resolves.toBeUndefined();
    });

    it('rejects invalid config', async () => {
      await expect(
        verifyConditions({ ...validConfig, assets: [] }, context),
      ).rejects.toThrow();
    });

    it('rejects empty tap_repo', async () => {
      await expect(
        verifyConditions({ ...validConfig, tap_repo: '' }, context),
      ).rejects.toThrow();
    });
  });
});
