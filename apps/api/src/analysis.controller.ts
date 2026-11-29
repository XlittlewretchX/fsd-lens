import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AnalysisSession } from './analysis-session.js';

@Controller('api/analysis')
export class AnalysisController {
  constructor(@Inject(AnalysisSession) private readonly session: AnalysisSession) {}

  @Get()
  current() {
    return this.session.current();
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
