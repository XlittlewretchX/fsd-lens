import 'reflect-metadata';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stat } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
// The Nest 11 root export also loads unused Multer code with an undeclared rxjs dependency under PnP.
import { ExpressAdapter } from '@nestjs/platform-express/adapters/express-adapter.js';
import type { AnalyzeProjectOptions } from '@fsd/core';
import { AnalysisController } from './analysis.controller.js';
import { AnalysisSession } from './analysis-session.js';

export interface AnalysisServerOptions extends AnalyzeProjectOptions {
  port?: number;
  webDirectory?: string;
}

/** Located next to the compiled API, independent of the current working directory. */
export const bundledWebDirectory = fileURLToPath(new URL('./web/', import.meta.url));

/** The selected project cannot be changed through HTTP. Binds only to IPv4 loopback. */
export async function startAnalysisServer(
  projectDirectory: string,
  options: AnalysisServerOptions = {},
) {
  const { port = 3000, webDirectory, ...analysisOptions } = options;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new TypeError('Port must be an integer between 0 and 65535');
  }
  const webRoot = webDirectory === undefined ? undefined : resolve(webDirectory);
  if (webRoot) {
    const index = await stat(resolve(webRoot, 'index.html')).catch(() => null);
    if (!index?.isFile()) {
      throw new Error(
        'Сборка веб-интерфейса недоступна. Соберите проект или переустановите FSD Lens',
      );
    }
  }
  const session = new AnalysisSession(resolve(projectDirectory), analysisOptions);
  await session.rerun();

  @Module({
    controllers: [AnalysisController],
    providers: [{ provide: AnalysisSession, useValue: session }],
  })
  class AnalysisModule {}

  const app = await NestFactory.create<NestExpressApplication>(
    AnalysisModule,
    new ExpressAdapter(),
    {
      logger: false,
      bodyParser: false,
      abortOnError: false,
    },
  );
  let origin: string;
  app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => {
    if (
      `http://${request.headers.host}` !== origin ||
      (request.headers.origin !== undefined && request.headers.origin !== origin) ||
      request.headers['sec-fetch-site'] === 'cross-site'
    ) {
      response.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ statusCode: 403, message: 'Forbidden', error: 'Forbidden' }));
      return;
    }
    next();
  });
  if (webRoot) {
    app.useStaticAssets(webRoot, {
      dotfiles: 'deny',
      redirect: false,
      index: 'index.html',
      setHeaders(response) {
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
      },
    });
  }
  try {
    await app.listen(port, '127.0.0.1');
    const address = (app.getHttpServer() as Server).address() as AddressInfo;
    origin = `http://127.0.0.1:${address.port}`;
    return { url: origin, close: () => app.close() };
  } catch (error) {
    await app.close();
    throw error;
  }
}

export type { SourceSnippet } from './source-snippet.js';
