import { describe, expect, it } from 'vitest';
import { brl, canonical, decimalPt, lineCents, taxCents, validRate, moneyMask } from './oc-money';
describe('OC: decimal brasileiro e arredondamento',()=>{
  it('formata e serializa moeda',()=>{
    expect(moneyMask('123456')).toBe('1.234,56');
    expect(canonical('200.000,01')).toBe('200000.01');
    expect(brl('200000.01')).toBe('R$ 200.000,01');
  });
  it('calcula impostos em centavos sem erro binário',()=>{
    expect(taxCents(23850000n,'3,25')).toBe(775125n);
    expect(taxCents(302n,'50')).toBe(151n);
    expect(validRate('100,0001')).toBe(false);
    expect(validRate('3,25')).toBe(true);
  });
  it('preserva até seis decimais e calcula por item',()=>{
    expect(decimalPt('12345,6789012')).toBe('12.345,678901');
    expect(lineCents('3','1,005','')).toBe(302n);
    expect(lineCents('1,5','2,345678','3')).toBe(1056n);
  });
});
