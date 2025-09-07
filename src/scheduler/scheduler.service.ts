import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { GitHubFetcherService } from '../github/github-fetcher.service';
import { MarkdownParserService } from '../markdown/markdown-parser.service';
import { InternshipRepository } from '../internship/internship.repository';
import { TelegramBotService } from '../telegram/telegram-bot.service';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);
  private isRunning = false;

  constructor(
    private readonly telegramBot: TelegramBotService,
    private readonly internshipRepository: InternshipRepository,
    private readonly markdownParser: MarkdownParserService,
    private readonly githubFetcher: GitHubFetcherService,
  ) {}

  private readonly randomThings = [
    '🚀 Launching rockets into space!',
    '🌟 Discovering new galaxies...',
    '🎯 Hitting bullseyes with precision!',
    '🏆 Winning imaginary competitions!',
    '🎨 Creating digital masterpieces!',
    '🔥 Setting the world on fire (metaphorically)!',
    '⚡ Generating lightning-fast ideas!',
    '🌈 Painting rainbows in the code!',
    '🎪 Running a circus of algorithms!',
    '🎭 Performing dramatic computations!',
    '🎸 Rocking out with data structures!',
    '🍕 Serving hot slices of functionality!',
    '🦄 Taming mythical bugs!',
    '🎲 Rolling the dice of randomness!',
    '🌊 Surfing waves of information!',
  ];

  // @Cron(CronExpression.EVERY_SECOND)
  // logRandomThing() {
  //   const randomIndex = Math.floor(Math.random() * this.randomThings.length);
  //   const randomThing = this.randomThings[randomIndex];

  //   this.logger.log(`Random scheduler event: ${randomThing}`);
  // }

  // @Cron('0 */5 * * * *') // Every 5 minutes
  // logPeriodicMessage() {
  //   const timestamp = new Date().toISOString();
  //   this.logger.log(
  //     `⏰ Periodic check-in at ${timestamp} - All systems operational!`,
  //   );
  // }

  /**
   * Main internship parsing job - runs every 30 minutes
   */
  @Cron(CronExpression.EVERY_30_MINUTES) // Every 30 minutes
  async parseInternships() {
    if (this.isRunning) {
      this.logger.warn(
        'Internship parsing job is already running, skipping...',
      );
      return;
    }

    this.isRunning = true;
    const startTime = Date.now();

    try {
      this.logger.log('🚀 Starting internship parsing job...');

      // Step 1: Fetch from GitHub
      this.logger.log('📥 Fetching data from GitHub...');
      const fetchResult =
        await this.githubFetcher.fetchSimplifyJobsInternships();

      if (!fetchResult) {
        this.logger.error('Failed to fetch data from GitHub');
        return;
      }

      if (!fetchResult.isModified) {
        this.logger.log('📄 No changes detected in GitHub repository');
        return;
      }

      this.logger.log(
        `📄 Fetched ${fetchResult.content.length} characters of content`,
      );

      // Step 2: Parse markdown
      this.logger.log('🔍 Parsing markdown content...');
      const internships = await this.markdownParser.parseInternships(
        fetchResult.content,
      );

      if (internships.length === 0) {
        this.logger.warn('No internships found in parsed content');
        return;
      }

      this.logger.log(`📋 Parsed ${internships.length} internships`);

      // Step 3: Process and store in database
      this.logger.log('💾 Processing internships and detecting changes...');
      const changes = await this.internshipRepository.processInternships(
        internships,
        'github-simplify-jobs',
        'Summer2026-Internships',
      );

      const newCount = changes.filter((c) => c.changeType === 'created').length;
      const updatedCount = changes.filter(
        (c) => c.changeType === 'updated',
      ).length;

      this.logger.log(
        `📊 Processing complete: ${newCount} new, ${updatedCount} updated`,
      );

      // Step 4: Send notifications
      if (changes.length > 0) {
        this.logger.log('📢 Broadcasting Telegram notifications...');
        const sentCount =
          await this.telegramBot.broadcastInternshipNotifications(changes);

        // Send summary if there were changes
        await this.telegramBot.broadcastSummaryMessage(
          newCount,
          updatedCount,
          internships.length,
        );

        this.logger.log(`📨 Broadcast sent; total messages: ${sentCount}`);
      } else {
        this.logger.log('📭 No changes detected, no notifications sent');
      }

      const duration = Date.now() - startTime;
      this.logger.log(`✅ Internship parsing job completed in ${duration}ms`);
    } catch (error) {
      this.logger.error('❌ Error in internship parsing job:', error);
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Manual trigger for internship parsing (useful for testing)
   */
  async triggerManualParse(): Promise<void> {
    this.logger.log('🔧 Manual internship parsing triggered');
    await this.parseInternships();
  }

  /**
   * Health check method
   */
  getStatus(): { isRunning: boolean; lastRun?: Date } {
    return {
      isRunning: this.isRunning,
      // You could add lastRun timestamp here if needed
    };
  }
}
