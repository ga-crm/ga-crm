import { describe, expect, it } from 'vitest';
import { Role } from '../../../../common/rbac.js';
import { seesClientContactOf, seesEveryContact, seesPhoneOf } from '../../privacy/contact-privacy.rules.js';

describe('PDP-3 (changed 03/12/2026 and 09/12/2026): contact data is for the agent who looks after the customer and the GA director', () => {
  const owners = ['00100004'];

  it('the agent who looks after the customer sees it', () => {
    expect(seesPhoneOf({ roles: [Role.FC], agentCode: '00100004' }, owners)).toBe(true);
  });

  it('the GA director sees every customer of the GA, with or without an agent code (09/12/2026)', () => {
    expect(seesPhoneOf({ roles: [Role.GAD], agentCode: '00100001' }, owners)).toBe(true);
    expect(seesPhoneOf({ roles: [Role.GAD] }, owners)).toBe(true);
    expect(seesPhoneOf({ roles: [Role.GAD], agentCode: '00100001' }, [null])).toBe(true);
    expect(seesEveryContact({ roles: [Role.GAD] })).toBe(true);
  });

  it('a line manager, Admin and another agent do not', () => {
    expect(seesPhoneOf({ roles: [Role.UM, Role.FC], agentCode: '00100002' }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.BM], agentCode: '00100003' }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.Admin] }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.FC], agentCode: '00100009' }, owners)).toBe(false);
    expect(seesEveryContact({ roles: [Role.Admin, Role.BM, Role.UM, Role.FC] })).toBe(false);
  });

  it('decided 15/12/2026: a line manager sees the contact of a lead of their line, given as `line`', () => {
    const line = ['00100003', '00100004'];
    expect(seesPhoneOf({ roles: [Role.UM, Role.FC], agentCode: '00100003' }, owners, line)).toBe(true);
    // A customer outside the line, or one nobody looks after, stays masked
    expect(seesPhoneOf({ roles: [Role.UM, Role.FC], agentCode: '00100003' }, ['00100095'], line)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.UM, Role.FC], agentCode: '00100003' }, [null], line)).toBe(false);
    // Without an agent code a line gives nothing
    expect(seesPhoneOf({ roles: [Role.BM] }, owners, line)).toBe(false);
  });

  it('no agent sees the contact of a customer no one looks after', () => {
    expect(seesPhoneOf({ roles: [Role.FC], agentCode: '00100004' }, [])).toBe(false);
    expect(seesPhoneOf({ roles: [Role.Admin] }, [null])).toBe(false);
  });

  it('decided 15/12/2026: a client’s contact also reaches Admin, and a line manager for their line', () => {
    const line = ['00100003', '00100004'];
    expect(seesClientContactOf({ roles: [Role.Admin] }, owners, [])).toBe(true);
    expect(seesClientContactOf({ roles: [Role.UM, Role.FC], agentCode: '00100003' }, owners, line)).toBe(true);
    expect(seesClientContactOf({ roles: [Role.GAD] }, owners, [])).toBe(true);
    expect(seesClientContactOf({ roles: [Role.FC], agentCode: '00100004' }, owners, ['00100004'])).toBe(true);
    // Outside the line, and another agent, stay masked
    expect(seesClientContactOf({ roles: [Role.UM, Role.FC], agentCode: '00100003' }, ['00100095'], line)).toBe(false);
    expect(seesClientContactOf({ roles: [Role.FC], agentCode: '00100009' }, owners, ['00100009'])).toBe(false);
  });
});
