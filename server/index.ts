import 'dotenv/config';
import { createServer } from 'node:http';
import express from 'express';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import { app, setTelegramWebhookHandler } from './app.js';
import { connectDatabase, closeDatabase } from './db/client.js';
import { findUserByTelegramId } from './db/repositories/users.js';
import { getWallet } from './db/repositories/wallets.js';
import { createMainMenuKeyboard, formatEtb, getMiniAppUrl } from './bot/menu.js';
import { config } from './lib/env.js';

if (config.NODE_ENV === 'production' && (!config.TELEGRAM_BOT_TOKEN || !config.TELEGRAM_MINI_APP_URL || !config.TELEGRAM_WEBHOOK_URL || !config.TELEGRAM_WEBHOOK_SECRET)) {
  throw new Error('Production requires TELEGRAM_BOT_TOKEN, TELEGRAM_MINI_APP_URL, TELEGRAM_WEBHOOK_URL, and TELEGRAM_WEBHOOK_SECRET.');
}
await connectDatabase();
const bot = config.TELEGRAM_BOT_TOKEN ? new Bot(config.TELEGRAM_BOT_TOKEN) : undefined;
let pollingBot = false;
if (bot) {
  bot.command('start', async (ctx) => {
    const url = config.TELEGRAM_MINI_APP_URL;
    const telegramId = ctx.from?.id.toString();
    const user = telegramId ? await findUserByTelegramId(telegramId) : null;
    let welcomeMessage: string;
    if (user) {
      const wallet = await getWallet(user._id);
      if (!wallet) throw new Error(`Wallet missing for Telegram user ${telegramId}.`);
      welcomeMessage = `👋 Welcome back, ${user.firstName}!\n💰 Balance: ${formatEtb(wallet.balanceSantim.toString())}\n\nUse Deposit to top up, then tap Play to enter a game.`;
    } else {
      welcomeMessage = '🎲 Welcome to Lottery Bot!\n\nTo create your account, tap Play below and launch the Mini App. Your Telegram identity is used to sign in securely.';
    }
    await ctx.reply(
      welcomeMessage,
      { reply_markup: createMainMenuKeyboard() }
    );
    if (url) {
      await ctx.reply('Ready to play? Open the game lobby here.', {
        reply_markup: new InlineKeyboard().webApp('🎮 Play', getMiniAppUrl(url, 'games'))
      });
    }
  });
  bot.command('menu', async (ctx) => {
    await ctx.reply('Choose an option from the menu below.', {
      reply_markup: createMainMenuKeyboard()
    });
  });
  bot.hears('🎮 Play', async (ctx) => {
    const url = config.TELEGRAM_MINI_APP_URL;
    await ctx.reply(url ? 'Choose Lottery, Bingo, or Keno in the game lobby.' : 'The game app is not configured yet.', {
      ...(url ? { reply_markup: new InlineKeyboard().webApp('🎮 Open games', getMiniAppUrl(url, 'games')) } : {})
    });
  });
  bot.hears('💵 Deposit', async (ctx) => {
    const url = config.TELEGRAM_MINI_APP_URL;
    const message = `Manual deposits require a minimum of 50 ETB. Transfer to one of these accounts, then submit your receipt in the app within 10 minutes:\n\nTelebirr: ${config.TELEBIRR_DEPOSIT_NUMBER}\nCBE: ${config.CBE_DEPOSIT_ACCOUNT}\n\nYour wallet is credited only after an administrator verifies the transfer.`;
    await ctx.reply(message, {
      ...(url ? { reply_markup: new InlineKeyboard().webApp('💵 Start deposit', getMiniAppUrl(url, 'wallet')) } : {})
    });
  });
  bot.hears('💸 Withdraw', async (ctx) => {
    const url = config.TELEGRAM_MINI_APP_URL;
    await ctx.reply('Withdrawals are requested in the app and reviewed manually by the operator.', {
      ...(url ? { reply_markup: new InlineKeyboard().webApp('💸 Request withdrawal', getMiniAppUrl(url, 'wallet')) } : {})
    });
  });
  bot.hears('💰 Balance', async (ctx) => {
    const url = config.TELEGRAM_MINI_APP_URL;
    const telegramId = ctx.from?.id.toString();
    const user = telegramId ? await findUserByTelegramId(telegramId) : null;
    if (!user) {
      await ctx.reply('Your account is not set up yet. Open Play to sign in securely and create your wallet.', {
        ...(url ? { reply_markup: new InlineKeyboard().webApp('🎮 Open the app', getMiniAppUrl(url, 'games')) } : {})
      });
      return;
    }
    const wallet = await getWallet(user._id);
    if (!wallet) throw new Error(`Wallet missing for Telegram user ${telegramId}.`);
    await ctx.reply(`💰 Balance: ${formatEtb(wallet.balanceSantim.toString())}`, {
      ...(url ? { reply_markup: new InlineKeyboard().webApp('Open wallet', getMiniAppUrl(url, 'wallet')) } : {})
    });
  });
  bot.catch((error) => console.error('Telegram bot update failed', error));
  if (config.TELEGRAM_WEBHOOK_URL) {
    if (!config.TELEGRAM_WEBHOOK_SECRET) throw new Error('TELEGRAM_WEBHOOK_SECRET is required when configuring the Telegram webhook.');
    await bot.api.setWebhook(config.TELEGRAM_WEBHOOK_URL, { secret_token: config.TELEGRAM_WEBHOOK_SECRET });
    setTelegramWebhookHandler(webhookCallback(bot, 'express'));
  } else if (config.NODE_ENV !== 'production') {
    pollingBot = true;
    void bot.start().catch((error: unknown) => console.error('Telegram polling bot failed', error));
  }
}

const webDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../web');
app.use(express.static(webDirectory, { index: false, maxAge: config.NODE_ENV === 'production' ? '1h' : 0 }));
app.get('*', (_req, res) => res.sendFile(resolve(webDirectory, 'index.html')));

const server = createServer(app);
server.listen(config.PORT, '0.0.0.0', () => {
  console.info(`Lottery Mini App server listening on 0.0.0.0:${config.PORT}`);
});

async function shutdown(): Promise<void> {
  if (bot && pollingBot) bot.stop();
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
}
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
