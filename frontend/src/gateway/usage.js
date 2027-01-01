const usd = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 8,
});

export function formatUsd(amount) {
  return usd.format(Number(amount));
}
