/** "Enviado hoje às 14:05" / "Enviado em 03/12 às 09:10". */
export function backupLabel(iso: string | null): string {
  if (!iso) return 'Ainda não enviado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Ainda não enviado';
  const p = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return `Enviado ${sameDay ? 'hoje' : `em ${p(d.getDate())}/${p(d.getMonth() + 1)}`} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}
