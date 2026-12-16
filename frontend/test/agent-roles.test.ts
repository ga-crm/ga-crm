import { describe, expect, it } from 'vitest'
import { directorTitle, rankRole } from '../src/lib/agentRoles'

describe('roles on the agent tree (decided 15/12/2026)', () => {
  it('the head of the tree is the GA director, named with the GA, without saying GA twice', () => {
    expect(directorTitle('GA Thử nghiệm')).toBe('Giám đốc GA Thử nghiệm')
    expect(directorTitle('Hoàng Long')).toBe('Giám đốc GA Hoàng Long')
    expect(directorTitle(null)).toBe('Giám đốc GA')
  })

  it('each Success rank says what the person does, as the glossary defines it', () => {
    expect(rankRole('SUM')).toBe('Giám đốc GA, đứng đầu cây đại lý (GAD)')
    expect(rankRole('AD')).toBe('Quản trị viên (thư ký GA), ngay dưới Giám đốc GA, trên Trưởng ban')
    expect(rankRole('BM')).toBe('Trưởng ban, quản lý một Ban kinh doanh gồm nhiều phòng')
    expect(rankRole('SA')).toBe('Đại lý cao cấp, ngang cấp FC, tư vấn khách hàng như FC')
    expect(rankRole('UM')).toBe('Trưởng nhóm, quản lý một Phòng kinh doanh')
    expect(rankRole('FC')).toBe('Tư vấn tài chính, đại lý tuyến đầu')
    expect(rankRole('XYZ')).toBe('XYZ')
  })
})
