import { analyzeProject, type AnalysisResult, type AnalyzeProjectOptions } from '@fsd/core';

/** One selected project and the last successful result, kept only in memory. */
export class AnalysisSession {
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

  rerun(): Promise<AnalysisResult> {
    if (this.pending) return this.pending;
    this.pending = analyzeProject(this.projectDirectory, this.options)
      .then((result) => {
        this.result = result;
        return result;
      })
      .finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }
}
