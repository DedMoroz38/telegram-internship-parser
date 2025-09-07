import { Controller, Get, Post } from '@nestjs/common';
import { AppService } from './app.service';
import { SchedulerService } from './scheduler/scheduler.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly schedulerService: SchedulerService,
  ) {}

  @Get('status')
  getStatus() {
    return {
      message: 'Internship Parser is running',
      scheduler: this.schedulerService.getStatus(),
      timestamp: new Date().toISOString(),
    };
  }

  // @Post('trigger-parse')
  // async triggerParse() {
  //   await this.schedulerService.triggerManualParse();
  //   return {
  //     message: 'Manual internship parsing triggered',
  //     timestamp: new Date().toISOString(),
  //   };
  // }
}
