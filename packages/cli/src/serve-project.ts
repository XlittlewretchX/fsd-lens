import process from 'node:process';
import { bundledWebDirectory, startAnalysisServer, type AnalysisServerOptions } from '@fsd/api';
import type { CliIO } from './run-cli.js';

/** Owns the server until cancellation and releases signal handlers on every exit path. */
export async function serveProject(
  projectDirectory: string,
  options: AnalysisServerOptions,
  io: CliIO,
): Promise<number> {
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  let stopped: (() => void) | undefined;
  let server: Awaited<ReturnType<typeof startAnalysisServer>> | undefined;
  try {
    if (signal.aborted) return 0;
    server = await startAnalysisServer(projectDirectory, {
      ...options,
      webDirectory: bundledWebDirectory,
    });
    if (!signal.aborted) {
      // Register before writing: callers may cancel in response to the ready message.
      const untilStopped = new Promise<void>((resolve) => {
        stopped = resolve;
        signal.addEventListener('abort', stopped, { once: true });
      });
      io.stdout(`${server.url}/\n`);
      await untilStopped;
    }
    return 0;
  } finally {
    if (stopped) signal.removeEventListener('abort', stopped);
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    await server?.close();
  }
}
