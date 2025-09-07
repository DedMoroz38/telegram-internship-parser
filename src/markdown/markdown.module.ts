import { Module } from '@nestjs/common';
import { MarkdownParserService } from './markdown-parser.service';

@Module({
  providers: [MarkdownParserService],
  exports: [MarkdownParserService],
})
export class MarkdownModule {}
