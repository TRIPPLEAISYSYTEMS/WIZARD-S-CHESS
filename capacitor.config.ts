import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wizardchess.sanctum',
  appName: 'Wizard Chess 3D',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#080b14',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
