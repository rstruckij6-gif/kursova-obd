import { Controller, Get, Inject, Query } from '@nestjs/common';
import { LabsService } from './labs.service.js';

@Controller('api/manage/labs')
export class LabsController {
  constructor(@Inject(LabsService) private readonly labs: LabsService) {}
  @Get() list() {
    return this.labs.list();
  }
  @Get('run') run(@Query() query: unknown) {
    return this.labs.run(query);
  }
  @Get('schema') schema() {
    return this.labs.schema();
  }
}
