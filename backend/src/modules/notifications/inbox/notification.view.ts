import type { Notification } from '../shared/notification.entities.js';
import { groupOf } from '../shared/notification.rules.js';
import type { NoticeData } from '../shared/notification.rules.js';

/** Decided 16/12/2026 (owner): how many names of the leads or clients a team notice shows. */
const NAMED_RECORDS = 3;

/** Which name a notification shows: its task, else its lead, client or user. */
export function subjectKey(data: NoticeData | undefined): string {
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

/** The list a notice with records opens names the notice, which the list reads them from. */
const withNotice = (link: string, id: string): string =>
  `${link}${link.includes('?') ? '&' : '?'}notice=${id}`;

/** A line of the list, with the names it mentions (NTF-4). */
export function toInboxItem(item: Notification, names: Map<string, string>) {
  const { ids, ...data } = item.data ?? {};
  const records = Array.isArray(ids) ? ids : null;
  const recordNames = (records ?? []).flatMap((id) => {
    const name = names.get(`record:${id}`);
    return name ? [name] : [];
  });
  return {
    id: item.id,
    type: item.type,
    // Decided 16/12/2026 (owner): its group, whose hue and filter the list shows
    group: groupOf(item.type),
    data,
    subject: names.get(subjectKey(item.data)) ?? null,
    // Decided 15/12/2026: who wrote the comment, beside the lead or client it is on
    author:
      typeof item.data?.authorId === 'string'
        ? (names.get(`authorId:${item.data.authorId}`) ?? null)
        : null,
    // Decided 16/12/2026 (owner): the leads or clients a team notice is about, the first few by
    // name, and how many it names in all; opening it lists every one
    ...(records && {
      records: {
        names: recordNames.slice(0, NAMED_RECORDS),
        // A lead deleted since no longer counts, as the list it opens leaves it out
        total: recordNames.length,
      },
    }),
    link: records ? withNotice(item.link, item.id) : item.link,
    read: !!item.readAt,
    createdAt: item.createdAt,
  };
}
