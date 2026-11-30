import { Body, Controller, Delete, Get, Inject, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { Public } from '../auth/auth.guard.js';
import { taxonomyKind, TaxonomyService } from './taxonomy.service.js';

@Controller('api')
export class TaxonomyController {
  constructor(@Inject(TaxonomyService) private readonly taxonomy: TaxonomyService) {}
  @Public() @Get('taxonomy') all() {
    return this.taxonomy.all();
  }
  @Post('manage/taxonomy/:kind') create(@Param('kind') kind: string, @Body() body: unknown) {
    return this.taxonomy.save(taxonomyKind(kind), body);
  }
  @Patch('manage/taxonomy/:kind/:id') update(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.taxonomy.save(taxonomyKind(kind), body, id);
  }
  @Delete('manage/taxonomy/:kind/:id') remove(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    return this.taxonomy.remove(taxonomyKind(kind), id);
  }
}
