import { desktop } from './realtime';

const allowedExternalHosts = new Set([
  'wa.me',
  'call.whatsapp.com',
  't.me',
  'telegram.me',
  'obsproject.com',
  'www.obsproject.com',
  'droidcam.app',
  'www.droidcam.app',
]);

export async function openExternalUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || !allowedExternalHosts.has(url.hostname)) {
    throw new Error('This link is not an approved external destination.');
  }

  if (desktop) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url.toString());
    return;
  }

  const link = document.createElement('a');
  link.href = url.toString();
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.click();
}
