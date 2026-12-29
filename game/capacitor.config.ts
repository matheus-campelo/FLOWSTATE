import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.flowstate.runner',
  appName: 'FLOWSTATE',
  webDir: 'dist',
  backgroundColor: '#191438',
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#191438',
    },
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#191438',
      showSpinner: false,
    },
  },
};

export default config;
