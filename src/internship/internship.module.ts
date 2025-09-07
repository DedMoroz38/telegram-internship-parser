import { Module } from '@nestjs/common';
import { InternshipRepository } from './internship.repository';

@Module({
  providers: [InternshipRepository],
  exports: [InternshipRepository],
})
export class InternshipModule {}
