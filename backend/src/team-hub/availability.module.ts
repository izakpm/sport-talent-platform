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
import { AvailabilityService } from './availability.service';
@Controller('team-hub/sessions')
@UseGuards(JwtAuthGuard)
class AvailabilityController {
  constructor(private readonly service: AvailabilityService) {}
  @Get(':id/availability') @Header('Cache-Control', 'private, no-store') list(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.list(r.user.userId, id);
  }
  @Post(':id/availability') save(
    @Req() r: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: any,
  ) {
    return this.service.save(
      r.user.userId,
      id,
      b,
      r.user.actorId || r.user.userId,
    );
  }
}
@Module({
  controllers: [AvailabilityController],
  providers: [AvailabilityService],
})
export class AvailabilityModule {}
