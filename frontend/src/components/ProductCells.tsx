import { Link } from 'react-router-dom'
import { formatVnd, t } from '../i18n'
import { Badge, NotSet, TruncatedText } from './ui'

/** A product by name; one the shared catalogue has opens its page (TENANT-5). */
export function ProductName({ name, code, inCatalogue }: { name: string | null; code: string | null; inCatalogue: boolean }) {
  if (!name) return <NotSet />
  return (
    <TruncatedText text={name}>
      {inCatalogue && code ? (
        <Link to={`/products/${encodeURIComponent(code)}`} className="text-primary hover:underline">
          {name}
        </Link>
      ) : (
        name
      )}
    </TruncatedText>
  )
}

/** A sum in VND, or the insurer's "Chi tiết theo điều khoản Hợp đồng", short with the whole text on hover. */
export function SumAssured({ value, note }: { value: number | null; note: string | null }) {
  if (value !== null) return formatVnd(value)
  return note ? <span title={note}>{t('productLines.byTerms')}</span> : <NotSet />
}

/** Green only while the product and its policy are both in force. */
export function ProductStatus({ status, active }: { status: string | null; active: boolean }) {
  return status ? <Badge tone={active ? 'success' : 'warning'}>{status}</Badge> : <NotSet />
}
