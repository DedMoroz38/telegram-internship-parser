import { Injectable, Logger } from '@nestjs/common';
import { Ctx, Help, InjectBot, On, Start, Update } from 'nestjs-telegraf';
import { Telegraf, Context } from 'telegraf';

type BotSession = {
  subscribed?: boolean;
  lastSeenAt?: number;
};

type BotContext = Context & { session?: BotSession };

@Update()
@Injectable()
export class TelegramUpdate {
  private readonly logger = new Logger(TelegramUpdate.name);

  constructor(@InjectBot() private readonly bot: Telegraf) {}

  @Start()
  async onStart(@Ctx() ctx: BotContext) {
    try {
      // Touch session to ensure the chat is recorded in sessions.json
      ctx.session = ctx.session ?? {};
      ctx.session.subscribed = true;
      ctx.session.lastSeenAt = Date.now();
    } catch {
      this.logger.warn('Unable to persist session on /start');
    }
    await ctx.reply(
      '🚀 Welcome to Internship Parser Bot!\n\n' +
        'This bot sends notifications about new and updated internship opportunities.\n\n' +
        'Commands:\n' +
        '/help - Show this help message\n' +
        '/stats - Show bot statistics\n' +
        '/latest - Get latest internships',
    );
  }

  @Help()
  async onHelp(@Ctx() ctx: BotContext) {
    await ctx.reply(
      '📚 Internship Parser Bot Help\n\n' +
        '🔔 This bot automatically sends notifications when:\n' +
        '• New internships are found\n' +
        '• Existing internships are updated\n\n' +
        '📊 Commands:\n' +
        '/start - Welcome message\n' +
        '/help - Show this help\n' +
        '/stats - Bot statistics\n' +
        '/latest - Recent internships\n\n' +
        '🔗 Each internship message includes "Apply" buttons for direct application.',
    );
  }

  @On('text')
  async onText(@Ctx() ctx: BotContext) {
    const text: string =
      ctx.message && 'text' in ctx.message ? ctx.message.text : '';
    if (text.startsWith('/stats')) {
      try {
        await ctx.reply(
          '📊 Bot Statistics:\n\n🔄 Status: Active\n📈 More stats coming soon!',
        );
      } catch {
        await ctx.reply('❌ Error fetching statistics');
      }
    } else if (text.startsWith('/latest')) {
      await ctx.reply('🔍 Latest internships feature coming soon!');
    }
  }
}
