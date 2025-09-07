import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TelegrafModule } from 'nestjs-telegraf';
import LocalSession from 'telegraf-session-local';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramUpdate } from './telegram.update';

@Module({
  imports: [
    ConfigModule,
    TelegrafModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const token = config.get<string>('BOT_TOKEN');
        if (!token) {
          // Keep module instantiation even if token missing
          return { token: '' };
        }

        const session = new LocalSession({
          // Persist sessions to file so we can broadcast to all known chats
          database: 'sessions.json',
        });

        return {
          token,
          middlewares: [session.middleware()],
        };
      },
    }),
  ],
  providers: [TelegramBotService, TelegramUpdate],
  exports: [TelegramBotService],
})
export class TelegramModule {}
