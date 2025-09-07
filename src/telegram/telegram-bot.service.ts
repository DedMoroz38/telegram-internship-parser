import { Injectable, Logger } from '@nestjs/common';
import { InjectBot } from 'nestjs-telegraf';
import { Telegraf, Markup } from 'telegraf';
import type { InlineKeyboardMarkup } from 'telegraf/types';
import { InternshipChangeDto } from '../internship/dto/internship.dto';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class TelegramBotService {
  private readonly logger = new Logger(TelegramBotService.name);
  constructor(@InjectBot() private readonly bot: Telegraf) {}

  /**
   * Load all known chat IDs from telegraf-session-local storage
   */
  private getAllChatIds(): string[] {
    try {
      const sessionsPath = path.resolve(process.cwd(), 'sessions.json');
      if (!fs.existsSync(sessionsPath)) {
        this.logger.warn('sessions.json not found; no subscribers to notify');
        return [];
      }

      const raw = fs.readFileSync(sessionsPath, 'utf-8');
      const json = JSON.parse(raw) as {
        sessions?: Array<{ id?: string; data?: unknown }>;
      };

      const ids = new Set<string>();
      for (const s of json.sessions ?? []) {
        // telegraf-session-local uses key like `${fromId}:${chatId}`
        const key = (s?.id ?? '').toString();
        if (!key || !key.includes(':')) continue;
        const parts = key.split(':');
        const chatId = parts[1];
        if (chatId && chatId.length > 0) ids.add(chatId);
      }

      const all = Array.from(ids);
      if (all.length === 0) {
        this.logger.warn('No chat IDs found in sessions.json');
      }
      return all;
    } catch (error) {
      this.logger.error('Failed to read chat IDs from sessions.json', error);
      return [];
    }
  }

  /**
   * Send internship notification to channel or chat
   */
  async sendInternshipNotification(
    change: InternshipChangeDto,
    chatId?: string,
  ): Promise<boolean> {
    if (!chatId) {
      this.logger.warn('No chat ID provided - skipping notification');
      return false;
    }

    try {
      const { internship, changeType } = change;
      const isNew = changeType === 'created';

      // Create message
      const emoji = isNew ? '🆕' : '🔄';
      const status = isNew ? 'NEW' : 'UPDATED';

      let message = `${emoji} **${status} INTERNSHIP**\n\n`;
      message += `🏢 **Company:** ${internship.company}\n`;
      message += `💼 **Role:** ${internship.role}\n`;
      message += `📍 **Location(s):** ${internship.locations.join(', ')}\n`;

      if (internship.ageLabel) {
        message += `⏰ **Age:** ${internship.ageLabel}\n`;
      }

      // Create inline keyboard with apply buttons
      let replyMarkup: InlineKeyboardMarkup | undefined;

      if (internship.applyUrls.length === 1) {
        replyMarkup = Markup.inlineKeyboard([
          [Markup.button.url('🔗 Apply Now', internship.applyUrls[0])],
        ]).reply_markup;
      } else if (internship.applyUrls.length > 1) {
        // Multiple URLs - create numbered buttons
        const urlButtons = internship.applyUrls
          .slice(0, 3)
          .map((url, index) => [
            Markup.button.url(`🔗 Apply #${index + 1}`, url),
          ]);

        replyMarkup = Markup.inlineKeyboard(urlButtons).reply_markup;
      }

      const options: {
        parse_mode: 'Markdown';
        reply_markup?: InlineKeyboardMarkup;
      } = {
        parse_mode: 'Markdown',
      };
      if (replyMarkup) {
        options.reply_markup = replyMarkup;
      }

      await this.bot.telegram.sendMessage(chatId, message, options);

      this.logger.log(
        `Sent ${status} notification for ${internship.company} - ${internship.role}`,
      );
      return true;
    } catch (error) {
      this.logger.error('Error sending Telegram notification:', error);
      return false;
    }
  }

  /**
   * Send multiple internship notifications
   */
  async sendInternshipNotifications(
    changes: InternshipChangeDto[],
    chatId?: string,
  ): Promise<number> {
    let successCount = 0;

    for (const change of changes) {
      const success = await this.sendInternshipNotification(change, chatId);
      if (success) {
        successCount++;
      }

      // Add small delay between messages to avoid rate limiting
      if (changes.length > 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    if (changes.length > 0) {
      this.logger.log(
        `Sent ${successCount}/${changes.length} notifications successfully`,
      );
    }

    return successCount;
  }

  /**
   * Broadcast multiple internship notifications to all known chats
   */
  async broadcastInternshipNotifications(
    changes: InternshipChangeDto[],
  ): Promise<number> {
    const chatIds = this.getAllChatIds();
    if (chatIds.length === 0) return 0;

    let totalSent = 0;
    for (const id of chatIds) {
      const sent = await this.sendInternshipNotifications(changes, id);
      totalSent += sent;
      // Small delay between each chat to avoid rate limits
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    this.logger.log(
      `Broadcasted notifications to ${chatIds.length} chat(s); total messages sent: ${totalSent}`,
    );
    return totalSent;
  }

  /**
   * Broadcast summary message to all known chats
   */
  async broadcastSummaryMessage(
    newCount: number,
    updatedCount: number,
    totalProcessed: number,
  ): Promise<number> {
    const chatIds = this.getAllChatIds();
    if (chatIds.length === 0) return 0;

    let success = 0;
    for (const id of chatIds) {
      const ok = await this.sendSummaryMessage(
        newCount,
        updatedCount,
        totalProcessed,
        id,
      );
      if (ok) success++;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    this.logger.log(
      `Broadcasted summary to ${success}/${chatIds.length} chat(s)`,
    );
    return success;
  }

  /**
   * Send a summary message
   */
  async sendSummaryMessage(
    newCount: number,
    updatedCount: number,
    totalProcessed: number,
    chatId?: string,
  ): Promise<boolean> {
    if (newCount === 0 && updatedCount === 0) {
      return false;
    }

    try {
      let message = '📊 **Internship Update Summary**\n\n';

      if (newCount > 0) {
        message += `🆕 New internships: ${newCount}\n`;
      }

      if (updatedCount > 0) {
        message += `🔄 Updated internships: ${updatedCount}\n`;
      }

      message += `📈 Total processed: ${totalProcessed}\n`;
      message += `⏰ Last updated: ${new Date().toLocaleString()}`;

      if (!chatId) {
        this.logger.warn('No chat ID provided for summary message');
        return false;
      }

      await this.bot.telegram.sendMessage(chatId, message, {
        parse_mode: 'Markdown',
      });

      this.logger.log('Sent summary message');
      return true;
    } catch (error) {
      this.logger.error('Error sending summary message:', error);
      return false;
    }
  }

  /**
   * Test the bot connection
   */
  async testConnection(): Promise<boolean> {
    try {
      const botInfo = await this.bot.telegram.getMe();
      this.logger.log(`Bot test successful: @${botInfo.username}`);
      return true;
    } catch (error) {
      this.logger.error('Bot connection test failed:', error);
      return false;
    }
  }

  /**
   * Stop the bot gracefully
   */
  stop(): void {
    this.logger.log('Telegram bot stop requested (managed by module)');
  }
}
