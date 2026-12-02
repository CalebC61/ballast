import { App } from '@capacitor/app';
import { AppLauncher } from '@capacitor/app-launcher';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

/** The hardware back button leaves the app only from the Train root. */
export function backExitsApp(hash: string) {
  const head = hash.replace(/^#\/?/, '').split('/')[0];
  return head === '' || head === 'train' || head === 'today';
}

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

/** Open a link outside the WebView. Android resolves https YouTube links to the YouTube app when it is installed. */
export async function openExternal(url: string) {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const opened = await AppLauncher.openUrl({ url });
    if (opened.completed) return true;
  } catch { /* fall through to the system browser */ }
  await Browser.open({ url });
  return true;
}

export async function prepareNativeShell() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#000000' });
  } catch { /* the status bar plugin is Android-only at runtime */ }
  await App.addListener('backButton', () => {
    if (backExitsApp(location.hash)) void App.exitApp();
    else history.back();
  });
}
