/** Chrome Android rejects `new Notification()`. Ask the service worker instead. */
export async function showRestNotification(body: string) {
  try {
    if (!('serviceWorker' in navigator)) return;
    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg) reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await reg.showNotification('Ballast', { body, icon: './icon-192.png', tag: 'ballast-rest' });
  } catch { /* chime and vibration already ran */ }
}
