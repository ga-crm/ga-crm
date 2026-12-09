import { describe, expect, it } from 'vitest';
import { productMatcher } from '../../catalog/product-match.rules.js';

const product = (
  productCode: string,
  productName: string,
  productType: string | null,
  productRole: 'Chính' | 'Bổ trợ' = 'Bổ trợ',
) => ({ productCode, productName, productType, productRole });
const MAIN = 'BẢO HIỂM CHÍNH';
const COMPANION = 'SONG HÀNH BẢO VỆ';
const NAME = 'Liên kết đơn vị An Phát Đầu Tư Thịnh Vượng';

describe('A product of a file finds its code by type and name (decided 09/12/2026)', () => {
  const catalogue = [
    product('BHC-APDT', NAME, MAIN, 'Chính'),
    product('SH-APDT', NAME, COMPANION),
    product('OLD-APDT', NAME, null, 'Chính'),
    product('OLD-VP', 'Bảo Hiểm Hỗ Trợ Viện Phí', null),
  ];
  const match = productMatcher(catalogue);

  it('one name under two types has two codes, without marks and in any case', () => {
    expect(match({ productName: NAME, productType: MAIN })).toBe('BHC-APDT');
    expect(
      match({
        productName: 'lien ket don vi an phat dau tu thinh vuong',
        productType: 'song hành bảo vệ',
      }),
    ).toBe('SH-APDT');
  });

  it('an entry with no type stands for the types that have none of their own', () => {
    expect(
      match({
        productName: 'Bảo Hiểm Hỗ Trợ Viện Phí',
        productType: 'BẢO HIỂM BỔ SUNG',
      }),
    ).toBe('OLD-VP');
    expect(match({ productName: NAME, productType: 'LOẠI KHÁC' })).toBe(
      'OLD-APDT',
    );
  });

  it('PRD-6: text that names no type means the main product', () => {
    expect(match({ productName: NAME })).toBe('BHC-APDT');
  });

  it('links nothing when the catalogue lacks the name, has it under another type only, or twice alike', () => {
    expect(
      match({ productName: 'Không Có', productType: MAIN }),
    ).toBeUndefined();
    expect(
      productMatcher(catalogue.slice(0, 1))({
        productName: NAME,
        productType: COMPANION,
      }),
    ).toBeUndefined();
    expect(
      productMatcher([
        product('A', NAME, MAIN, 'Chính'),
        product('B', NAME, MAIN, 'Chính'),
      ])({ productName: NAME, productType: MAIN }),
    ).toBeUndefined();
  });
});
