/** Start of the week containing `date`. `firstDay` is 0 Sunday, 1 Monday, or 6 Saturday. */
export function weekStart(date: Date, firstDay: number): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const delta = (start.getDay() - firstDay + 7) % 7;
  start.setDate(start.getDate() - delta);
  return start;
}