const usd = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 8,
});

export function formatUsd(amount) {
  return usd.format(Number(amount));
}

export function duration(start, end) {
  return end ? Math.max(0, Date.parse(end) - Date.parse(start)) : null;
}
