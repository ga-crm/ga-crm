import { describe, expect, it } from 'vitest';
import { Role } from '../../../../common/rbac.js';
import { seesPhoneOf } from '../../privacy/contact-privacy.rules.js';

describe('PDP-3 (changed 03/12/2026): contact data is only for the agent who looks after the customer', () => {
  const owners = ['00100004'];

  it('the agent who looks after the customer sees it', () => {
    expect(seesPhoneOf({ roles: [Role.FC], agentCode: '00100004' }, owners)).toBe(true);
  });

  it('the GA director, a line manager, Admin and another agent do not', () => {
    expect(seesPhoneOf({ roles: [Role.GAD], agentCode: '00100001' }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.GAD] }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.UM, Role.FC], agentCode: '00100002' }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.Admin] }, owners)).toBe(false);
    expect(seesPhoneOf({ roles: [Role.FC], agentCode: '00100009' }, owners)).toBe(false);
  });

  it('nobody sees the contact of a customer no one looks after', () => {
    expect(seesPhoneOf({ roles: [Role.GAD], agentCode: '00100001' }, [null])).toBe(false);
    expect(seesPhoneOf({ roles: [Role.FC], agentCode: '00100004' }, [])).toBe(false);
  });
});
