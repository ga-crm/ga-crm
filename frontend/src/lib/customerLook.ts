import { ContactRound, IdCard } from 'lucide-react'

/** A lead and a client are told apart by icon and colour, and by the word beside the name. */
export const CUSTOMER_LOOK = {
  LEAD: { icon: ContactRound, label: 'chat.customerLead', tile: 'bg-band-blue text-primary-deep' },
  CLIENT: { icon: IdCard, label: 'chat.customerClient', tile: 'bg-success-band text-success' },
} as const
