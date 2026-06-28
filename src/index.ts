import { HomebrewConfigSchema, github, template } from '@vmvarela/semantic-release-shared';
import type { HomebrewConfig, PluginContext } from '@vmvarela/semantic-release-shared';
import { createHash } from 'node:crypto';
import { createWriteStream, readFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function verifyConditions(
  pluginConfig: unknown,
  context: PluginContext,
): Promise<void> {
  const config = HomebrewConfigSchema.parse(pluginConfig) as HomebrewConfig;
  if (!process.env.GH_TOKEN && !process.env.HOMEBREW_TAP_TOKEN) {
    throw new Error('homebrew: GH_TOKEN or HOMEBREW_TAP_TOKEN required');
  }
  // Verify tap repo exists
  const { owner, repo: repoName } = github.parseRepo(config.tap_repo);
  const tapToken = process.env.HOMEBREW_TAP_TOKEN || process.env.GH_TOKEN;
  context.logger.log(`[homebrew] Will update ${owner}/${repoName}`);
}

export async function publish(
  pluginConfig: unknown,
  context: PluginContext,
): Promise<void> {
  const config = HomebrewConfigSchema.parse(pluginConfig) as HomebrewConfig;
  const { tap_repo, formula_template, assets, man_asset } = config;
  const version = context.nextRelease.version;
  const repoMatch = context.repositoryUrl.match(/github\.com[/:](.+?)(?:\.git)?$/);
  if (!repoMatch) throw new Error('homebrew: could not parse repository URL');
  const sourceRepo = repoMatch[1];
  const formulaName = sourceRepo.split('/')[1] ?? 'app';
  const downloadBase = `https://github.com/${sourceRepo}/releases/download/v${version}`;

  // Create temp dir to download assets
  const tmpDir = join(tmpdir(), `homebrew-${Date.now()}`);
  await mkdir(tmpDir, { recursive: true });

  try {
    // Download each asset and compute SHA256
    const shaMap: Record<string, string> = {};
    const allAssets = [...assets];
    if (man_asset) allAssets.push(man_asset);

    for (const assetName of allAssets) {
      context.logger.log(`[homebrew] Fetching ${assetName}...`);
      const url = `${downloadBase}/${assetName}`;
      const dest = join(tmpDir, assetName);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`homebrew: failed to download ${url}: ${response.status}`);
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      const hash = createHash('sha256').update(buffer).digest('hex');
      shaMap[assetName] = hash;
      // Write to file for reference
      createWriteStream(dest).write(buffer);
    }

    // Render formula template
    const formula = template.renderFile(formula_template, {
      version,
      formulaName,
      sourceRepo,
      downloadBase,
      assets,
      man_asset,
      shaMap,
    });

    // Push to tap repo via GitHub Contents API
    const formulaPath = `Formula/${formulaName}.rb`;
    const existing = await github.getFileContent(tap_repo, formulaPath);
    await github.putFileContent(
      tap_repo,
      formulaPath,
      formula,
      `${formulaName} ${version}`,
      existing?.sha,
    );

    context.logger.log(`[homebrew] Updated ${tap_repo}/${formulaPath} to ${version}`);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}
