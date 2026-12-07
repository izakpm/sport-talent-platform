import {
  Body,
  Controller,
  Get,
  Header,
  Module,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { HubService } from '../team-hub/hub.service';
import { NotificationsService } from './notifications.service';
@Controller('notifications')
@UseGuards(JwtAuthGuard)
class NotificationsController {
  constructor(private readonly service: NotificationsService) {}
  @Get() @Header('Cache-Control', 'private, no-store') list(@Req() r: any) {
    return this.service.list(r.user.userId);
  }
  @Post('read') read(@Req() r: any, @Body() body: any) {
    return this.service.read(r.user.userId, body);
  }
}
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, HubService],
})
export class NotificationsModule {}
