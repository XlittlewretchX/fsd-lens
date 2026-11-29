import { realpath } from 'node:fs/promises';
import { analyzeProject, type AnalysisResult, type AnalyzeProjectOptions } from '@fsd/core';
import { readSourceSnippet } from './source-snippet.js';

/** One selected project and the last successful result, kept only in memory. */
export class AnalysisSession {
  private projectRoot?: string;
  private result?: AnalysisResult;
  private pending?: Promise<AnalysisResult>;

  constructor(
    private readonly projectDirectory: string,
    private readonly options: AnalyzeProjectOptions,
  ) {}

  current(): AnalysisResult {
    if (!this.result) throw new Error('Analysis has not completed');
    return this.result;
  }

  async snippet(diagnosticId: string) {
    const diagnostic = this.current().diagnostics.find(({ id }) => id === diagnosticId);
    if (!diagnostic) return null;
    if (!this.projectRoot) throw new Error('Project root is unavailable');
    return readSourceSnippet(
      this.projectRoot,
      this.options.config?.sourceDirectory ?? '.',
      diagnostic,
    );
  }

  rerun(): Promise<AnalysisResult> {
    if (this.pending) return this.pending;
    this.pending = analyzeProject(this.projectDirectory, this.options)
      .then(async (result) => {
        this.projectRoot ??= await realpath(this.projectDirectory);
        this.result = result;
        return result;
      })
      .finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }
}
