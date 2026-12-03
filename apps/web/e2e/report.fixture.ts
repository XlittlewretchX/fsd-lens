import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';

interface ReportProject {
  directory: string;
  url: string;
}

const bin = fileURLToPath(new URL('../../../packages/cli/dist/bin.js', import.meta.url));
const source = fileURLToPath(new URL('../../../fixtures/rules/cross-api/', import.meta.url));

export const test = base.extend<{ reportProject: ReportProject }>({
  reportProject: async ({ browserName }, use, testInfo) => {
    const directory = await mkdtemp(join(tmpdir(), 'fsd-report-e2e-'));
    try {
      await cp(source, directory, { recursive: true });
    } catch (error) {
      await rm(directory, { recursive: true, force: true });
      throw error;
    }
    let stdout = '';
    let stderr = '';
    let startupTimer: ReturnType<typeof setTimeout> | undefined;
    const child = spawn(process.execPath, [bin, 'serve', '.', '--port', '0'], {
      cwd: directory,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
      (resolve) => {
        child.once('close', (code, signal) => resolve({ code, signal }));
      },
    );
    try {
      const url = await new Promise<string>((resolve, reject) => {
        startupTimer = setTimeout(
          () => reject(new Error(`serve did not start:\n${stdout}\n${stderr}`)),
          15000,
        );
        child.once('error', reject);
        child.once('close', (code) => reject(new Error(`serve exited (${code}):\n${stderr}`)));
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
          stdout += chunk;
          const match = stdout.match(/^(http:\/\/127\.0\.0\.1:\d+)\/\r?\n/u);
          if (match) resolve(match[1]);
        });
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
          stderr += chunk;
        });
      });
      clearTimeout(startupTimer);
      await use({ directory, url });
    } finally {
      clearTimeout(startupTimer);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      const killTimer = setTimeout(() => child.kill('SIGKILL'), 5000);
      try {
        const exit = await closed;
        if (testInfo.status !== testInfo.expectedStatus || exit.code !== 0 || stderr) {
          await testInfo.attach(`${browserName}-serve.log`, {
            body: `${stdout}\n${stderr}`,
            contentType: 'text/plain',
          });
        }
        expect(exit).toEqual({ code: 0, signal: null });
      } finally {
        clearTimeout(killTimer);
        await rm(directory, { recursive: true, force: true });
      }
    }
  },
});

export { expect };
