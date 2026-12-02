import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.calebcerdhe.ballast',
  appName: 'Ballast',
  webDir: 'dist',
  server: {
    // Stable origin so localStorage survives restarts. Do not point this at a dev server in the committed config.
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#000000',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#000000',
    },
  },
};

export default config;
