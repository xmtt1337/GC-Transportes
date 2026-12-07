import type { ExpoConfig } from 'expo/config';

// O workflow do APK injeta versão e código de versão; localmente vale 1.0.0 / 1.
const versionName = process.env.XM_VERSION_NAME ?? '1.0.0';
const versionCode = Number(process.env.XM_VERSION_CODE ?? 1);

const GRAFITE = '#111315';

const config: ExpoConfig = {
  name: 'XMTT Nutri',
  slug: 'xmtt-nutri',
  version: versionName,
  orientation: 'portrait',
  scheme: 'xmttnutri',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: GRAFITE,
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'br.com.xmtt.nutri',
  },
  android: {
    package: 'br.com.xmtt.nutri',
    versionCode,
    adaptiveIcon: {
      backgroundColor: GRAFITE,
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    softwareKeyboardLayoutMode: 'resize',
    predictiveBackGestureEnabled: false,
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-font',
    'expo-sharing',
    'expo-image',
    'expo-system-ui',
    [
      'expo-splash-screen',
      {
        backgroundColor: GRAFITE,
        image: './assets/splash-icon.png',
        imageWidth: 132,
        dark: { backgroundColor: GRAFITE, image: './assets/splash-icon.png' },
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'O XMTT Nutri usa a câmera para ler o código de barras dos alimentos.',
        recordAudioAndroid: false,
        barcodeScannerEnabled: true,
      },
    ],
  ],
  extra: {
    // endereço da API (contas e backup). XM_API_URL troca (ex.: servidor local nos testes);
    // XM_API_URL=nenhum gera o app sem conta, tudo só no aparelho.
    apiUrl: process.env.XM_API_URL === 'nenhum' ? '' : process.env.XM_API_URL || 'https://xmtt-nutri-api.onrender.com',
  },
  experiments: {
    typedRoutes: true,
  },
};

export default config;
