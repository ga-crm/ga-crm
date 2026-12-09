import { describe, expect, it } from 'vitest';
import { blankAddresses } from '../../privacy/address.rules.js';
import { Pseudonymizer } from '../../privacy/pseudonymizer.rules.js';

const A = '[địa chỉ]';

describe('AI-19, PDP-7: home addresses in free text', () => {
  it.each([
    ['Nhà ở 45/3 Lê Lợi, P. Bến Thành, Q.1, TP.HCM, gọi trước khi tới', `Nhà ở ${A}, gọi trước khi tới`],
    ['Địa chỉ: số 12 ngõ 34 phố Huế, Hai Bà Trưng, Hà Nội.', `Địa chỉ: ${A}.`],
    ['khách ở hẻm 12 đường Trần Hưng Đạo nhé', `khách ở ${A} nhé`],
    ['Thôn Đông, xã Tân Lập, huyện Đan Phượng', A],
    ['Gặp tại chung cư Sunrise City căn hộ A1203 lúc 9h', `Gặp tại ${A} lúc 9h`],
    ['ấp 3 xã Phước Thạnh, huyện Củ Chi', A],
    ['Đ/c 105-107 Nguyễn Trãi, Quận 5', `Đ/c ${A}`],
    ['nhà số 8 Lý Thường Kiệt', `nhà ${A}`],
    ['Văn phòng ở 12 Lê Lợi, Quận 1', `Văn phòng ở ${A}`],
    ['Tổ 5, phường Quang Trung, TP Thái Nguyên', A],
    ['Chị ở P.Bến Nghé, Q.1', `Chị ở ${A}`],
    ['đi đường Lê Văn Lương 2 rẽ phải', `đi ${A} rẽ phải`],
  ])('hides "%s"', (text, expected) => {
    expect(blankAddresses(text)).toBe(expected);
  });

  it.each([
    // A district or province on its own names no home
    'Khách sống ở Hà Nội, muốn gặp cuối tuần',
    'Khách ở quận 7, hẹn chiều thứ Sáu',
    'Chuyển vào thành phố Hồ Chí Minh từ tháng 3',
    // Ordinary words that are also address words
    'Trên đường đi làm khách gọi lại',
    'Công ty tổ chức hội thảo vào tháng 12',
    'Nắm căn bản về quyền lợi, cần tư vấn thêm',
    // Dates, amounts and ages
    'Hẹn 05/12 Thứ Sáu tại quán cà phê',
    'Phí 12 triệu, khách 35 tuổi, hợp đồng 2 năm',
    'Đã gửi 3 Bảng minh họa',
  ])('keeps "%s"', (text) => {
    expect(blankAddresses(text)).toBe(text);
  });

  it('scrub hides addresses after names, phones and numbers, leaving their tokens', () => {
    const names = new Pseudonymizer();
    names.tokenFor('L', 'lead-1', 'Nguyễn Văn An');
    expect(
      names.scrub('Nguyễn Văn An, 0912 345 678, nhà ở 45/3 Lê Lợi, P. Bến Thành, Q.1. Hẹn thứ Sáu.'),
    ).toBe(`[L1], [sđt], nhà ở ${A}. Hẹn thứ Sáu.`);
  });
});
