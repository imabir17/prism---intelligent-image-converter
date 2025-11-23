import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.prism.app',
  appName: 'Prism',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
