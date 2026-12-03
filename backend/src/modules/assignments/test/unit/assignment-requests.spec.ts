import { Role } from '../../../../common/rbac.js';
import {
  agentCodesOf,
  recordIdsOf,
  requestView,
  userIdsOf,
} from '../../requests/assignment-request.view.js';
import {
  assignsOutright,
  decidedNotice,
  decidersOf,
  decides,
  requestedNotice,
  statusOf,
} from '../../requests/assignment-requests.rules.js';
import type { RequestRow } from '../../requests/assignment-requests.types.js';

const LEAD = '0193a000-0000-7000-8000-000000000001';
const CLIENT = '0193a000-0000-7000-8000-000000000002';
const UM = '0193a000-0000-7000-8000-0000000000a1';
const GAD = '0193a000-0000-7000-8000-0000000000a2';

const row = (patch: Partial<RequestRow> = {}): RequestRow => ({
  id: 'r1',
  kind: 'LEAD',
  recordIds: [LEAD],
  toAgentCode: '00100004',
  requestedBy: UM,
  createdAt: new Date('2026-11-27T02:00:00Z'),
  status: 'PENDING',
  decidedBy: null,
  decidedAt: null,
  note: null,
  reason: null,
  ...patch,
});

describe('who decides an assignment request (decided 27/11 and 29/11/2026)', () => {
  it('the GA director assigns outright; anyone else asks', () => {
    expect(assignsOutright({ roles: [Role.GAD] })).toBe(true);
    expect(assignsOutright({ roles: [Role.Admin] })).toBe(false);
    expect(assignsOutright({ roles: [Role.UM, Role.FC] })).toBe(false);
  });

  it('the director decides every kind; Admin only requests for a supporter', () => {
    for (const kind of ['LEAD', 'CLIENT', 'SUPPORT', 'LEAVE_SUPPORT'] as const)
      expect(decides({ roles: [Role.GAD] }, kind)).toBe(true);
    expect(decides({ roles: [Role.Admin] }, 'SUPPORT')).toBe(true);
    expect(decides({ roles: [Role.Admin] }, 'LEAD')).toBe(false);
    expect(decides({ roles: [Role.Admin] }, 'LEAVE_SUPPORT')).toBe(false);
    expect(decides({ roles: [Role.UM] }, 'SUPPORT')).toBe(false);
  });

  it('a request for a supporter is sent to Admin too', () => {
    expect(decidersOf('SUPPORT')).toEqual(['GAD', 'ADMIN']);
    expect(decidersOf('LEAD')).toEqual(['GAD']);
    expect(decidersOf('LEAVE_SUPPORT')).toEqual(['GAD']);
  });

  it('the list filters only by a known status', () => {
    expect(statusOf('APPROVED')).toBe('APPROVED');
    expect(statusOf('approved')).toBeUndefined();
    expect(statusOf(undefined)).toBeUndefined();
  });
});

describe('notices of a request', () => {
  it('the deciders learn how many records wait, and which lead for a supporter', () => {
    expect(requestedNotice('r1', 'LEAD', [LEAD, CLIENT])).toEqual({
      type: 'ASSIGN_REQUESTED',
      data: { requestId: 'r1', count: 2, kind: 'LEAD' },
      link: '/assignment-requests',
    });
    expect(requestedNotice('r2', 'LEAVE_SUPPORT', [LEAD])).toEqual({
      type: 'ASSIGN_REQUESTED',
      data: { requestId: 'r2', count: 1, kind: 'LEAVE_SUPPORT', leadId: LEAD },
      link: '/assignment-requests',
    });
  });

  it('the requester learns the answer; a supporter request links to the lead', () => {
    expect(decidedNotice(row(), 'REJECTED')).toEqual({
      type: 'ASSIGN_DECIDED',
      data: { requestId: 'r1', status: 'REJECTED', count: 1, kind: 'LEAD' },
      link: '/assignment-requests',
    });
    expect(decidedNotice(row({ kind: 'SUPPORT' }), 'APPROVED')).toEqual({
      type: 'ASSIGN_DECIDED',
      data: {
        requestId: 'r1',
        status: 'APPROVED',
        count: 1,
        kind: 'SUPPORT',
        leadId: LEAD,
      },
      link: `/leads/${LEAD}?tab=support`,
    });
  });
});

describe('the request page', () => {
  const rows = [
    row(),
    row({
      id: 'r2',
      kind: 'CLIENT',
      recordIds: [CLIENT],
      toAgentCode: null,
      status: 'APPROVED',
      decidedBy: GAD,
    }),
  ];

  it('names leads for every kind but CLIENT, and each person once', () => {
    expect(recordIdsOf(rows)).toEqual({ leadIds: [LEAD], clientIds: [CLIENT] });
    expect(userIdsOf(rows)).toEqual([UM, GAD]);
  });

  it('shows the records by name with the agent who has them, never a phone', () => {
    const records = new Map([
      [LEAD, { id: LEAD, name: 'Nguyễn Văn A', agentCode: '00100002' }],
      [CLIENT, { id: CLIENT, name: 'Trần Thị B', agentCode: null }],
    ]);
    expect(agentCodesOf(rows, records)).toEqual(['00100004', '00100002']);
    const names = {
      records,
      users: new Map([
        [UM, 'Quản lý'],
        [GAD, 'Giám đốc'],
      ]),
      agents: new Map([['00100004', 'Đại lý 4']]),
    };
    expect(requestView(rows[0], names)).toMatchObject({
      requestedBy: 'Quản lý',
      decidedBy: null,
      to: { code: '00100004', name: 'Đại lý 4' },
      records: [
        {
          id: LEAD,
          name: 'Nguyễn Văn A',
          from: { code: '00100002', name: null },
        },
      ],
    });
    expect(requestView(rows[1], names)).toMatchObject({
      decidedBy: 'Giám đốc',
      to: null,
      records: [{ id: CLIENT, name: 'Trần Thị B', from: null }],
    });
  });
});
