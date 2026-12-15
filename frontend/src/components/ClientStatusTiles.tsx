import { CalendarX, Check, CircleCheck, CircleOff, Files, Lightbulb, Minus, TriangleAlert, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useState } from 'react'
import { t } from '../i18n'
import { vietnamDayOf } from '../lib/calendarGrid'
import type { CellStatus, CellTone } from '../lib/cellTones'
import { yesNo } from '../lib/clientLabels'
import { policyStatus } from '../lib/statusCell'
import type { ClientDetail, ClientSignal } from '../lib/types'
import { DueDay } from './DueDate'
import { StatusTile, StatusTiles, StatusValue } from './StatusTile'

function DigitalService({ name, uses }: { name: string; uses: boolean | null }) {
  const Icon = uses === null ? Minus : uses ? Check : X
  return (
    <span className={cn('inline-flex items-center gap-1', !uses && 'font-normal text-ink-meta')}>
      <Icon aria-hidden className="size-4 flex-none" />
      {name}
      <span className="sr-only">{yesNo(uses) ?? '-'}</span>
    </span>
  )
}

/** Money owed and policies out of force need someone now; the other signals are chances to care. */
const URGENT: ClientSignal['code'][] = ['UNPAID', 'APL', 'NOT_ACTIVE', 'LAPSED']

/** The tone of a day something falls due, as `DueDay` draws it: past red, today blue, within a week amber. */
function dueTone(day: string, today: string): CellTone {
  if (day < today) return 'red'
  if (day === today) return 'blue'
  const soon = new Date(`${today}T00:00:00Z`)
  soon.setUTCDate(soon.getUTCDate() + 7)
  return day <= soon.toISOString().slice(0, 10) ? 'amber' : 'gray'
}

/**
 * Decided 16/12/2026 (owner, client page layout A): the client's state at a glance, coloured as in the
 * client tables: their policies (red when one is out of force), the next premium due, what needs
 * doing (section 10.11 signals) and the digital services they use. The first three open where the
 * detail is.
 */
export function ClientStatusTiles({ detail, onPolicies, onPolicy, onCare }: { detail: ClientDetail; onPolicies: () => void; onPolicy: (policyNo: string) => void; onCare: () => void }) {
  const [today] = useState(() => vietnamDayOf(new Date()))
  const { client, policies, signals } = detail

  const active = policies.filter((policy) => policy.active).length
  const lapsed = policies.filter((policy) => policyStatus(policy.status, policy.active)?.tone === 'red').length
  const policyTile: CellStatus =
    policies.length === 0
      ? { tone: 'gray', label: t('clients.tileNoPolicies'), icon: Files }
      : lapsed > 0
        ? { tone: 'red', label: t('clients.tileLapsed', { active, total: policies.length, n: lapsed }), icon: CircleOff }
        : { tone: active > 0 ? 'ok' : 'amber', label: t('clients.tilePoliciesValue', { active, total: policies.length }), icon: active > 0 ? CircleCheck : TriangleAlert }

  // The earliest premium due on a policy in force
  const next = policies
    .filter((policy) => policy.active && policy.premiumDueDate)
    .map((policy) => ({ policyNo: policy.policyNo, day: policy.premiumDueDate!.slice(0, 10) }))
    .sort((a, b) => a.day.localeCompare(b.day))[0]

  const urgent = signals.filter((signal) => URGENT.includes(signal.code)).length
  const chances = signals.length - urgent
  const signalTile: CellStatus =
    urgent > 0
      ? { tone: 'red', label: t('clients.tileUrgent', { n: urgent }), icon: TriangleAlert }
      : chances > 0
        ? { tone: 'blue', label: t('clients.tileChances', { n: chances }), icon: Lightbulb }
        : { tone: 'gray', label: t('clients.tileNoSignals'), icon: Lightbulb }

  const digital = client.usesDconnect === true && client.ekycRegistered === true
  return (
    <StatusTiles>
      <StatusTile label={t('clients.tilePolicies')} tone={policyTile.tone} onClick={onPolicies} action={t('clients.tileOpenPolicies')}>
        <StatusValue status={policyTile} />
      </StatusTile>
      {next ? (
        <StatusTile label={t('clients.tileDue')} tone={dueTone(next.day, today)} onClick={() => onPolicy(next.policyNo)} action={t('clients.tileOpenPolicy', { no: next.policyNo })} title={t('clients.tileDueTitle', { no: next.policyNo })}>
          <DueDay day={next.day} />
        </StatusTile>
      ) : (
        <StatusTile label={t('clients.tileDue')} tone="gray">
          <StatusValue status={{ tone: 'gray', label: t('clients.tileNoDue'), icon: CalendarX }} />
        </StatusTile>
      )}
      <StatusTile label={t('clients.signals')} tone={signalTile.tone} onClick={onCare} action={t('clients.tileOpenCare')}>
        <StatusValue status={signalTile} />
      </StatusTile>
      <StatusTile label={t('clients.tileDigital')} tone={digital ? 'ok' : 'gray'}>
        {/* Each service with a tick when the client uses it, a cross when not, a dash when unknown */}
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5" title={t('clients.tileDigitalValue', { dconnect: yesNo(client.usesDconnect) ?? '-', ekyc: yesNo(client.ekycRegistered) ?? '-' })}>
          <DigitalService name="D-Connect" uses={client.usesDconnect} />
          <DigitalService name="eKYC" uses={client.ekycRegistered} />
        </span>
      </StatusTile>
    </StatusTiles>
  )
}

