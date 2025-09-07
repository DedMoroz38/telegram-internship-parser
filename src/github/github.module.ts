import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GitHubFetcherService } from './github-fetcher.service';

@Module({
  imports: [ConfigModule],
  providers: [GitHubFetcherService],
  exports: [GitHubFetcherService],
})
export class GitHubModule {}
