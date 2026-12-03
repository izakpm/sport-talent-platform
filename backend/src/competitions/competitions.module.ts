import {
  Module,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  Header,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CompetitionsService } from './competitions.service';
@Controller('competitions')
@UseGuards(JwtAuthGuard)
export class CompetitionsController {
  constructor(private readonly service: CompetitionsService) {}
  @Header('Cache-Control', 'private, no-store')
  @Get('capabilities')
  capabilities(@Req() r: any) {
    return this.service.access(r.user.userId);
  }
  @Header('Cache-Control', 'private, no-store') @Get('catalog') catalog(
    @Req() r: any,
    @Query('admin') admin?: string,
  ) {
    return this.service.catalog(r.user.userId, admin === 'true');
  }
  @Header('Cache-Control', 'private, no-store') @Get('fixtures') fixtures(
    @Req() r: any,
    @Query() q: any,
  ) {
    return this.service.fixtures(r.user.userId, q);
  }
  @Header('Cache-Control', 'private, no-store') @Get('logs') logs(
    @Req() r: any,
    @Query() q: any,
  ) {
    return this.service.logs(r.user.userId, q);
  }
  @Header('Cache-Control', 'private, no-store') @Get('admin/fixtures') drafts(
    @Req() r: any,
    @Query() q: any,
  ) {
    return this.service.fixtures(r.user.userId, q, true);
  }
  @Post('admin/groups') group(@Req() r: any, @Body() b: any) {
    return this.service.saveGroup(r.user.userId, b);
  }
  @Patch('admin/groups/:id') editGroup(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.saveGroup(r.user.userId, b, id);
  }
  @Post('admin/groups/:id/teams') team(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.addTeam(r.user.userId, id, b);
  }
  @Post('admin/groups/:id/standings') standings(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.standings(r.user.userId, id, b);
  }
  @Post('admin/fixtures') create(@Req() r: any, @Body() b: any) {
    return this.service.saveFixture(r.user.userId, b);
  }
  @Patch('admin/fixtures/:id') save(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.saveFixture(r.user.userId, b, id);
  }
  @Post('admin/fixtures/:id/publish') publish(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.publishFixture(r.user.userId, id, b);
  }
}
@Module({
  controllers: [CompetitionsController],
  providers: [CompetitionsService],
})
export class CompetitionsModule {}
