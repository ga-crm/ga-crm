import { describe, expect, it } from 'vitest';
import { HEALTH_HIDDEN, Pseudonymizer, stripHealth } from '../../privacy/pseudonymizer.rules.js';

describe('AI-19: pseudonyms', () => {
  it('gives each record one stable token per conversation, numbered by type', () => {
    const names = new Pseudonymizer();
    expect(names.tokenFor('L', 'lead-1', 'Nguyễn Văn An')).toBe('[L1]');
    expect(names.tokenFor('K', 'client-1', 'Trần Thị Bình')).toBe('[K1]');
    expect(names.tokenFor('L', 'lead-2', 'Lê Hoa')).toBe('[L2]');
    expect(names.tokenFor('L', 'lead-1', 'Nguyễn Văn An')).toBe('[L1]');
    // The next turn rebuilds the same tokens from the stored map
    const again = new Pseudonymizer(names.map);
    expect(again.tokenFor('L', 'lead-2', 'Lê Hoa')).toBe('[L2]');
    expect(again.names).toEqual({
      L1: 'Nguyễn Văn An',
      K1: 'Trần Thị Bình',
      L2: 'Lê Hoa',
    });
  });

  it('replaces known full names and their last two words, longest first, on word edges', () => {
    const names = new Pseudonymizer();
    names.tokenFor('L', 'lead-1', 'Nguyễn Văn An');
    names.tokenFor('N', 'rel-1', 'Văn An Khang');
    expect(names.scrub('Gọi cho nguyễn văn an hôm nay, nhắc Văn An mang hồ sơ')).toBe(
      'Gọi cho [L1] hôm nay, nhắc [L1] mang hồ sơ',
    );
    expect(names.scrub('Văn An Khang là con của anh ấy')).toBe(
      '[N1] là con của anh ấy',
    );
    // Not inside a longer word
    expect(names.scrub('Văn Anh đến muộn')).toBe('Văn Anh đến muộn');
  });

  it('turns policy numbers into tokens before blanking other numbers', () => {
    const names = new Pseudonymizer();
    names.tokenFor('P', '000123456', '000123456');
    expect(names.scrub('Hợp đồng 000123456 sắp đáo hạn')).toBe(
      'Hợp đồng [P1] sắp đáo hạn',
    );
  });

  it('blanks e-mails, phone numbers and long numbers', () => {
    const names = new Pseudonymizer();
    expect(
      names.scrub(
        'Mail an.nguyen@gmail.com, gọi 0912 345 678 hoặc +84 912.345.678, CCCD 001203004567, STK 19034567890123',
      ),
    ).toBe('Mail [email], gọi [sđt] hoặc [sđt], CCCD [số], STK [số]');
    // Short numbers stay: amounts, ages, dates
    expect(names.scrub('Phí 12 triệu, khách 35 tuổi, hẹn 05/12')).toBe(
      'Phí 12 triệu, khách 35 tuổi, hẹn 05/12',
    );
  });
});

describe('AI-19, PDP-2: health sentences', () => {
  it('hides sentences about someone health and keeps product names', () => {
    expect(
      stripHealth(
        'Khách quan tâm bảo hiểm sức khỏe. Chồng chị đang điều trị tiểu đường! Hẹn gặp thứ Sáu.',
      ),
    ).toBe(
      `Khách quan tâm bảo hiểm sức khỏe. ${HEALTH_HIDDEN} Hẹn gặp thứ Sáu.`,
    );
    expect(stripHealth('Muốn thêm quyền lợi bệnh hiểm nghèo cho con')).toBe(
      'Muốn thêm quyền lợi bệnh hiểm nghèo cho con',
    );
    expect(stripHealth('Đang mang thai tháng thứ 5\nCần tư vấn gấp')).toBe(
      `${HEALTH_HIDDEN}\nCần tư vấn gấp`,
    );
  });
});
