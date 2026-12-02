import {
  Controller,
  ConflictException,
  BadRequestException,
  NotFoundException,
  Query,
  Get,
  HttpCode,
  Header,
  Inject,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { editorIds, type EditorLink } from '@fsd/core/contracts';
import type { SourceSnippet } from './source-snippet.js';
import { AnalysisSession } from './analysis-session.js';

@Controller('api/analysis')
export class AnalysisController {
  constructor(@Inject(AnalysisSession) private readonly session: AnalysisSession) {}

  @Get()
  current() {
    return this.session.current();
  }

  @Get('source')
  @Header('Cache-Control', 'no-store')
  async source(@Query('diagnosticId') diagnosticId: unknown) {
    if (typeof diagnosticId !== 'string' || diagnosticId.length === 0) {
      throw new BadRequestException('Требуется идентификатор диагностики diagnosticId');
    }
    let snippet: SourceSnippet | null;
    try {
      snippet = await this.session.snippet(diagnosticId);
    } catch {
      throw new ConflictException('Исходник недоступен или изменён. Повторите анализ проекта');
    }
    if (!snippet) throw new NotFoundException('Диагностика не найдена в текущем результате');
    return snippet;
  }

  @Get('editor-link')
  @Header('Cache-Control', 'no-store')
  async editorLink(@Query('diagnosticId') diagnosticId: unknown, @Query('editor') value: unknown) {
    if (typeof diagnosticId !== 'string' || diagnosticId.length === 0) {
      throw new BadRequestException('Требуется идентификатор диагностики diagnosticId');
    }
    const editor = editorIds.find((candidate) => candidate === value);
    if (!editor) throw new BadRequestException('Неподдерживаемый редактор');
    let link: EditorLink | null;
    try {
      link = await this.session.editorLink(diagnosticId, editor);
    } catch {
      throw new ConflictException('Исходник недоступен. Повторите анализ проекта');
    }
    if (!link) throw new NotFoundException('Диагностика не найдена в текущем результате');
    return link;
  }

  @Post()
  @HttpCode(200)
  async rerun() {
    try {
      return await this.session.rerun();
    } catch {
      throw new ServiceUnavailableException('Не удалось повторить анализ выбранного проекта');
    }
  }
}
