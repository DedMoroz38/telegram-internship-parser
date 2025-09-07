import { Module } from '@nestjs/common';
import { GitHubModule } from '../github/github.module';
import { InternshipModule } from '../internship/internship.module';
import { MarkdownModule } from '../markdown/markdown.module';
import { TelegramModule } from '../telegram/telegram.module';
import { SchedulerService } from './scheduler.service';

@Module({
  imports: [GitHubModule, MarkdownModule, InternshipModule, TelegramModule],
  providers: [SchedulerService],
  exports: [SchedulerService],
})
export class SchedulerModule {}
