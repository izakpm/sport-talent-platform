import {
  Body,
  Controller,
  Get,
  Header,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CoachDirectoryService } from './coach-directory.service';
@Controller('organisation-coaches')
@UseGuards(JwtAuthGuard)
class CoachDirectoryController {
  constructor(private readonly service: CoachDirectoryService) {}
  @Get() @Header('Cache-Control', 'private, no-store') list(@Req() r: any) {
    return this.service.list(r.user.userId);
  }
  @Post('teams/:id/lead-coach') assign(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.assignCoach(r.user.userId, id, b);
  }
  @Post('invite') invite(@Req() r: any, @Body() b: any) {
    return this.service.invite(r.user.userId, b);
  }
  @Post(':id/respond') respond(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.respond(r.user.userId, id, b);
  }
  @Post(':id/revoke') revoke(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.revoke(r.user.userId, id);
  }
}
@Module({
  controllers: [CoachDirectoryController],
  providers: [CoachDirectoryService],
})
export class CoachDirectoryModule {}
