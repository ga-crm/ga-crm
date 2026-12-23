import { t, tDynamic } from '../i18n'
import { FEEDBACK_KINDS, feedbackKindStatus } from './feedback'
import type { FeedbackKind, NotificationItem } from './types'

/** Decided 15/12/2026 (owner): events nobody can turn off; the settings page shows them ticked and locked. */
export const ALWAYS_ON: readonly string[] = ['TEAM_COMMENT']

/** NTF-2: every event this build sends, in the order the settings page lists them. */
export const NOTIFICATION_TYPES = [
  'LEAD_ASSIGNED',
  'LEAD_SUPPORT',
  'ASSIGN_REQUESTED',
  'ASSIGN_DECIDED',
  'LEAD_COMMENT',
  'MENTION',
  'LEAD_DEADLINE_SOON',
  'LEAD_CARE_DUE',
  'LEAD_NEXT_MISSED',
  'APPOINTMENT_SOON',
  'TASK_DUE',
  'TASKS_OVERDUE',
  'CLIENT_ASSIGNED',
  'CLIENT_COMMENT',
  'CLIENT_SIGNALS',
  'TEAM_OVERDUE',
  'TEAM_CARE_DUE',
  'TEAM_NEXT_MISSED',
  'TEAM_CONTACT',
  'TEAM_LEAD',
  'TEAM_CLIENT',
  'TEAM_COMMENT',
  'PRODUCT_CODES_PENDING',
  'IMPORT_REVIEW',
  'SHEET_SYNC',
  'INVITE_ACCEPTED',
  'FORM_REREGISTERED',
  'CHAT_MENTION',
  'CHAT_UNREAD',
  'DEPARTED_WORK',
  'AI_AUTOMATION',
  'FEEDBACK_NEW',
] as const

const time = (at: string | number) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(at))

/**
 * Decided 16/12/2026 (owner): the second line of a team notice, naming the leads or clients it is
 * about: "chị Lan, anh Hùng và 3 lead khác". Null for a notice that names none.
 */
export function notificationDetail(item: NotificationItem): string | null {
  if (!item.records) return null
  const clients = item.type === 'TEAM_CLIENT'
  const { names, total } = item.records
  if (total === 0) return t(clients ? 'notification.clientsGone' : 'notification.leadsGone')
  const more = total - names.length
  const listed = names.join(t('notification.and'))
  return more > 0 ? t(clients ? 'notification.moreClients' : 'notification.moreLeads', { names: listed, count: more }) : listed
}

/** The sentence a notification shows. Names come from the API at read time (NTF-4). */
export function notificationText(item: NotificationItem): string {
  const count = Number(item.data.count ?? 0)
  const name = item.subject ?? t('notification.unknown')
  switch (item.type) {
    case 'LEAD_ASSIGNED':
      return count === 1 ? t('notification.leadAssignedOne', { name }) : t('notification.leadAssignedMany', { count })
    case 'LEAD_SUPPORT':
      return t('notification.leadSupport', { name })
    // Decided 27/11/2026: assignments waiting for the GA director
    case 'ASSIGN_REQUESTED':
      // Decided 29/11/2026: a supporter asking to leave a lead comes the same way
      if (item.data.kind === 'LEAVE_SUPPORT') return t('notification.leaveRequested', { name })
      if (item.data.kind === 'SUPPORT') return t('notification.supportRequested', { name })
      return t(item.data.kind === 'CLIENT' ? 'notification.assignRequestedClients' : 'notification.assignRequestedLeads', { count })
    case 'ASSIGN_DECIDED':
      if (item.data.kind === 'LEAVE_SUPPORT') return t(item.data.status === 'APPROVED' ? 'notification.leaveApproved' : 'notification.leaveRejected', { name })
      if (item.data.kind === 'SUPPORT') return t(item.data.status === 'APPROVED' ? 'notification.supportApproved' : 'notification.supportRejected', { name })
      return t(item.data.status === 'APPROVED' ? 'notification.assignApproved' : 'notification.assignRejected', { count })
    case 'CLIENT_ASSIGNED':
      return count === 1 ? t('notification.clientAssignedOne', { name }) : t('notification.clientAssignedMany', { count })
    case 'LEAD_COMMENT':
      return t('notification.leadComment', { name })
    case 'CLIENT_COMMENT':
      return t('notification.clientComment', { name })
    case 'MENTION':
      return item.data.clientId ? t('notification.mentionClient', { name }) : t('notification.mentionLead', { name })
    case 'LEAD_DEADLINE_SOON':
      return count === 1 ? t('notification.deadlineOne', { name }) : t('notification.deadlineMany', { count })
    // Decided 22/12/2026 (owner): leads past the care cadence of their care result
    case 'LEAD_CARE_DUE':
      return count === 1 ? t('notification.careDueOne', { name }) : t('notification.careDueMany', { count })
    // Decided 22/12/2026 (owner): leads past their promised day with no care logged since
    case 'LEAD_NEXT_MISSED':
      return count === 1 ? t('notification.nextMissedOne', { name }) : t('notification.nextMissedMany', { count })
    case 'APPOINTMENT_SOON':
      return t('notification.appointment', { name, time: item.data.at ? time(item.data.at) : '' })
    case 'TASK_DUE':
      return t('notification.taskDue', { name })
    case 'TASKS_OVERDUE':
      return t('notification.tasksOverdue', { count })
    case 'TEAM_OVERDUE':
      return t('notification.teamOverdue', { count })
    case 'TEAM_CARE_DUE':
      return t('notification.teamCareDue', { count })
    case 'TEAM_NEXT_MISSED':
      return t('notification.teamNextMissed', { count })
    // Decided 09/12/2026: what an agent did, for their direct manager; never the customer's name
    case 'TEAM_CONTACT':
      return t('notification.teamContact', { name, count })
    case 'TEAM_LEAD':
      if (item.data.kind === 'LEAD_NEW') return t('notification.teamLeadNew', { name, count })
      if (item.data.kind === 'LEAD_DROPPED') return t('notification.teamLeadDropped', { name, count })
      return t('notification.teamLeadStage', { name, count, stage: tDynamic(`stage.${item.data.stage}`, String(item.data.stage)) })
    case 'TEAM_CLIENT':
      // Decided 22/12/2026 (owner): a contact recorded on a client
      if (item.data.kind === 'CLIENT_CONTACT') return t('notification.teamClientContact', { name, count })
      return t(item.data.kind === 'POLICY_NEW' ? 'notification.teamPolicyNew' : 'notification.teamClientNew', { name, count })
    // Decided 15/12/2026: an agent's comment, for the GA director, Admin and the agent's manager
    case 'TEAM_COMMENT':
      return t(item.data.clientId ? 'notification.teamCommentClient' : 'notification.teamCommentLead', { author: item.author ?? t('notification.unknown'), name })
    // Decided 09/12/2026: codes a client file named that wait for the GA director or Admin
    case 'PRODUCT_CODES_PENDING':
      return t('notification.productCodesPending', { count })
    // Decided 17/12/2026: someone in the GA sent feedback on the platform, for the GA director
    case 'FEEDBACK_NEW':
      return t('notification.feedbackNew', { author: item.author ?? t('notification.unknown'), kind: FEEDBACK_KINDS.includes(item.data.kind as FeedbackKind) ? feedbackKindStatus(item.data.kind as FeedbackKind).label as string : String(item.data.kind ?? '') })
    // Decided 11/12/2026: a file sent for review, and what the GA director or Admin decided
    case 'IMPORT_REVIEW':
      switch (item.data.kind) {
        case 'APPROVED':
          return t('notification.importReview.APPROVED', { name, file: String(item.data.fileName ?? '') })
        case 'REJECTED':
          return t('notification.importReview.REJECTED', { name, file: String(item.data.fileName ?? '') })
        case 'REVERTED':
          return t('notification.importReview.REVERTED', { name, file: String(item.data.fileName ?? '') })
        case 'REVERTED_PART':
          return t('notification.importReview.REVERTED_PART', { name, file: String(item.data.fileName ?? '') })
        default:
          return t('notification.importReview.SUBMITTED', { name, file: String(item.data.fileName ?? '') })
      }
    // Decided 23/12/2026: the linked Google Sheet stopped, for the GA director and Admin
    case 'SHEET_SYNC':
      return t(item.data.kind === 'BLOCKED' ? 'notification.sheetBlocked' : 'notification.sheetFailed', { count, what: t(item.data.sheet === 'CLIENTS' ? 'notification.sheetClients' : 'notification.sheetLeads') })
    case 'CLIENT_SIGNALS': {
      const parts = [
        Number(item.data.premiumDue) > 0 && t('notification.signalPremium', { count: item.data.premiumDue }),
        Number(item.data.birthdays) > 0 && t('notification.signalBirthday', { count: item.data.birthdays }),
      ].filter(Boolean)
      return t('notification.signals', { what: parts.join(t('notification.and')) })
    }
    case 'FORM_REREGISTERED':
      return t('notification.formReregistered', { name })
    case 'CHAT_MENTION':
      return t('notification.chatMention', { name })
    case 'CHAT_UNREAD':
      return item.data.conversationId ? t('notification.chatUnreadGroup', { count, name }) : t('notification.chatUnreadDirect', { count, name })
    case 'DEPARTED_WORK':
      return t('notification.departedWork', { name, leads: Number(item.data.leads ?? 0), clients: Number(item.data.clients ?? 0) })
    case 'INVITE_ACCEPTED':
      return t('notification.inviteAccepted', { name })
    // Slice 7f: the assistant finished work the person switched on
    case 'AI_AUTOMATION':
      switch (item.data.kind) {
        case 'NEW_LEAD':
          return t('notification.aiAutomation.NEW_LEAD', { name })
        case 'BIRTHDAY':
          return t('notification.aiAutomation.BIRTHDAY', { name })
        case 'ANNIVERSARY':
          return t('notification.aiAutomation.ANNIVERSARY', { name })
        case 'WEEKLY':
          return t('notification.aiAutomation.WEEKLY')
        default:
          return t('notification.aiAutomation.MORNING')
      }
    default:
      return tDynamic(`notificationType.${item.type}`, item.type)
  }
}

/** "5 phút trước", or the date for anything older than a day. */
export function notificationAge(createdAt: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(createdAt).getTime()) / 60_000))
  if (minutes < 1) return t('notification.justNow')
  if (minutes < 60) return t('notification.minutesAgo', { count: minutes })
  if (minutes < 24 * 60) return t('notification.hoursAgo', { count: Math.floor(minutes / 60) })
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(createdAt))
}
