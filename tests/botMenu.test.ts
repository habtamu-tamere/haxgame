import { describe, expect, it } from 'vitest';
import { createMainMenuKeyboard, formatEtb, getMiniAppUrl } from '../server/bot/menu.js';

describe('Telegram bot menu', () => {
  it('shows the four persistent menu actions in two rows', () => {
    expect(createMainMenuKeyboard().build().map((row) => row.map((button) => typeof button === 'string' ? button : button.text))).toEqual([
      ['🎮 Play', '💵 Deposit'],
      ['💸 Withdraw', '💰 Balance']
    ]);
  });

  it('creates wallet and game links without discarding existing URL parameters', () => {
    expect(getMiniAppUrl('https://games.example/app?theme=dark', 'wallet'))
      .toBe('https://games.example/app?theme=dark&view=wallet');
  });

  it('formats santim without floating-point conversion', () => {
    expect(formatEtb('5001')).toBe('50.01 ETB');
  });
});
