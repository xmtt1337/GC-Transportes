/**
 * Arquivos de exportação: no aparelho grava em cache e abre o compartilhamento do
 * Android (salvar no Drive, mandar no WhatsApp, etc.); no navegador baixa o arquivo.
 */
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';

export async function saveAndShare(name: string, content: string, mimeType: string, dialogTitle: string): Promise<'shared' | 'downloaded'> {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return 'downloaded';
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Compartilhamento indisponível neste aparelho.');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle });
  return 'shared';
}

/** Abre o seletor de arquivos e devolve o texto escolhido (null se cancelou). */
export async function pickTextFile(): Promise<{ name: string; text: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const asset = r.assets[0];
  if (Platform.OS === 'web' && asset.file) return { name: asset.name, text: await asset.file.text() };
  return { name: asset.name, text: await new File(asset.uri).text() };
}

/** "xmtt-nutri-backup-2026-12-06.json" */
export function stampedName(prefix: string, ext: string, date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${prefix}-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.${ext}`;
}
