import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AuthorAccess } from '../auth/auth.guard.js';
import { currentUser } from '../auth/auth.service.js';
import { EditorialService } from './editorial.service.js';

@AuthorAccess()
@Controller('api/manage')
export class EditorialController {
  constructor(@Inject(EditorialService) private readonly editorial: EditorialService) {}
  @Get('overview') overview(@Req() request: FastifyRequest) {
    return this.editorial.overview(currentUser(request));
  }
  @Get('calendar') calendar(@Query() query: unknown, @Req() request: FastifyRequest) {
    return this.editorial.calendar(query, currentUser(request));
  }
  @Get('articles') list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return this.editorial.list(query, currentUser(request));
  }
  @Get('articles/:id') details(@Param('id', ParseIntPipe) id: number, @Req() request: FastifyRequest) {
    return this.editorial.details(id, currentUser(request));
  }
  @Post('articles') create(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.editorial.create(body, currentUser(request));
  }
  @Patch('articles/:id') update(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.editorial.update(id, body, currentUser(request));
  }
  @Post('articles/:id/status') @HttpCode(200) status(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.editorial.changeStatus(id, body, currentUser(request));
  }
  @Delete('articles/:id') remove(@Param('id', ParseIntPipe) id: number, @Req() request: FastifyRequest) {
    return this.editorial.remove(id, currentUser(request));
  }
}
