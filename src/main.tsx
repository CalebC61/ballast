import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { isNativeApp, prepareNativeShell } from './native';
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
void prepareNativeShell();
// The native shell loads the bundled files directly. A service worker would cache a second copy.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeApp()) addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { scope: './' }));
