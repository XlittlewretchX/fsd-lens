import 'reflect-metadata';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { IncomingMessage, Server } from 'node:http';
import { Module, type ExecutionContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { AnalyzeProjectOptions } from '@fsd/core';
import { AnalysisController } from './analysis.controller.js';
import { AnalysisSession } from './analysis-session.js';

export interface AnalysisServerOptions extends AnalyzeProjectOptions {
  port?: number;
}

/** The selected project cannot be changed through HTTP. Binds only to IPv4 loopback. */
export async function startAnalysisServer(
  projectDirectory: string,
  options: AnalysisServerOptions = {},
) {
  const { port = 3000, ...analysisOptions } = options;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new TypeError('Port must be an integer between 0 and 65535');
  }
  const session = new AnalysisSession(resolve(projectDirectory), analysisOptions);
  await session.rerun();

  @Module({
    controllers: [AnalysisController],
    providers: [{ provide: AnalysisSession, useValue: session }],
  })
  class AnalysisModule {}

  const app = await NestFactory.create(AnalysisModule, {
    logger: false,
    bodyParser: false,
    abortOnError: false,
  });
  let origin: string;
  app.useGlobalGuards({
    canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<IncomingMessage>();
      return (
        `http://${request.headers.host}` === origin &&
        (request.headers.origin === undefined || request.headers.origin === origin) &&
        request.headers['sec-fetch-site'] !== 'cross-site'
      );
    },
  });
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
