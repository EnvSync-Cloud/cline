export function fillDailySeries(rows: { day: string; value: number }[], days: number, today = new Date()): number[] {
  const byDay = new Map(rows.map((row) => [row.day.slice(0, 10), row.value]));
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const series: number[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - offset);
    series.push(byDay.get(day.toISOString().slice(0, 10)) ?? 0);
  }
  return series;
}

export function cumulative(values: number[]): number[] {
  let total = 0;
  return values.map((value) => {
    total += value;
    return total;
  });
}
