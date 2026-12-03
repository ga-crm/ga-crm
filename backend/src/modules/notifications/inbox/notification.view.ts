import type { Notification } from '../shared/notification.entities.js';

/** Which name a notification shows: its task, else its lead, client or user. */
export function subjectKey(
  data: Record<string, string | number> | undefined,
): string {
  if (!data) return '';
  for (const field of [
    'taskId',
    'leadId',
    'clientId',
    'userId',
    'conversationId',
  ])
    if (typeof data[field] === 'string') return `${field}:${data[field]}`;
  return '';
}

/** A line of the list, with the name it mentions (NTF-4). */
export function toInboxItem(item: Notification, names: Map<string, string>) {
  return {
    id: item.id,
    type: item.type,
    data: item.data ?? {},
    subject: names.get(subjectKey(item.data)) ?? null,
    link: item.link,
    read: !!item.readAt,
    createdAt: item.createdAt,
  };
}
