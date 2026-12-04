import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';

function runGit(cmd: string): string {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

/**
 * Computes ISO-8601 week release tag `vYYYY.WW` in UTC (matching `date -u +'v%G.%V'`).
 */
function getIsoWeekRelease(date: Date): { tag: string; mondayUtcIso: string } {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const dayNum = d.getUTCDay() || 7; // 1 = Monday .. 7 = Sunday
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - (dayNum - 1));

  // ISO week year is determined by the Thursday of that week
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );

  return {
    tag: `v${thursday.getUTCFullYear()}.${String(weekNo).padStart(2, '0')}`,
    mondayUtcIso: monday.toISOString(),
  };
}

function resolveVersionInfo(): {
  release: string;
  version: string;
  gitHash: string;
} {
  // In CI / Netlify shallow clones, attempt fetching tags quietly if none exist locally
  if ((process.env.CI || process.env.NETLIFY) && !runGit('git tag -l "v*"')) {
    runGit('git fetch --tags --quiet');
  }

  const shortHash =
    runGit('git rev-parse --short HEAD') ||
    (process.env.COMMIT_REF ? process.env.COMMIT_REF.slice(0, 7) : 'dev');

  const commitEpochSec = Number(runGit('git log -1 --format=%ct HEAD'));
  const refDate =
    Number.isFinite(commitEpochSec) && commitEpochSec > 0
      ? new Date(commitEpochSec * 1000)
      : new Date();
  const { tag: currentWeekTag, mondayUtcIso } = getIsoWeekRelease(refDate);

  const described = runGit('git describe --tags --match "v[0-9]*.[0-9]*" --long');

  let baseVersion = '';
  let release = currentWeekTag;

  if (described && described.startsWith(currentWeekTag)) {
    baseVersion = described;
    release = currentWeekTag;
  } else {
    // Fallback when building the first commit of a new week before weekly-tag Action pushes,
    // or in a shallow CI clone without tags.
    const weekCommitCount = Number(
      runGit(`git rev-list --count --since="${mondayUtcIso}" HEAD`)
    );
    const offset =
      Number.isFinite(weekCommitCount) && weekCommitCount > 0
        ? weekCommitCount - 1
        : 0;
    baseVersion = `${currentWeekTag}-${offset}-g${shortHash}`;
  }

  let isDirty = false;
  if (!process.env.CI && !process.env.NETLIFY) {
    const dirtyFiles = runGit('git status --porcelain -- ":!*.tsbuildinfo"');
    isDirty = dirtyFiles.length > 0;
  }

  const version = isDirty ? `${baseVersion}-dirty` : baseVersion;
  return { release, version, gitHash: shortHash };
}

const versionInfo = resolveVersionInfo();

export default defineConfig({
  plugins: [react()],
  base: './',
  define: {
    __APP_RELEASE__: JSON.stringify(versionInfo.release),
    __APP_VERSION__: JSON.stringify(versionInfo.version),
    __APP_GIT_HASH__: JSON.stringify(versionInfo.gitHash),
  },
});
