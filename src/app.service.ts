import { Injectable } from '@nestjs/common';
import { SchedulerService } from './scheduler/scheduler.service';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class AppService {
  constructor() {
    // Injecting SchedulerService ensures it gets instantiated and cron jobs start running
  }
}
