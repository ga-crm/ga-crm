import { X, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleHelp, CircleMinus, CircleX, Copy, Ellipsis, Eye, EyeOff, Info, Minus, Search, SlidersHorizontal, Star, Trash2, TriangleAlert } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Fragment, isValidElement, use, useEffect, useRef, useState } from 'react'
import { Button as AntButton } from 'antd'
import type { ButtonProps as AntButtonProps } from 'antd'
import { Link, useHref, useNavigate } from 'react-router-dom'
import type { ComponentProps, CSSProperties, ElementType, FormEvent, ReactNode, Ref } from 'react'
import { Alert as AlertBox } from '@/components/shadcn/alert'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/shadcn/alert-dialog'
import { Badge as BadgeBase } from '@/components/shadcn/badge'
import { Card as CardBase } from '@/components/shadcn/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible'
import { Checkbox as CheckboxBase } from '@/components/shadcn/checkbox'
import { Switch as SwitchBase } from '@/components/shadcn/switch'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/shadcn/command'
import { Dialog as DialogRoot, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/shadcn/dropdown-menu'
import { Input as InputBase } from '@/components/shadcn/input'
import { Label } from '@/components/shadcn/label'
import { NativeSelect } from '@/components/shadcn/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover'
import { RadioGroup as RadioGroupBase, RadioGroupCard, RadioGroupItem } from '@/components/shadcn/radio-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/shadcn/tabs'
import { Textarea as TextareaBase } from '@/components/shadcn/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/shadcn/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/shadcn/tooltip'
import { cn } from '@/lib/utils'
import { CELL_ICONS } from '../lib/cellTones'
import type { CellStatus } from '../lib/cellTones'
import { DialogAccentContext } from '../lib/dialogAccent'
import { t } from '../i18n'
import { toast } from '../lib/toast'
import type { ButtonVariant } from './buttonStyles'

export { Toaster } from '@/components/shadcn/sonner'
export { TooltipProvider } from '@/components/shadcn/tooltip'

/*
  The app's component kit, built on shadcn/ui (src/components/shadcn, Radix underneath) and styled by
  the tokens of index.css. Screens import from here, so names and props stay the same everywhere.
*/

/** Horizontal padding of the content pane. The pane uses the full width next to the sidebar. */
export const CONTAINER = 'w-full px-4 md:px-6'

export function Container({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`${CONTAINER} ${className}`}>{children}</div>
}

/**
 * `compact` hides the name from 1024 px up, where the sidebar can collapse; phones always show it.
 * `onNav` sets the name on the navy sidebar (decided 16/12/2026, layout B).
 */
export function Logo({ compact = false, onNav = false }: { compact?: boolean; onNav?: boolean }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className="flex size-8 flex-none items-center justify-center rounded-md bg-primary text-caption font-bold text-on-primary">
        GA
      </span>
      <span className={`text-nav font-medium ${onNav ? 'text-rail-ink' : 'text-ink'} transition-opacity duration-150 motion-reduce:transition-none ${compact ? 'lg:opacity-0' : 'delay-75'}`}>{t('app.name')}</span>
    </span>
  )
}


/**
 * Decided 30/11/2026: every button is Ant Design's Button, one size everywhere (36 px from 768 px,
 * 44 px on phones; AntdTheme and index.css). The app's kinds map onto antd's: primary is the main
 * action, secondary antd's default, dashed, ghost a blue text button, danger a red outlined one. A
 * button holding only an icon (aria-hidden) is square.
 */
function antdLook(variant: ButtonVariant): Pick<AntButtonProps, 'type' | 'color' | 'variant' | 'danger'> {
  if (variant === 'primary') return { type: 'primary' }
  if (variant === 'dashed') return { type: 'dashed' }
  if (variant === 'ghost') return { color: 'primary', variant: 'text' }
  if (variant === 'danger') return { danger: true }
  return { type: 'default' }
}

const onlyIcon = (children: ReactNode) => isValidElement<{ 'aria-hidden'?: unknown }>(children) && !!children.props['aria-hidden']

export function Button({
  variant = 'primary',
  className,
  type = 'button',
  children,
  ref,
  ...props
}: Omit<ComponentProps<'button'>, 'color'> & { variant?: ButtonVariant }) {
  return (
    <AntButton
      {...(props as Omit<AntButtonProps, 'type' | 'color' | 'variant'>)}
      ref={ref}
      {...antdLook(variant)}
      htmlType={type}
      className={className}
      icon={onlyIcon(children) ? children : undefined}
    >
      {onlyIcon(children) ? undefined : children}
    </AntButton>
  )
}

/**
 * A link that looks like a button: a screen of the app (`to`, opened by the router, so a new tab
 * still works) or a file (`href`, with `download`).
 */
export function LinkButton({
  to,
  state,
  href,
  download,
  newTab,
  variant = 'secondary',
  className,
  children,
}: { to?: string; /** Handed to the screen it opens, as `Link` does. */ state?: unknown; href?: string; download?: boolean; /** For another site, such as Google Sheets. */ newTab?: boolean; variant?: ButtonVariant; className?: string; children: ReactNode }) {
  const navigate = useNavigate()
  const target = useHref(to ?? '.')
  return (
    <AntButton
      {...antdLook(variant)}
      href={to ? target : href}
      download={download || undefined}
      {...(newTab && { target: '_blank', rel: 'noreferrer' })}
      className={className}
      onClick={(event) => {
        // Keep the browser's own handling for a new tab or window
        if (!to || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
        event.preventDefault()
        navigate(to, { state })
      }}
    >
      {children}
    </AntButton>
  )
}

/*
 * Text fields follow Ant Design's input (chosen 29/11/2026, docs/decisions.md) in the app's colours:
 * a light grey border, blue on hover, the brand blue and a 2 px pale ring when chosen, a light
 * placeholder that stays as it is, and a grey fill when disabled. Heights stay 44 px on phones and
 * 36 px from 768 px up. The ring is always drawn and transparent at rest, so choosing a field only
 * fades its colour in: an outline that appears on focus starts from the text colour and flashes dark.
 * Fields carry data-own-focus, which keeps the app-wide focus outline (index.css) off them.
 */
const FIELD_SIZE = 'h-auto min-h-11 w-full min-w-0 px-3 md:min-h-9'
const FIELD_TEXT = 'text-link text-ink-body md:text-caption placeholder:text-ink/25'
const FIELD_FRAME =
  'rounded-md border border-ink/15 bg-canvas outline-2 outline-solid outline-transparent transition-[border-color,background-color,outline-color] duration-200 ease-out motion-reduce:transition-none'
const FIELD_STATES =
  'hover:not-focus-visible:border-primary/70 focus-visible:border-primary focus-visible:outline-primary/10 aria-invalid:border-alert aria-invalid:hover:not-focus-visible:border-alert/70 aria-invalid:focus-visible:border-alert aria-invalid:focus-visible:outline-alert/10'
const FIELD_DISABLED = 'disabled:cursor-not-allowed disabled:bg-ink/4 disabled:text-ink/25 disabled:opacity-100 disabled:hover:not-focus-visible:border-ink/15'
const FIELD_CLASS = cn(FIELD_SIZE, FIELD_TEXT, FIELD_FRAME, FIELD_STATES, FIELD_DISABLED)
/** A read-only field shows its value on a grey fill and does not react to the mouse. */
const FIELD_READ_ONLY = 'read-only:bg-chrome read-only:hover:not-focus-visible:border-ink/15'

/** Sets a field's value as typing would, so React's onChange and React Hook Form both see it. */
function typeInto(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

export type InputProps = ComponentProps<'input'> & {
  /** An icon in front of the text, such as a search glass. */
  icon?: ReactNode
  /** Text or an icon after the text, such as a unit. */
  suffix?: ReactNode
  /** A button that empties the field, shown while it has text. */
  allowClear?: boolean
  /** The number of characters typed, against `maxLength` when there is one. */
  showCount?: boolean
}

/**
 * A text field. With `icon`, `suffix`, `allowClear` or `showCount`, or as a password (which gets a
 * button to show it), the border moves to a box around the field and those parts, and `className`
 * goes on that box. Works the same with `value` and with React Hook Form's `register`.
 */
export function Input({ className, icon, suffix, allowClear = false, showCount = false, ref, onChange, ...props }: InputProps) {
  const password = props.type === 'password'
  const [shown, setShown] = useState(false)
  const inner = useRef<HTMLInputElement | null>(null)
  const controlled = props.value !== undefined
  const [typed, setTyped] = useState(() => String(props.defaultValue ?? ''))
  const text = controlled ? String(props.value ?? '') : typed
  if (!icon && !suffix && !allowClear && !showCount && !password) {
    return <InputBase data-own-focus ref={ref} onChange={onChange} className={cn(FIELD_CLASS, FIELD_READ_ONLY, className)} {...props} />
  }
  const setRef = (element: HTMLInputElement | null) => {
    inner.current = element
    // React Hook Form registers through the ref and may have filled the field already
    if (element && !controlled && element.value !== typed) setTyped(element.value)
    if (typeof ref === 'function') ref(element)
    else if (ref) ref.current = element
  }
  const still = props.disabled || props.readOnly
  const invalid = props['aria-invalid'] === true || props['aria-invalid'] === 'true'
  return (
    <div
      data-slot="input-box"
      className={cn(
        FIELD_SIZE,
        FIELD_FRAME,
        'flex items-center gap-2',
        !still && 'hover:not-focus-within:border-primary/70 focus-within:border-primary focus-within:outline-primary/10',
        invalid && 'border-alert hover:not-focus-within:border-alert/70 focus-within:border-alert focus-within:outline-alert/10',
        props.readOnly && 'bg-chrome',
        props.disabled && 'cursor-not-allowed bg-ink/4',
        className,
      )}
    >
      {icon && <span className="flex flex-none text-ink/45 [&_svg]:size-4">{icon}</span>}
      <input
        data-slot="input"
        data-own-focus
        ref={setRef}
        {...props}
        type={password && shown ? 'text' : props.type}
        onChange={(event) => {
          if (!controlled) setTyped(event.target.value)
          onChange?.(event)
        }}
        className={cn(FIELD_TEXT, 'min-w-0 flex-1 self-stretch bg-transparent outline-none disabled:cursor-not-allowed disabled:text-ink/25')}
      />
      {allowClear && !still && (
        // Kept in place and faded while empty, so the text never shifts when it appears
        <button
          type="button"
          aria-label={t('common.clear')}
          tabIndex={text ? 0 : -1}
          onClick={() => {
            if (!inner.current) return
            typeInto(inner.current, '')
            inner.current.focus()
          }}
          className={cn(FIELD_BUTTON, 'text-ink/25 hover:text-ink/45', !text && 'pointer-events-none opacity-0')}
        >
          <CircleX aria-hidden size={16} />
        </button>
      )}
      {password && (
        <button
          type="button"
          aria-label={shown ? t('field.hidePassword') : t('field.showPassword')}
          aria-pressed={shown}
          disabled={props.disabled}
          onClick={() => setShown(!shown)}
          className={cn(FIELD_BUTTON, 'text-ink/45 hover:text-ink')}
        >
          {shown ? <Eye aria-hidden size={16} /> : <EyeOff aria-hidden size={16} />}
        </button>
      )}
      {showCount && (
        <span className="flex-none text-caption text-ink/45 tabular-nums">
          {props.maxLength ? t('field.count', { count: text.length, max: props.maxLength }) : text.length}
        </span>
      )}
      {suffix && <span className="flex flex-none items-center text-caption text-ink/45 [&_svg]:size-4">{suffix}</span>}
    </div>
  )
}

/** A button inside a field: 32 px to tap on phones, 24 px from 768 px up. */
const FIELD_BUTTON =
  '-mx-1 flex size-8 flex-none cursor-pointer items-center justify-center rounded-sm transition-[color,opacity] duration-200 ease-out motion-reduce:transition-none md:size-6 disabled:cursor-not-allowed'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  // Sized by `rows`, as before: shadcn's textarea grows with its content, which would move a dialog
  return <TextareaBase data-own-focus className={cn(FIELD_CLASS, FIELD_READ_ONLY, 'min-h-0 py-2 field-sizing-fixed md:min-h-0', className)} {...props} />
}

/**
 * shadcn/ui NativeSelect: a real <select>, so forms register it and phones show their own picker.
 * While its empty first choice ("Chọn ...") is picked, it reads as a placeholder.
 */
export function Select({ className, ...props }: Omit<ComponentProps<'select'>, 'size'>) {
  return (
    <NativeSelect
      data-own-focus
      wrapperClassName={cn('block w-full', className)}
      className={cn(FIELD_CLASS, 'pr-9 has-[option[value=""]:checked]:text-ink/25 [&_option]:text-ink-body')}
      {...props}
    />
  )
}

/**
 * shadcn/ui Checkbox (Radix). `onChange` gets the new state, so `() => toggle()` handlers stay as they
 * are. Put it inside a <label> with its text, or give it an `aria-label` in a table. With React Hook
 * Form use a Controller, since there is no native input to register.
 */
export function Checkbox({
  checked,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<typeof CheckboxBase>, 'checked' | 'onCheckedChange' | 'onChange'> & { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <CheckboxBase
      checked={checked}
      onCheckedChange={(next) => onChange(next === true)}
      className={cn('size-5 flex-none cursor-pointer rounded-sm bg-canvas aria-invalid:border-alert md:size-4', className)}
      {...props}
    />
  )
}

/**
 * shadcn/ui Switch (Radix): an on / off setting that applies at once, such as showing a value in
 * pickers. Give it an `aria-label` in a table, or put it in a <label> with its text.
 */
export function Switch({
  checked,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<typeof SwitchBase>, 'checked' | 'onCheckedChange' | 'onChange'> & { checked: boolean; onChange: (checked: boolean) => void }) {
  return <SwitchBase checked={checked} onCheckedChange={onChange} className={cn('cursor-pointer data-[state=unchecked]:bg-ink/20', className)} {...props} />
}

/** shadcn/ui RadioGroup: one choice of a few. Each `Radio` sits in a <label> with its text. */
export function RadioGroup<T extends string>({
  value,
  onValueChange,
  className,
  ...props
}: Omit<ComponentProps<typeof RadioGroupBase>, 'value' | 'onValueChange'> & { value: T | undefined; onValueChange: (value: T) => void }) {
  return <RadioGroupBase value={value ?? ''} onValueChange={(next) => onValueChange(next as T)} className={cn('gap-2', className)} {...props} />
}

export function Radio({ className, ...props }: ComponentProps<typeof RadioGroupItem>) {
  return <RadioGroupItem className={cn('size-5 flex-none cursor-pointer bg-canvas md:size-4', className)} {...props} />
}

/** A radio that is a whole card, such as a theme sample or a colour swatch; its border shows the choice. */
export function RadioCard({ className, ...props }: ComponentProps<typeof RadioGroupCard>) {
  return <RadioGroupCard className={cn('cursor-pointer border-band hover:bg-chrome', className)} {...props} />
}

/**
 * shadcn/ui ToggleGroup with one value: a small switch between views or presets (table / board, month /
 * week). `value` may match none of the options, such as a custom date range.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onValueChange,
  onClear,
  className,
}: {
  label: string
  value: T | null
  options: { value: T; label: ReactNode }[]
  onValueChange: (value: T) => void
  /** Given when "none" is a valid state: pressing the active option again clears it. */
  onClear?: () => void
  className?: string
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      aria-label={label}
      value={value ?? ''}
      // Pressing the active one again keeps it (a view is always chosen), unless it may be cleared
      onValueChange={(next) => (next ? onValueChange(next as T) : onClear?.())}
      className={cn('flex-none', className)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="h-auto min-h-11 cursor-pointer border-hairline bg-canvas px-3 text-caption font-normal whitespace-nowrap text-ink-nav hover:bg-chrome hover:text-ink data-[state=on]:bg-band-blue data-[state=on]:font-medium data-[state=on]:text-primary-deep md:min-h-9"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/** A button that is only an icon: named for screen readers, with a shadcn/ui Tooltip saying the same. */
export function IconButton({
  label,
  tone = 'action',
  className,
  type = 'button',
  children,
  ...props
}: ComponentProps<'button'> & { label: string; /** `action` is blue like a ghost button; `neutral` belongs to the chrome and to tree rows. */ tone?: 'action' | 'neutral' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type={type}
          aria-label={label}
          className={cn(
            'inline-flex size-11 flex-none cursor-pointer items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-50 md:size-9',
            tone === 'action' ? 'text-primary hover:bg-band-blue' : 'text-ink-nav hover:bg-band hover:text-ink',
            className,
          )}
          {...props}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent className={TOOLTIP_CLASS}>{label}</TooltipContent>
    </Tooltip>
  )
}

/** IconButton's look for a link to another page: a tooltip names it, and it opens in a new tab like any link. */
export function IconLink({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link to={to} aria-label={label} className="inline-flex size-11 flex-none items-center justify-center rounded-md text-primary hover:bg-band-blue md:size-9">
          {children}
        </Link>
      </TooltipTrigger>
      <TooltipContent className={TOOLTIP_CLASS}>{label}</TooltipContent>
    </Tooltip>
  )
}

/** The look of every tooltip: dark on light themes, light on dark ones. */
export const TOOLTIP_CLASS = 'bg-ink px-2.5 py-1 text-caption text-canvas [&_svg]:bg-ink [&_svg]:fill-ink'

/**
 * One line cut with "…"; when it is cut, the whole text shows in a tooltip on hover or focus.
 * `children` may hold a link (then the link takes the focus); otherwise the line itself is focusable.
 */
export function TruncatedText({ text, className, children }: { text: string; className?: string; children?: ReactNode }) {
  const line = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const cut = () => {
    const element = line.current
    return !!element && element.scrollWidth > element.clientWidth + 1
  }
  return (
    <Tooltip open={open} onOpenChange={(next) => setOpen(next && cut())}>
      <TooltipTrigger asChild>
        <span ref={line} tabIndex={children ? undefined : 0} className={cn('block min-w-0 truncate rounded-sm', className)}>
          {children ?? text}
        </span>
      </TooltipTrigger>
      <TooltipContent className={cn(TOOLTIP_CLASS, 'max-w-sm break-words whitespace-pre-wrap')}>{text}</TooltipContent>
    </Tooltip>
  )
}

export interface PickOption {
  value: string
  label: string
  /** Decided 29/11/2026: drawn before the name (a list value's icon). */
  icon?: ReactNode
  /** Shown after the name: a code, a count. */
  meta?: ReactNode
}

/**
 * shadcn/ui Command as a list to pick one from, with its own search box when `onSearchChange` is given.
 * The caller filters (a tree search, or the server), so the list shows `options` as they are. Arrow
 * keys move, Enter picks. A fixed height keeps the dialog around it from moving.
 */
export function PickList({
  label,
  options,
  value,
  onChange,
  search,
  onSearchChange,
  placeholder,
  loading = false,
  empty,
  note,
  className = 'h-64',
  id,
}: {
  label: string
  options: PickOption[]
  value: string | null
  onChange: (value: string) => void
  search?: string
  onSearchChange?: (search: string) => void
  placeholder?: string
  loading?: boolean
  empty?: string
  /** A line under the options, such as "no agent matches" below a fixed first option. */
  note?: string
  className?: string
  id?: string
}) {
  return (
    <Command shouldFilter={false} label={label} className="h-auto rounded-md border border-band bg-canvas text-ink-body">
      {onSearchChange && <CommandInput value={search} onValueChange={onSearchChange} placeholder={placeholder} aria-label={label} className="h-11 text-link md:h-9 md:text-caption" />}
      <CommandList id={id} aria-label={label} className={cn('max-h-none', className)}>
        {loading && <Spinner />}
        {!loading && empty && <CommandEmpty className="px-3 py-2 text-left text-caption text-ink-meta">{empty}</CommandEmpty>}
        {options.map((option) => {
          const chosen = option.value === value
          return (
            <CommandItem
              key={option.value || 'none'}
              // cmdk needs a unique, non-empty value; the option's own value may be '' (nobody)
              value={option.value || '__none__'}
              aria-current={chosen || undefined}
              onSelect={() => onChange(option.value)}
              className={cn('cursor-pointer gap-2 rounded-none px-3 py-2 text-caption text-ink-list data-[selected=true]:bg-chrome', chosen && 'bg-band-blue font-medium text-primary-deep data-[selected=true]:bg-band-blue')}
            >
              <Check aria-hidden size={14} className={cn('flex-none text-primary-deep', chosen ? 'opacity-100' : 'opacity-0')} />
              {option.icon}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.meta !== undefined && <span className="flex-none text-ink-meta tabular-nums">{option.meta}</span>}
            </CommandItem>
          )
        })}
        {note && <p className="px-3 py-2 text-caption text-ink-meta">{note}</p>}
      </CommandList>
    </Command>
  )
}

/**
 * A form field that opens a `PickList` in a shadcn/ui Popover: one value out of a list too long or
 * too wordy for a native select (hundreds of product names). The trigger looks like an `Input`; the
 * caller filters the options through `onSearchChange`. `ref` lets React Hook Form focus it.
 */
export function PickField({
  id,
  label,
  value,
  valueLabel,
  placeholder,
  options,
  search,
  onSearchChange,
  searchPlaceholder,
  loading,
  empty,
  onChange,
  onBlur,
  invalid = false,
  disabled = false,
  ref,
}: {
  id?: string
  label: string
  value: string
  /** What the trigger shows for `value`; the placeholder shows while it is empty. */
  valueLabel?: string
  placeholder: string
  options: PickOption[]
  search: string
  onSearchChange: (search: string) => void
  searchPlaceholder: string
  loading?: boolean
  empty?: string
  onChange: (value: string) => void
  onBlur?: () => void
  invalid?: boolean
  disabled?: boolean
  ref?: Ref<HTMLButtonElement>
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) onBlur?.()
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={ref}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          aria-label={valueLabel ? `${label}: ${valueLabel}` : label}
          disabled={disabled}
          title={valueLabel}
          className={cn(FIELD_CLASS, 'flex cursor-pointer items-center gap-2 border text-left disabled:cursor-not-allowed disabled:opacity-50')}
        >
          {valueLabel && options.find((option) => option.value === value)?.icon}
          <span className={cn('min-w-0 flex-1 truncate', !valueLabel && 'text-ink-meta')}>{valueLabel || placeholder}</span>
          <ChevronDown aria-hidden size={16} className="flex-none text-ink-meta" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 border-hairline bg-canvas p-0">
        <PickList
          label={label}
          options={options}
          value={value}
          search={search}
          onSearchChange={onSearchChange}
          placeholder={searchPlaceholder}
          loading={loading}
          empty={empty}
          onChange={(next) => {
            onChange(next)
            setOpen(false)
            onBlur?.()
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

/** The error line is always reserved, so a validation message never changes the height of a form. */
export function Field({
  label,
  error,
  htmlFor,
  required,
  hint,
  children,
}: {
  label: string
  error?: string
  htmlFor?: string
  required?: boolean
  /** Shown in the error line while there is no error, so the field never changes height. */
  hint?: string
  children: ReactNode
}) {
  return (
    <div>
      <Label htmlFor={htmlFor} className="mb-1 block text-caption leading-normal font-medium text-ink-body">
        {label}
        {required && (
          <span aria-hidden data-required className="ml-0.5 text-alert">
            *
          </span>
        )}
      </Label>
      {children}
      <p role={error ? 'alert' : undefined} title={error ?? hint} className={`mt-0.5 min-h-[42px] text-caption md:min-h-[21px] md:truncate ${error ? 'text-alert' : 'text-ink-meta'}`}>
        {error ?? hint}
      </p>
    </div>
  )
}

/** The same idea for errors that belong to the whole form. */
export function FormError({ message }: { message?: string }) {
  return (
    <p role={message ? 'alert' : undefined} className="line-clamp-2 min-h-[42px] text-caption text-alert">
      {message}
    </p>
  )
}

export function SearchInput({
  value,
  onValueChange,
  placeholder,
  label,
  className = '',
}: {
  value: string
  onValueChange: (value: string) => void
  placeholder: string
  label: string
  className?: string
}) {
  return (
    <Input
      type="text"
      role="searchbox"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      icon={<Search aria-hidden />}
      allowClear
      className={cn('w-full', className)}
    />
  )
}

/** One control of a FilterBand. The placeholder explains it on screen; the name is for screen readers. */
export function FilterField({ label, showLabel, className = '', children }: { label: string; /** Inside `MoreFilters`, where the controls stand apart from the list. */ showLabel?: boolean; className?: string; children: ReactNode }) {
  return (
    <label className={`block w-full ${className}`}>
      <span className={showLabel ? 'mb-1 block text-caption text-ink-meta' : 'sr-only'}>{label}</span>
      {children}
    </label>
  )
}

/**
 * Decided 29/11/2026: a list keeps its main filters in the band and gathers the rest behind one
 * "Bộ lọc" button, which says how many of them are on. Each filter applies at once, as in the band.
 */
export function MoreFilters({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" className={cn('w-full flex-none sm:w-auto', count > 0 && 'is-active')}>
          <SlidersHorizontal aria-hidden size={16} />
          {t('common.moreFilters')}
          {count > 0 && <span className="rounded-sm bg-primary px-1.5 text-caption text-on-primary tabular-nums">{count}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(38rem,calc(100vw-2rem))] border-hairline bg-canvas p-0">
        <div className="flex items-center justify-between border-b border-band px-4 py-3">
          <p className="text-link font-medium text-ink">{t('common.moreFilters')}</p>
          <Button variant="ghost" disabled={count === 0} onClick={onClear}>
            {t('common.clearFilters')}
          </Button>
        </div>
        <div className="grid max-h-[60vh] gap-3 overflow-y-auto p-4 sm:grid-cols-2">{children}</div>
        <div className="flex justify-end border-t border-band px-4 py-3">
          <Button onClick={() => setOpen(false)}>{t('common.done')}</Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Shown only while a filter is on, so the way back to the full list is obvious. */
/**
 * Decided 30/11/2026 (Ant Design's closable tags): the filters a list is using, each named with its
 * value and removable on its own, then one action that clears them all. Nothing shows while none is on.
 */
export function FilterTags({ items, onClearAll }: { items: { key: string; label: string; value: string; onRemove: () => void }[]; onClearAll: () => void }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-band pt-2.5">
      <span className="text-caption text-ink-meta">{t('common.activeFilters')}</span>
      {items.map((item) => (
        <span key={item.key} className="inline-flex max-w-full items-center gap-1 rounded-sm border border-primary/30 bg-band-blue py-0.5 pr-1 pl-2 text-caption text-primary-deep">
          <span className="truncate">
            <span className="text-ink-meta">{item.label}:</span> {item.value}
          </span>
          <button
            type="button"
            aria-label={t('common.removeFilter', { label: item.label, value: item.value })}
            onClick={item.onRemove}
            className="flex size-5 flex-none cursor-pointer items-center justify-center rounded-sm text-primary-deep/70 hover:bg-primary/10 hover:text-primary-deep"
          >
            <X aria-hidden size={12} />
          </button>
        </span>
      ))}
      <Button variant="ghost" onClick={onClearAll}>
        {t('common.clearFilters')}
      </Button>
    </div>
  )
}

export function ClearFilters({ active, onClear }: { active: boolean; onClear: () => void }) {
  if (!active) return null
  return (
    <Button variant="ghost" className="flex-none whitespace-nowrap" onClick={onClear}>
      {t('common.clearFilters')}
    </Button>
  )
}

export interface TabItem {
  value: string
  label: ReactNode
  /** Decided 17/12/2026 (owner): an icon before the label, in the tab's own colour. */
  icon?: LucideIcon
  /** Decided 17/12/2026 (owner): how many things the tab holds, shown only when there are some. */
  count?: number
}

/**
 * shadcn/ui Tabs as the tab row of a screen; the content below follows the URL, not the tabs. Lists
 * and record pages share one look (decided 25/11/2026). Arrow keys move focus; Enter or Space opens.
 */
export function TabBar({
  label,
  value,
  items,
  onValueChange,
  className,
}: {
  label: string
  value: string
  items: TabItem[]
  onValueChange: (value: string) => void
  className?: string
}) {
  const list = useRef<HTMLDivElement>(null)
  // On a phone the bar scrolls sideways: keep the selected tab in view, also when opened from the URL.
  // Only the bar moves: scrollIntoView would also scroll the content pane and hide the page's top.
  // Tabs widen when their counts arrive, so this runs again whenever a tab changes size.
  useEffect(() => {
    const bar = list.current
    if (!bar) return
    const place = () => {
      const tab = bar.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      if (!tab) return
      const edges = bar.getBoundingClientRect()
      const box = tab.getBoundingClientRect()
      // The bar's 4 px of padding keeps the focus ring in view too
      if (box.left < edges.left + 4) bar.scrollLeft -= edges.left + 4 - box.left
      else if (box.right > edges.right - 4) bar.scrollLeft += box.right - (edges.right - 4)
    }
    const observer = new ResizeObserver(place)
    for (const tab of bar.querySelectorAll('[role="tab"]')) observer.observe(tab)
    return () => {
      observer.disconnect()
    }
  }, [value, items.length])
  return (
    // Decided 30/11/2026: every tab bar keeps 12 px below it, so what follows never sits against it
    <Tabs value={value} onValueChange={onValueChange} activationMode="manual" className="mb-3 min-w-0 flex-1 gap-0">
      <TabsList
        ref={list}
        variant="line"
        aria-label={label}
        className={cn(
          // Decided 29/11/2026, Ant Design's line tabs: a hairline under the whole bar, the selected
          // tab blue on a light blue band with a 2 px line under it. Room for a tab's focus ring at the sides and top.
          // It scrolls sideways when the tabs do not fit, without a bar: the selected tab is kept in view
          'scrollbar-none -mx-1 flex h-auto w-[calc(100%+0.5rem)] justify-start gap-1 overflow-x-auto overflow-y-hidden rounded-none border-b border-band bg-transparent p-0 px-1 pt-1 group-data-[orientation=horizontal]/tabs:h-auto',
          className,
        )}
      >
        {items.map((item) => (
          <TabsTrigger
            key={item.value}
            value={item.value}
            className={cn(
              // One look for every tab bar
              'group/tab h-auto flex-none cursor-pointer rounded-none rounded-t-md border-0 px-3 pt-2 pb-2.5 text-caption font-normal whitespace-nowrap text-ink-nav transition-colors duration-200 ease-out hover:text-primary group-data-[variant=line]/tabs-list:hover:bg-chrome data-[state=active]:font-medium group-data-[variant=line]/tabs-list:data-[state=active]:bg-band-blue data-[state=active]:text-primary motion-reduce:transition-none',
              'after:bg-primary after:duration-200 after:ease-out group-data-[orientation=horizontal]/tabs:after:bottom-0 motion-reduce:after:transition-none',
            )}
          >
            {item.icon && <item.icon aria-hidden size={16} />}
            {item.label}
            {/* A count as a small tile, not "(0)": nothing when the tab holds nothing */}
            {!!item.count && (
              <span className="min-w-5 rounded-sm bg-band px-1 text-center text-[11px] leading-[18px] font-medium tabular-nums text-ink-body group-data-[state=active]/tab:bg-primary group-data-[state=active]/tab:text-on-primary">
                {item.count}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

/**
 * C1: online (filled) or idle (ring) beside a person's name; nothing when offline. A status label,
 * so it may use the success tone; the tooltip and accessible name say it in words.
 */
export function PresenceDot({ status, label: text, className }: { status: 'online' | 'idle' | 'offline'; /** K5: e.g. "Trực tuyến từ 08:15". */ label?: string; className?: string }) {
  if (status === 'offline') return null
  const label = text ?? (status === 'online' ? t('presence.online') : t('presence.idle'))
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          className={cn('inline-block size-2 flex-none rounded-full', status === 'online' ? 'bg-success' : 'border-[1.5px] border-ink-meta', className)}
        />
      </TooltipTrigger>
      <TooltipContent className={TOOLTIP_CLASS}>{label}</TooltipContent>
    </Tooltip>
  )
}

/** A content section on the canvas. Nothing here is bordered or elevated. */
/** A page's main block (usually a list): a white frame on the layout grey that fills the rest of the page. */
export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    // From 768 px only the list scrolls, so the frame fills the page; on phones the page scrolls
    <section className={`${CONTAINER} flex flex-col pb-4 md:min-h-64 md:flex-1 md:pb-6 ${className}`}>
      {/* Holding a table, the card is its frame: no padding, the table runs to the edges (index.css) */}
      <div className="list-card flex flex-col rounded-lg border border-band bg-canvas p-3 has-[>.data-grid]:overflow-hidden has-[>.data-grid]:p-0 md:min-h-0 md:flex-1 md:p-4 md:has-[>.data-grid]:p-0">
        {children}
      </div>
    </section>
  )
}

/**
 * shadcn/ui Card as a bordered block inside a page: a group of facts, a settings block, a list entry.
 * `as` picks the element the document needs (section by default).
 */
export function Panel({ as: Tag = 'section', className, children, ...props }: { as?: ElementType; className?: string; children: ReactNode } & Omit<ComponentProps<'section'>, 'children' | 'className'>) {
  return (
    <CardBase asChild className={cn('block gap-0 rounded-lg border-band bg-canvas p-4 text-ink-body sm:p-5', className)}>
      <Tag {...props}>{children}</Tag>
    </CardBase>
  )
}

/**
 * Decided 29/11/2026: a section of a detail page that folds away. Its title row is the button,
 * with an arrow that turns; it starts open unless told otherwise.
 */
export function FoldPanel({ title, defaultOpen = true, bodyClassName, children }: { title: ReactNode; defaultOpen?: boolean; bodyClassName?: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Collapsible asChild open={open} onOpenChange={setOpen}>
      <section className="overflow-hidden rounded-lg border border-band bg-canvas">
        <h2>
          <CollapsibleTrigger className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-subhead text-ink transition-colors duration-200 ease-out hover:bg-chrome motion-reduce:transition-none sm:px-5">
            {title}
            <ChevronDown aria-hidden size={18} className={cn('flex-none text-ink-meta transition-transform duration-200 ease-out motion-reduce:transition-none', !open && '-rotate-90')} />
          </CollapsibleTrigger>
        </h2>
        <CollapsibleContent className={cn('border-t border-band px-4 pt-2 pb-4 sm:px-5', bodyClassName)}>{children}</CollapsibleContent>
      </section>
    </Collapsible>
  )
}

/** The white frame that holds a page's filters, above its list. */
export function FilterBand({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`${CONTAINER} flex-none pb-3`}>
      <div className={`rounded-lg border border-band bg-canvas px-3 py-2.5 md:px-4 ${className}`}>{children}</div>
    </div>
  )
}

// Decided 29/11/2026 (sample B, Ant Design's Tag): a light band, a border of the same colour, an icon
const BADGE_TONES = {
  info: 'border-primary/35 bg-band-blue text-primary-deep',
  // One step darker than the content background, so a grey tag shows on white and on grey alike
  muted: 'border-ink/15 bg-band text-ink-meta',
  success: 'border-success/35 bg-success-band text-success',
  warning: 'border-warning/35 bg-warning-band text-warning',
  danger: 'border-alert/35 bg-alert-band text-alert',
  notable: 'border-notable/35 bg-notable-band text-notable',
}
export type BadgeTone = keyof typeof BADGE_TONES

/** The icon a tag shows when its caller names none: what the tone means. */
const BADGE_ICONS: Record<BadgeTone, LucideIcon> = {
  info: Info,
  muted: CircleMinus,
  success: CircleCheck,
  warning: CircleAlert,
  danger: CircleX,
  notable: Star,
}

/**
 * A status label. It never grows past its container (a table cell, say): a label too long for the
 * room ends in "…", and the whole label shows on hover. `icon` names what the label is about; null
 * leaves the icon out.
 */
export function Badge({ tone = 'info', icon, title, children }: { tone?: BadgeTone; icon?: LucideIcon | null; /** A longer description on hover; the text itself otherwise. */ title?: string; children: ReactNode }) {
  const text = typeof children === 'string' ? children : undefined
  const Icon = icon === null ? null : (icon ?? BADGE_ICONS[tone])
  return (
    <BadgeBase title={title ?? text} className={cn('max-w-full min-w-0 shrink gap-1 rounded-sm border px-1.5 py-px text-caption font-normal', BADGE_TONES[tone])}>
      {Icon && <Icon aria-hidden className="size-[13px]! flex-none" />}
      {text ? <span className="min-w-0 truncate">{text}</span> : children}
    </BadgeBase>
  )
}

/** shadcn/ui Alert for an error in place of content (role="alert"). */
export function Alert({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <AlertBox className={cn('rounded-md border-0 bg-alert-band text-caption text-alert', className)}>
      <TriangleAlert aria-hidden />
      <div className="col-start-2">{children}</div>
    </AlertBox>
  )
}

/** The same box for neutral information that needs reading before acting. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <AlertBox role="status" className="rounded-md border-0 bg-band-blue text-caption text-primary-deep">
      <Info aria-hidden />
      <div className="col-start-2">{children}</div>
    </AlertBox>
  )
}

/** A person at the centre of their customers: the ring passes each one in turn. */
export const Spinner = ({ fullPage = false }: { fullPage?: boolean }) => (
  <div role="status" className={`crm-loader flex flex-col items-center justify-center gap-3 p-10 text-caption text-ink-meta ${fullPage ? 'min-h-dvh' : ''}`}>
    <svg aria-hidden viewBox="0 0 64 64" fill="none" className={fullPage ? 'size-20' : 'size-14'}>
      <circle cx="32" cy="32" r="27" strokeWidth="4" className="stroke-band" />
      <circle cx="32" cy="32" r="27" strokeWidth="4" strokeLinecap="round" strokeDasharray="42 128" className="crm-loader-ring stroke-primary" />
      <circle cx="32" cy="5" r="4.5" className="crm-loader-node fill-primary" />
      <circle cx="55.4" cy="45.5" r="4.5" className="crm-loader-node fill-primary" />
      <circle cx="8.6" cy="45.5" r="4.5" className="crm-loader-node fill-primary" />
      <circle cx="32" cy="25" r="6" className="fill-primary-deep" />
      <path d="M21 44a11 11 0 0 1 22 0Z" className="fill-primary-deep" />
    </svg>
    {t('common.loading')}
  </div>
)

export const EmptyState = ({ children }: { children: ReactNode }) => (
  <p className="mt-4 rounded-lg bg-chrome p-10 text-center text-link text-ink-list">{children}</p>
)

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className={`${CONTAINER} flex flex-none flex-wrap items-center justify-between gap-4 pt-2 pb-3`}>
      <div>
        <h1 className="text-page-title text-ink">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-caption text-ink-meta">{subtitle}</p>}
      </div>
      {action}
    </header>
  )
}

const PAGE_SIZES = [10, 25, 50]

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number
  pageSize: number
  total: number
  onPage: (page: number) => void
  onPageSize: (pageSize: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  return (
    <nav aria-label={t('common.pagination')} className="table-pager flex flex-none flex-wrap items-center justify-between gap-x-6 gap-y-2 text-caption text-ink-meta tabular-nums">
      <span>{t('common.showing', { from, to, total })}</span>
      <span className="flex items-center gap-4">
        <label className="flex items-center gap-2 whitespace-nowrap">
          {t('common.pageSize')}
          <NativeSelect
            size="sm"
            wrapperClassName="flex-none"
            value={pageSize}
            onChange={(event) => onPageSize(Number(event.target.value))}
            className="h-auto min-h-11 min-w-16 border-input bg-canvas pr-8 pl-2 text-caption text-ink-body md:min-h-8"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </NativeSelect>
        </label>
        <span className="flex items-center gap-1">
          <IconButton label={t('common.prev')} className="md:size-8" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft aria-hidden size={16} />
          </IconButton>
          <span className="min-w-20 px-1 text-center whitespace-nowrap">{t('common.page', { page, pages })}</span>
          <IconButton label={t('common.next')} className="md:size-8" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <ChevronRight aria-hidden size={16} />
          </IconButton>
        </span>
      </span>
    </nav>
  )
}

/** Fields of a wide dialog: three across, so a long form stays short. */
export const WIDE_FORM_GRID = 'grid gap-x-4 sm:grid-cols-2 md:grid-cols-3'

/*
 * The one modal template. Every dialog is built from these parts, so they all look and behave alike:
 *
 *   <Dialog title description? size? open onClose>         header with title, description and close
 *     <DialogForm onSubmit onCancel submitLabel pending error>   a form: body + error line + footer
 *       <Field ...>...</Field>
 *     </DialogForm>
 *   </Dialog>
 *
 * A dialog that is not a form uses <DialogBody> (scrolls) and <DialogFooter> (stays) instead.
 * Sizes: sm for a short message or link, md (default) for a form, lg for a form with a list,
 * xl for a long form laid out with WIDE_FORM_GRID, 2xl for a view in two columns.
 */
/** `full` fills the window less its margin, for content that needs room, such as the org chart. */
export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full'

const DIALOG_WIDTH: Record<DialogSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  '2xl': 'sm:max-w-5xl',
  full: 'h-[calc(100dvh-2rem)] sm:max-w-[calc(100vw-2rem)]',
}
const DIALOG_SHELL = 'flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 text-ink-body'
const DIALOG_HEADER = 'flex flex-none items-center gap-3 border-b border-band py-3.5 pr-12 pl-6'
/** The icon at the head of a dialog: a 36 px tile. */
const DIALOG_TILE = 'flex size-9 flex-none items-center justify-center rounded-md [&_svg]:size-5'
const DIALOG_TITLE = 'text-subhead font-medium text-ink'
const DIALOG_DESCRIPTION = 'mt-1 text-caption text-ink-meta'
const DIALOG_BODY = 'min-h-0 flex-1 overflow-y-auto px-6 pt-4'
const DIALOG_FOOTER = 'flex flex-none flex-wrap items-center justify-end gap-2 border-t border-band bg-canvas px-6 py-3'

/**
 * shadcn/ui Dialog (Radix): focus trap, Esc to close and aria-modal (section 21.3). A click outside does
 * not close it, so typed input is never lost by a stray click. The header stays put; the body scrolls
 * and the footer stays in view however tall the content is.
 */
export function Dialog({
  title,
  description,
  icon,
  open,
  onClose,
  size = 'md',
  children,
}: {
  title: string
  /** One line under the title saying what the dialog is for. */
  description?: string
  /** The icon of the head; the screen's own icon by default. */
  icon?: LucideIcon
  open: boolean
  onClose: () => void
  size?: DialogSize
  children: ReactNode
}) {
  // Decided 16/12/2026 (owner, form and dialog layout B): the head takes the hue and icon of the
  // screen's menu group, so a dialog says where it belongs
  const accent = use(DialogAccentContext)
  const Icon = icon ?? accent?.icon
  return (
    <DialogRoot open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        // Without a description Radix wants aria-describedby cleared; with one it links it itself
        {...(!description && { 'aria-describedby': undefined })}
        onInteractOutside={(event) => event.preventDefault()}
        className={cn(DIALOG_SHELL, DIALOG_WIDTH[size])}
      >
        {/* A title alone sits level with the icon; with a description under it, both start at the icon's top */}
        <div className={cn(DIALOG_HEADER, description && 'items-start', accent && 'dialog-band')} style={accent ? ({ '--hue': accent.hue } as CSSProperties) : undefined}>
          {Icon && (
            <span aria-hidden className={cn(DIALOG_TILE, accent ? 'dialog-tile' : 'bg-chrome text-ink-meta')}>
              <Icon />
            </span>
          )}
          <div className="min-w-0">
            <DialogTitle className={DIALOG_TITLE}>{title}</DialogTitle>
            {description && <DialogDescription className={DIALOG_DESCRIPTION}>{description}</DialogDescription>}
          </div>
        </div>
        {children}
      </DialogContent>
    </DialogRoot>
  )
}

/** The part of a dialog that scrolls. */
export function DialogBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn(DIALOG_BODY, className)}>{children}</div>
}

/** The actions of a dialog, always in view. `start` sits on the left, apart from the buttons. */
export function DialogFooter({ start, children }: { start?: ReactNode; children: ReactNode }) {
  return (
    <div className={DIALOG_FOOTER}>
      {start && <div className="mr-auto min-w-0 text-caption text-ink-meta">{start}</div>}
      {children}
    </div>
  )
}

/**
 * A dialog that is a form: fields in the body, one line for an error of the whole form (reserved, so
 * the dialog never jumps), then Cancel and the submit button. Map errors that belong to a field with
 * `errorField` and `form.setError`, and pass only the rest as `error`.
 */
export function DialogForm({
  onSubmit,
  onCancel,
  submitLabel,
  cancelLabel,
  pending,
  submitDisabled,
  danger,
  error,
  footerStart,
  extraActions,
  bodyClassName,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCancel: () => void
  submitLabel: string
  cancelLabel?: string
  pending?: boolean
  /**
   * The form is not ready to send. The button stays live and says why when pressed (decided 16/12/2026,
   * form layout B: a greyed button gives no reason); a string is that reason.
   */
  submitDisabled?: boolean | string
  danger?: boolean
  error?: string
  /** Text or a control on the left of the footer, such as a count. */
  footerStart?: ReactNode
  /** More buttons between Cancel and the submit button. */
  extraActions?: ReactNode
  bodyClassName?: string
  children: ReactNode
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [fields, setFields] = useState({ invalid: 0, required: false })
  const [blocked, setBlocked] = useState(false)
  // Decided 16/12/2026 (owner, form layout B): the footer counts the fields still marked wrong and
  // says which fields are required; it reads the form's own marks, so every form gets it
  useEffect(() => {
    const form = formRef.current
    if (!form) return
    const read = () => setFields({ invalid: form.querySelectorAll('[aria-invalid="true"]').length, required: !!form.querySelector('[data-required]') })
    const frame = requestAnimationFrame(read)
    const observer = new MutationObserver(read)
    observer.observe(form, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-invalid'] })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])
  const goToFirst = () => {
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    const target = first?.matches('input, select, textarea, button') ? first : (first?.querySelector<HTMLElement>('input, select, textarea, button') ?? first)
    target?.scrollIntoView({ block: 'center' })
    target?.focus()
  }
  const blockedReason = submitDisabled && blocked ? (typeof submitDisabled === 'string' ? submitDisabled : t('form.notReady')) : undefined
  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        if (submitDisabled) {
          event.preventDefault()
          setBlocked(true)
          return
        }
        setBlocked(false)
        onSubmit(event)
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <DialogBody className={bodyClassName}>
        {children}
        <FormError message={error ?? blockedReason} />
      </DialogBody>
      <DialogFooter
        start={
          fields.invalid > 0 ? (
            <button type="button" onClick={goToFirst} className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-alert hover:underline">
              <CircleAlert aria-hidden size={16} className="flex-none" />
              {t('form.invalidCount', { n: fields.invalid })}
            </button>
          ) : (
            (footerStart ?? (fields.required ? t('form.requiredNote') : undefined))
          )
        }
      >
        <Button variant="secondary" onClick={onCancel}>
          {cancelLabel ?? t('common.cancel')}
        </Button>
        {extraActions}
        <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={pending}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}

/**
 * Decided 16/12/2026 (owner, form layout B): a titled group of a long form, its fields three across.
 * A thin rule under the title separates the groups.
 */
export function FormSection({ title, icon: Icon, grid = WIDE_FORM_GRID, className, children }: { title: string; icon?: LucideIcon; grid?: string; className?: string; children: ReactNode }) {
  // Decided 16/12/2026 (owner, form section A): each part of a long form opens on a pale band in its
  // screen's group hue, with its icon on a tile, like a small dialog head; blue outside a screen's group
  const accent = use(DialogAccentContext)
  return (
    <section className={cn('mt-2 first:mt-0', className)}>
      <h3 className="form-band mb-3 flex min-h-10 items-center gap-2 rounded-md border px-2.5 py-1.5 text-link font-medium text-ink" style={accent ? ({ '--hue': accent.hue, '--hue-ink': 'var(--color-rail)' } as CSSProperties) : undefined}>
        {Icon && (
          <span aria-hidden className="form-band-tile flex size-6 flex-none items-center justify-center rounded-sm">
            <Icon size={15} />
          </span>
        )}
        {title}
      </h3>
      <div className={grid}>{children}</div>
    </section>
  )
}

/** A choice shown as a chip: its tone, icon and label, as the same value reads in a table. */
export interface ChoiceOption {
  value: string
  status: CellStatus
}

/**
 * Decided 16/12/2026 (owner, form layout B): a choice of a few values as a row of chips coloured like
 * the same value in a table, so "Nhân thọ" picked here is the green cell in the list. One press
 * picks; pressing the picked one again clears it only when `clearable`.
 */
export function ChoiceChips({
  id,
  label,
  value,
  options,
  onChange,
  onBlur,
  disabled,
  invalid,
  clearable,
  className,
  ref,
}: {
  id?: string
  label: string
  value: string
  options: ChoiceOption[]
  /** Lays the chips out otherwise, such as an even grid (`grid grid-cols-3`). */
  className?: string
  onChange: (value: string) => void
  onBlur?: () => void
  disabled?: boolean
  invalid?: boolean
  clearable?: boolean
  ref?: Ref<HTMLDivElement>
}) {
  return (
    <ToggleGroup
      ref={ref}
      id={id}
      type="single"
      spacing={2}
      value={value}
      disabled={disabled}
      aria-label={label}
      aria-invalid={invalid || undefined}
      onBlur={onBlur}
      onValueChange={(next) => (next ? onChange(next) : clearable && onChange(''))}
      className={cn('choice-chips flex-wrap justify-start', className)}
    >
      {options.map(({ value: option, status }) => {
        // `ok` has no band of its own; picked it fills green
        const tone = status.tone === 'ok' ? 'green' : status.tone
        // Decided 16/12/2026 (owner): the picked chip carries a tick in place of its icon, so it reads
        // as chosen even in grey; the others fade once one is picked (index.css, .choice-chip)
        const Icon = option === value ? Check : status.icon === null ? null : (status.icon ?? CELL_ICONS[status.tone])
        return (
          <ToggleGroupItem key={option} value={option} variant="outline" className={cn(`cell-tone-${tone}`, 'choice-chip')}>
            {Icon && <Icon aria-hidden />}
            {status.label}
          </ToggleGroupItem>
        )
      })}
    </ToggleGroup>
  )
}

/** shadcn/ui AlertDialog: a question that must be answered; Esc or Cancel backs out. */
export function ConfirmDialog({
  message,
  title,
  danger,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  message: string | null
  /** The question, such as "Xóa lead X?"; "Xác nhận" by default. */
  title?: string
  danger?: boolean
  pending?: boolean
  error?: string
  onConfirm: () => void
  onClose: () => void
}) {
  // Kept while the dialog fades out, so its text does not vanish first
  const [shown, setShown] = useState(message)
  if (message !== null && message !== shown) setShown(message)
  return (
    <AlertDialog open={message !== null} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent className={cn(DIALOG_SHELL, DIALOG_WIDTH.sm)}>
        <AlertDialogHeader className={cn(DIALOG_HEADER, 'flex-row pr-6 text-left')}>
          {/* Decided 16/12/2026 (owner, dialog layout B): a red tile for what cannot be undone */}
          <span aria-hidden className={cn(DIALOG_TILE, danger ? 'bg-cell-red-band text-cell-red' : 'bg-cell-blue-band text-cell-blue')}>
            {danger ? <Trash2 /> : <CircleHelp />}
          </span>
          <AlertDialogTitle className={DIALOG_TITLE}>{title ?? t('common.confirm')}</AlertDialogTitle>
        </AlertDialogHeader>
        <div className={DIALOG_BODY}>
          <AlertDialogDescription className="mb-2 text-link text-ink-body">{shown}</AlertDialogDescription>
          <FormError message={error} />
        </div>
        <AlertDialogFooter className={DIALOG_FOOTER}>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} disabled={pending} onClick={onConfirm}>
            {t('common.confirm')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function CopyLink({ url, hint, onClose }: { url: string; hint: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    toast.info(t('toast.linkCopied'))
  }
  return (
    <>
      <DialogBody className="pb-4">
        <p className="mb-4 text-link">{hint}</p>
        <Input readOnly value={url} aria-label={hint} onFocus={(event) => event.target.select()} />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {t('common.close')}
        </Button>
        <Button onClick={copy}>
          {copied ? <Check aria-hidden size={16} /> : <Copy aria-hidden size={16} />}
          {copied ? t('common.copied') : t('common.copy')}
        </Button>
      </DialogFooter>
    </>
  )
}

/**
 * A list cell with no value yet: says so in words instead of a lone dash. `tag` draws it as a grey
 * badge, for columns whose values are badges.
 */
export function NotSet({ children, tag }: { children?: ReactNode; tag?: boolean }) {
  const text = children ?? t('common.notSet')
  return tag ? <Badge tone="muted" icon={Minus}>{text}</Badge> : <span className="text-ink-meta">{text}</span>
}

/**
 * A customer's phone in a list: "SĐT: 0912345678" and a button that copies it. A masked number
 * (PDP-3: only the agent who looks after the customer sees it) gets no button: it is not worth
 * copying. Decided 04/12/2026: in a phone column (`label={false}`) the number stands alone, and it is
 * never cut, so the whole number shows next to its copy button.
 */
export function PhoneLine({ phone, name, label = true }: { phone: string | null | undefined; name: string; label?: boolean }) {
  const full = !!phone && !phone.includes('*')
  const copy = async () => {
    if (!phone) return
    await navigator.clipboard.writeText(phone)
    toast.info(t('toast.phoneCopied', { phone }))
  }
  return (
    <span className="flex items-center gap-1 text-ink-meta tabular-nums">
      <span className={label ? 'truncate' : 'flex-none whitespace-nowrap'}>{label ? t('leads.phoneShort', { phone: phone || '-' }) : phone || '-'}</span>
      {full && (
        <button
          type="button"
          aria-label={t('leads.copyPhone', { name })}
          title={t('leads.copyPhoneTitle')}
          onClick={copy}
          className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-sm text-ink-meta transition-colors duration-200 ease-out hover:bg-band-blue hover:text-primary motion-reduce:transition-none md:size-6"
        >
          <Copy aria-hidden size={14} />
        </button>
      )}
    </span>
  )
}

/** shadcn/ui ToggleGroup: multi-select chips, each a toggle button with aria-pressed (section 21.3). */
export function ChipGroup({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: string }[]
  value: string[]
  onChange: (value: string[]) => void
  label: string
}) {
  return (
    <ToggleGroup type="multiple" spacing={2} value={value} onValueChange={onChange} aria-label={label} className="flex-wrap">
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          variant="outline"
          className="h-auto min-h-11 cursor-pointer rounded-md border-hairline bg-canvas px-3 text-caption font-normal text-ink-list hover:bg-chrome hover:text-ink-list data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-on-primary md:min-h-8"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export interface RowMenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  icon?: LucideIcon
}

/** Secondary row actions: shadcn/ui DropdownMenu, in a portal so a scrolling table cannot clip it. */
export function RowMenu({ label, items, icon: Icon }: { label: string; items: RowMenuItem[]; /** The trigger's icon, as an IconButton beside it; "…" by default. */ icon?: LucideIcon }) {
  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger
            aria-label={label}
            className={cn(
              'inline-flex cursor-pointer items-center justify-center rounded-md text-primary hover:bg-band-blue data-[state=open]:bg-band-blue',
              Icon ? 'size-11 flex-none md:size-9' : 'min-h-11 min-w-11 md:min-h-8 md:min-w-8',
            )}
          >
            {Icon ? <Icon aria-hidden className="size-4" /> : <Ellipsis aria-hidden size={18} />}
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent className={TOOLTIP_CLASS}>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="min-w-48 border-hairline bg-canvas text-ink-body">
        {items.map((item, index) => (
          <Fragment key={item.label}>
            {/* What cannot be undone stands apart from the rest */}
            {item.danger && index > 0 && !items[index - 1].danger && <DropdownMenuSeparator className="bg-band" />}
            <DropdownMenuItem
              disabled={item.disabled}
              variant={item.danger ? 'destructive' : 'default'}
              onSelect={item.onSelect}
              className={cn('min-h-11 cursor-pointer gap-2 rounded-md px-3 text-caption md:min-h-9', item.danger ? 'text-alert' : 'text-ink-list')}
            >
              {item.icon && <item.icon aria-hidden className={cn('size-4 flex-none', item.danger ? 'text-alert' : 'text-ink-meta')} />}
              {item.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
