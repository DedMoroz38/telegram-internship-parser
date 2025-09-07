import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '../../generated/prisma';
import { InternshipDto, InternshipChangeDto } from './dto/internship.dto';
import * as crypto from 'crypto-js';

@Injectable()
export class InternshipRepository {
  private readonly logger = new Logger(InternshipRepository.name);
  private readonly prisma = new PrismaClient();

  async onModuleInit() {
    await this.prisma.$connect();
    this.logger.log('Connected to database');
  }

  async onModuleDestroy() {
    await this.prisma.$disconnect();
    this.logger.log('Disconnected from database');
  }

  /**
   * Generate fingerprint from stable fields (company, role, locations)
   */
  private generateFingerprint(internship: InternshipDto): string {
    const data = {
      company: internship.company.trim().toLowerCase(),
      role: internship.role.trim().toLowerCase(),
      locations: internship.locations
        .map((loc) => loc.trim().toLowerCase())
        .sort(),
    };
    return crypto.SHA256(JSON.stringify(data)).toString();
  }

  /**
   * Generate content hash from all fields
   */
  private generateContentHash(internship: InternshipDto): string {
    const data = {
      company: internship.company.trim(),
      role: internship.role.trim(),
      locations: internship.locations.sort(),
      applyUrls: internship.applyUrls.sort(),
      ageLabel: internship.ageLabel || null,
    };
    return crypto.SHA256(JSON.stringify(data)).toString();
  }

  /**
   * Process new internships and detect changes
   */
  async processInternships(
    internships: InternshipDto[],
    source: string,
    category: string,
  ): Promise<InternshipChangeDto[]> {
    const changes: InternshipChangeDto[] = [];

    for (const internship of internships) {
      const fingerprint = this.generateFingerprint(internship);
      const contentHash = this.generateContentHash(internship);

      try {
        // Check if internship exists by fingerprint
        const existing = await this.prisma.internship.findUnique({
          where: { fingerprint },
        });

        if (!existing) {
          // New internship
          await this.prisma.internship.create({
            data: {
              source,
              category,
              company: internship.company,
              role: internship.role,
              locations: JSON.stringify(internship.locations),
              applyUrls: JSON.stringify(internship.applyUrls),
              ageLabel: internship.ageLabel,
              fingerprint,
              contentHash,
            },
          });

          changes.push(
            new InternshipChangeDto(
              internship,
              'created',
              fingerprint,
              contentHash,
            ),
          );
          this.logger.log(
            `Created new internship: ${internship.company} - ${internship.role}`,
          );
        } else if (existing.contentHash !== contentHash) {
          // Updated internship
          await this.prisma.internship.update({
            where: { fingerprint },
            data: {
              company: internship.company,
              role: internship.role,
              locations: JSON.stringify(internship.locations),
              applyUrls: JSON.stringify(internship.applyUrls),
              ageLabel: internship.ageLabel,
              contentHash,
              lastSeenAt: new Date(),
            },
          });

          changes.push(
            new InternshipChangeDto(
              internship,
              'updated',
              fingerprint,
              contentHash,
            ),
          );
          this.logger.log(
            `Updated internship: ${internship.company} - ${internship.role}`,
          );
        } else {
          // No change, just update lastSeenAt
          await this.prisma.internship.update({
            where: { fingerprint },
            data: { lastSeenAt: new Date() },
          });
        }
      } catch (error) {
        this.logger.error(
          `Error processing internship ${internship.company} - ${internship.role}:`,
          error,
        );
      }
    }

    return changes;
  }

  /**
   * Get all internships
   */
  async findAll() {
    return this.prisma.internship.findMany({
      orderBy: { firstSeenAt: 'desc' },
    });
  }

  /**
   * Get internships by source and category
   */
  async findBySourceAndCategory(source: string, category: string) {
    return this.prisma.internship.findMany({
      where: { source, category },
      orderBy: { firstSeenAt: 'desc' },
    });
  }

  /**
   * Clean up old internships (optional - for maintenance)
   */
  async cleanupOldInternships(daysOld: number = 90) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);

    const deleted = await this.prisma.internship.deleteMany({
      where: {
        lastSeenAt: {
          lt: cutoffDate,
        },
      },
    });

    this.logger.log(`Cleaned up ${deleted.count} old internships`);
    return deleted.count;
  }
}
