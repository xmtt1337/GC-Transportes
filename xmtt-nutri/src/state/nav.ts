import { router } from 'expo-router';

/** Volta uma tela; aberta direto (link, recarga no navegador) vai para o diário. */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
