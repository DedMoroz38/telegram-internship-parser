import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppService } from './app.service';
import { SchedulerModule } from './scheduler/scheduler.module';

@Module({
  imports: [ScheduleModule.forRoot(), SchedulerModule],
  controllers: [],
  providers: [AppService],
})
export class AppModule {}
