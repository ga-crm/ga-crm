import type { NotificationInput } from '../../notifications/notifications.api.js';

/** NTF-2: "được giao lead", one lead by name or "n lead". */
export function assignedNotice(ids: string[]): NotificationInput {
  return ids.length === 1
    ? {
        type: 'LEAD_ASSIGNED',
        data: { count: 1, leadId: ids[0] },
        link: `/leads/${ids[0]}`,
      }
    : {
        type: 'LEAD_ASSIGNED',
        data: { count: ids.length },
        link: '/leads?tab=isNew',
      };
}
