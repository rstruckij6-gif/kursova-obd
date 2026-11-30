import { Controller, Get, Inject, Query } from '@nestjs/common';
import { AnalyticsService } from './analytics.service.js';

@Controller('api/manage/analytics')
export class AnalyticsController {
  constructor(@Inject(AnalyticsService) private readonly analytics: AnalyticsService) {}
  @Get() report(@Query() query: unknown) {
    return this.analytics.report(query);
  }
}
