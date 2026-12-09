/** UI pt-BR; API decimal canônico. BigInt evita arredondamentos binários. */
export function moneyMask(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 18);
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  return padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + padded.slice(-2);
}
export function decimalPt(value: string, scale = 6): string {
  const clean = value.replace(/[^\d,]/g, '');
  const [whole, ...fraction] = clean.split(',');
  const integer = whole.replace(/^0+(?=\d)/, '').slice(0, 12).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraction.length ? (integer || '0') + ',' + fraction.join('').slice(0, scale) : integer;
}
export const canonical = (value: string) => value.replace(/\./g, '').replace(',', '.') || '0';
export const toPt = (value: string) => { const [whole, fraction] = String(value).split('.'); return whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraction ? ',' + fraction : ''); };
export function scaled(value: string, scale: number): bigint {
  const [a,b=''] = canonical(value).split('.');
  if (!/^\d+$/.test(a) || !/^\d*$/.test(b) || b.length > scale) return 0n;
  return BigInt(a) * (10n ** BigInt(scale)) + BigInt(b.padEnd(scale,'0') || '0');
}
export function lineCents(q: string, price: string, period: string): bigint {
  const product = scaled(q,6) * scaled(price,6) * BigInt(/^\d+$/.test(period) ? period : '1');
  return (product + 5000000000n) / 10000000000n;
}
export function taxCents(base: bigint, rate: string): bigint {
  return (base * scaled(rate, 4) + 500000n) / 1000000n;
}
export const validRate = (value: string) => !value || (/^\d+(,\d{0,4})?$/.test(value) && scaled(value,4) <= 1000000n);

export function brlCents(cents: bigint): string {
  const abs = (cents < 0n ? -cents : cents).toString().padStart(3,'0');
  return (cents < 0n ? '-R$ ' : 'R$ ') + abs.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,'.') + ',' + abs.slice(-2);
}
export const brl = (value: string) => brlCents(scaled(toPt(value),2));
