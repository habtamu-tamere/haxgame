import { Keyboard } from 'grammy';

export type MiniAppView = 'games' | 'wallet';

export function createMainMenuKeyboard(): Keyboard {
  return new Keyboard()
    .text('🎮 Play')
    .text('💵 Deposit')
    .row()
    .text('💸 Withdraw')
    .text('💰 Balance')
    .resized()
    .persistent()
    .placeholder('Choose an option');
}

export function getMiniAppUrl(baseUrl: string, view: MiniAppView): string {
  const url = new URL(baseUrl);
  url.searchParams.set('view', view);
  return url.toString();
}

export function formatEtb(santim: string): string {
  const amount = BigInt(santim);
  return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')} ETB`;
}
