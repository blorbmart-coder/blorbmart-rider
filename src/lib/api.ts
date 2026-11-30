import axios, { AxiosError } from 'axios'
import { auth } from './firebase'

const FALLBACK_API_URL = 'https://blorbmart-tr1i.onrender.com'

/**
 * The API host.
 *
 * `??` is deliberately not used here. A hosting dashboard holding
 * `VITE_API_URL` with an empty value builds to an empty string, not
 * `undefined` — so `??` keeps it, axios reads '' as "same origin", and every
 * call lands on the static host serving this app instead of the backend.
 * That host answers 404 to /api/* with no JSON body, which is precisely the
 * 404-without-a-message case handled below: riders were told to contact
 * support while the backend was healthy the whole time. Blank means unset.
 */
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
export const BASE_URL = configuredApiUrl
  ? configuredApiUrl.replace(/[/]+$/, '')
  : FALLBACK_API_URL

const api = axios.create({ baseURL: BASE_URL, timeout: 30000 })

api.interceptors.request.use(async (config) => {
  const user = auth.currentUser
  if (user) {
    const token = await user.getIdToken()
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

/**
 * Turns any failure into one sentence a rider can act on.
 *
 * This app is read one-handed, outdoors, often at a restaurant counter with
 * somebody waiting. A raw Axios message ("Request failed with status code
 * 409") tells a rider nothing about whether to wait, retry, or walk away, so
 * the server's own message wins wherever there is one — the backend writes
 * them for exactly this screen.
 */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.') {
  const axiosError = error as AxiosError<{ message?: string }>
  if (axiosError?.response?.data?.message) return axiosError.response.data.message
  if (axiosError?.code === 'ECONNABORTED') return 'That took too long. Check your connection.'
  if (axiosError?.message === 'Network Error') return 'No connection. We will retry when you are back online.'

  // A 404 on an endpoint the app calls by hand is never the rider's fault and
  // never fixed by trying again — it means this build is pointed at the wrong
  // server. That case shipped once already, as a signup that told riders to
  // "tap Continue to retry" against a host that answered 404 to everything;
  // the plain-text body carried no `message`, so it fell through to a
  // reassuring fallback and hid a configuration error behind a retry loop.
  const status = axiosError?.response?.status
  if (status === 404) return 'We cannot reach Blorbmart right now. Please contact support.'
  if (status && status >= 500) return 'Blorbmart is having trouble. Try again in a moment.'

  return fallback
}

export function errorStatus(error: unknown): number | null {
  return (error as AxiosError)?.response?.status ?? null
}

export type RiderStatus = 'onboarding' | 'pending' | 'active' | 'suspended' | 'rejected'
export type VehicleType = 'foot' | 'bicycle' | 'bike' | 'car'
export type OnboardingStep = 'campus' | 'vehicle' | 'identity' | 'payout' | 'done'

export interface SourcingProgress {
  limit: number
  unlocked: boolean
  deliveriesCompleted: number
  nextLimit: number | null
  deliveriesToNextTier: number | null
}

export interface University {
  id: string
  name: string
  shortName: string
  state: string | null
  city: string | null
  /** The "my school is not listed" option, which opens the bills-only app. */
  billsOnly: boolean
  description?: string
}

export interface UniversityCatalog {
  universities: University[]
  billsOnly: University
  /** Campuses in display order with the bills-only option appended last. */
  options: University[]
}

export interface Rider {
  uid: string
  firstName?: string
  lastName?: string
  displayName?: string
  email?: string | null
  phone?: string | null
  campus?: {
    school: string
    /** Canonical campus id from the registry — the value orders are matched on. */
    universityId?: string | null
    department?: string | null
    level?: string | null
    matricNumber?: string | null
  } | null
  vehicleType?: VehicleType | null
  plateNumber?: string | null
  /** Where this rider usually starts from. No live GPS fix until they go online. */
  homeLocation?: { latitude: number; longitude: number } | null
  documents?: { idType: string; idNumber: string; fullName?: string | null; selfieUrl?: string | null; idImageUrl?: string | null } | null
  onboardingStep: OnboardingStep
  onboardingComplete: boolean
  status: RiderStatus
  statusReason?: string | null
  isAvailable: boolean
  online: boolean
  rating: number
  deliveriesCompleted: number
  sourcing: SourcingProgress
  /** The verified selfie customers see. Only changes by sending new photos. */
  photoUrl?: string | null
  verificationStatus?: VerificationStatus
  verified?: boolean
  verification?: { status: VerificationStatus; reason?: string | null } | null
  /** When true the backend refuses jobs until campus ops verifies the rider. */
  verificationRequired?: boolean
  /** How identity is checked: Didit's ID scan and liveness, or photos campus ops looks at. */
  identityCheck?: 'didit' | 'photos'
  /** The rider's Didit session, once started. `status` is Didit's own word for it. */
  kyc?: { provider: 'didit'; sessionId?: string; status?: string } | null
  riderVerification?: {
    status?: 'not_started' | 'pending' | 'approved' | 'declined' | 'needs_review' | string | null
    providerReferenceId?: string | null
  } | null
}

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected'

/* ── Safety ─────────────────────────────────────────────────────────────── */

export interface SosState {
  alertId: string
  status: 'open' | 'acknowledged' | 'resolved'
  call: {
    /** The national emergency number — 112 in Nigeria. */
    emergency: string
    hotline: string | null
    campusOps: { name: string; phone: string } | null
  }
}

export interface EmergencyContact {
  name: string | null
  phone: string
}

export interface OfferPayout {
  deliveryEarning: number
  potentialSourcingBonus: number
  cashToPay: number
  maxEarnings: number
}

export interface Offer {
  id: string
  orderId: string
  status: string
  /**
   * A campus market run: nobody is behind the counter, so the rider buys the
   * items with their own cash and gets it back on delivery. Taking one needs
   * a sourcing limit that covers `payout.cashToPay`.
   */
  market?: boolean
  itemCount: number
  itemSummary: string[]
  pickup: { storeName: string; area: string | null; latitude: number | null; longitude: number | null }
  dropoff: { area: string; latitude: number | null; longitude: number | null }
  distanceKm: number | null
  /** On a scheduled order: when the customer wants it, e.g. "Thu 2 Oct, 12:45 pm". */
  deliverByLabel?: string | null
  payout: OfferPayout
  subtotal: number
  deliveryFee: number
  vendorAccepted: boolean
  sourcingUnlocksAt: string | null
  expiresAt: string | null
  createdAt: string | null
  eligibility?: {
    canDeliver: boolean
    canSource: boolean
    sourcingLimit: number
    blockedReason: 'restaurant_accepted' | 'restaurant_window' | 'limit_too_low' | null
  }
}

export type DeliveryStatus =
  | 'assigned'
  | 'at_store'
  | 'paid_vendor'
  | 'picked_up'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled'

export interface Delivery {
  id: string
  orderId: string
  orderDocId: string
  mode: 'delivery' | 'sourcing'
  settlement: 'vendor' | 'rider'
  status: DeliveryStatus
  pickup: {
    storeName: string
    /** A campus market run — see Offer.market. */
    isMarket?: boolean
    phone: string | null
    address: string | null
    city: string | null
    latitude: number | null
    longitude: number | null
  }
  dropoff: {
    name: string
    phone: string | null
    addressLine1: string
    landmark: string | null
    city: string | null
    latitude: number | null
    longitude: number | null
    notes: string | null
  }
  items: { name: string; quantity: number; note: string | null }[]
  payout: {
    deliveryEarning: number
    sourcingBonus: number
    earnings: number
    reimbursement: number
    /** Quoted by the server so the app never recomputes the bonus formula. */
    potentialSourcingBonus: number
  }
  cashToPay: number
  cashPaidAmount: number
  /** On a scheduled order: when the customer wants it. Aim for this, not ASAP. */
  deliverByLabel?: string | null
  /**
   * A customer's shopping list (an item with a note to shop from): the most
   * the rider may spend on it. They enter what it cost at "I've paid".
   */
  listBudget?: number
  /**
   * Whether the restaurant has taken this order on, read live from the order
   * rather than from a flag written when the job was broadcast. The cash offer
   * is only honest while this is false.
   */
  vendorAccepted: boolean
  sourcingUnlocksAt: string | null
  settledAmount?: number
  settledEarnings?: number
  createdAt?: string
  deliveredAt?: string
}

export interface RiderWallet {
  walletId: string
  availableBalance: number
  cashOutstanding: number
  totalEarned: number
  totalReimbursed: number
  deliveriesCompleted: number
  isWithdrawalEnabled: boolean
  pinSet: boolean
  minWithdrawal: number
  bankAccount: BankAccount | null
}

export interface BankAccount {
  id: string
  bankCode: string
  bankName: string
  accountName: string
  accountMasked: string | null
  isVerified: boolean
}

export interface Earnings {
  earningsToday: number
  earningsWeek: number
  earningsMonth: number
  deliveriesToday: number
  deliveriesWeek: number
  averagePerDelivery: number
  streakDays: number
  availableBalance: number
  cashOutstanding: number
  totalEarned: number
  lifetimeDeliveries: number
  rating: number
  sourcing: SourcingProgress | null
}

export interface WalletTransaction {
  id: string
  type:
    | 'delivery_earning'
    | 'sourcing_bonus'
    | 'reimbursement'
    | 'tip'
    | 'bonus'
    | 'adjustment'
    | 'debit'
    | 'reversal'
    | 'bill_payment'
    | 'bill_refund'
  direction: 'in' | 'out'
  amount: number
  balanceAfter: number
  countsAsEarning: boolean
  description: string
  orderId: string | null
  createdAt: { _seconds?: number } | string | null
}

/** One wallet entry in full — see GET /api/rider/wallet/transaction. */
export interface TransactionDetail {
  transaction: {
    id: string
    type: WalletTransaction['type']
    direction: 'in' | 'out'
    amount: number
    balanceAfter: number | null
    reference: string | null
    description: string | null
    orderId: string | null
    deliveryId: string | null
    withdrawalId: string | null
    createdAt: number | null
  }
  delivery: {
    id: string
    orderId: string | null
    storeName: string | null
    dropoffArea: string | null
    mode: 'delivery' | 'sourcing'
    status: string | null
    cashPaidAmount: number
    deliveredAt: number | null
  } | null
  related: TransactionDetail['transaction'][]
  withdrawal: {
    id: string
    status: string | null
    bankName: string | null
    accountName: string | null
    accountMasked: string | null
    failureReason: string | null
    reference: string | null
    initiatedAt: number | null
    completedAt: number | null
  } | null
}

export interface RiderNotification {
  id: string
  title: string
  message: string
  type: string
  status: 'read' | 'unread' | string
  metadata: Record<string, unknown>
  actionUrl: string | null
  createdAt: number | null
}

export interface Withdrawal {
  id: string
  amount: number
  status: 'pending' | 'processing' | 'completed' | 'failed'
  bankName: string | null
  accountMasked: string | null
  failureReason?: string | null
  initiatedAt: { _seconds?: number } | string | null
}

const unwrap = <T,>(promise: Promise<{ data: { data: T } }>) => promise.then((res) => res.data.data)

export interface RiderRatingReport {
  count: number
  average: number | null
  positive: number
  negative: number
  compliments: { tag: string; count: number }[]
  complaints: { tag: string; count: number }[]
  comments: { stars: number; comment: string; month: string }[]
}

export const riderApi = {
  /**
   * Given its own, longer timeout.
   *
   * This is the first request a new rider's device ever makes, and it lands on
   * a host that idles down when nobody is ordering. A cold start there
   * regularly runs past the 30s default — and a timeout here is expensive in a
   * way a timeout anywhere else is not, because the Firebase account has
   * already been created by the time it fires. Waiting a minute is strictly
   * better than stranding somebody mid-signup.
   */
  register: (body: { firstName: string; lastName: string; phone: string; referralCode?: string }) =>
    unwrap<Rider>(api.post('/api/rider/register', body, { timeout: 60000 })),

  universities: () =>
    unwrap<UniversityCatalog>(api.get('/api/universities', { timeout: 20000 })),

  me: () => unwrap<{ rider: Rider; wallet: Pick<RiderWallet, 'availableBalance' | 'cashOutstanding' | 'totalEarned' | 'pinSet'> }>(
    api.get('/api/rider/me'),
  ),

  saveStep: (step: OnboardingStep, payload: Record<string, unknown>) =>
    unwrap<Rider>(api.post(`/api/rider/onboarding/${step}`, payload)),

  /** `homeLocation: null` clears it. */
  updateProfile: (updates: { homeLocation?: { latitude: number; longitude: number } | null }) =>
    unwrap<Rider>(api.patch('/api/rider/me', updates)),

  /** Opens (or resumes) a Didit ID check; send the rider to `url`. */
  startDidit: (returnTo: '/onboarding' | '/account') =>
    unwrap<{ url: string; status: string }>(api.post('/api/rider/verification/didit', { returnTo })),

  startIdentityVerification: () =>
    unwrap<{ url: string; providerReferenceId: string; status: string }>(
      api.post('/api/rider/verification/didit', { returnTo: '/account' }),
    ),

  /** Reads the Didit result on the way back, in case the webhook is late. */
  syncDidit: () => unwrap<Rider>(api.post('/api/rider/verification/didit/sync')),

  /** Sends a selfie and ID photo (already uploaded) for campus ops to check. */
  submitVerification: (body: { selfieUrl: string; idImageUrl: string; fullName: string; matricNumber: string }) =>
    unwrap<Rider>(api.post('/api/rider/verification', body)),

  setAvailability: (isAvailable: boolean, location?: GeolocationCoordinates | null) =>
    unwrap<Rider>(
      api.post('/api/rider/availability', {
        isAvailable,
        location: location ? { latitude: location.latitude, longitude: location.longitude } : null,
      }),
    ),

  heartbeat: (location?: GeolocationCoordinates | null) =>
    api.post('/api/rider/heartbeat', {
      location: location ? { latitude: location.latitude, longitude: location.longitude } : null,
    }),

  registerDevice: (token: string, platform: string) =>
    api.post('/api/rider/device-token', { token, platform }),

  offers: () => unwrap<{ offers: Offer[]; sourcingLimit: number }>(api.get('/api/rider/offers')),
  acceptOffer: (offerId: string) => unwrap<Delivery>(api.post(`/api/rider/offers/${offerId}/accept`)),
  declineOffer: (offerId: string) => api.post(`/api/rider/offers/${offerId}/decline`),

  activeDelivery: () => unwrap<Delivery | null>(api.get('/api/rider/deliveries/active')),
  deliveries: (limit = 30) => unwrap<Delivery[]>(api.get('/api/rider/deliveries', { params: { limit } })),
  delivery: (id: string) => unwrap<Delivery>(api.get(`/api/rider/deliveries/${id}`)),

  arrived: (id: string) => unwrap<Delivery>(api.post(`/api/rider/deliveries/${id}/arrived`)),
  claimSourcing: (id: string) => unwrap<Delivery>(api.post(`/api/rider/deliveries/${id}/claim-sourcing`)),
  /** `listSpent`: what a customer's shopping list cost, on a list order. */
  confirmPaid: (id: string, listSpent?: number) =>
    unwrap<Delivery>(api.post(`/api/rider/deliveries/${id}/paid`, listSpent ? { listSpent } : {})),
  pickup: (id: string) => unwrap<Delivery>(api.post(`/api/rider/deliveries/${id}/pickup`)),
  // The position rides along so the customer has a real ETA the instant they
  // are told the rider left, rather than an empty panel until the next beat.
  onTheWay: (id: string, location?: GeolocationCoordinates | null) =>
    unwrap<Delivery>(
      api.post(`/api/rider/deliveries/${id}/on-the-way`, {
        location: location
          ? { latitude: location.latitude, longitude: location.longitude }
          : null,
      }),
    ),
  deliver: (id: string, pin: string) =>
    unwrap<{ verified: boolean; settlement: { earnings: number; reimbursement: number; totalCredited: number } }>(
      api.post(`/api/rider/deliveries/${id}/deliver`, { pin }),
    ),
  cancel: (id: string, reason: string) =>
    unwrap<{ needsCashReview: boolean }>(api.post(`/api/rider/deliveries/${id}/cancel`, { reason })),

  wallet: () => unwrap<RiderWallet>(api.get('/api/rider/wallet')),
  earnings: () => unwrap<Earnings>(api.get('/api/rider/earnings')),
  transactions: (cursor?: string | null) =>
    unwrap<{ transactions: WalletTransaction[]; nextCursor: string | null }>(
      api.get('/api/rider/wallet/transactions', { params: { cursor: cursor ?? undefined } }),
    ),

  /** One entry: by id, or by the delivery or withdrawal a notification names. */
  transaction: (query: { id?: string; deliveryId?: string; withdrawalId?: string }) =>
    unwrap<TransactionDetail>(api.get('/api/rider/wallet/transaction', { params: query })),

  /** The rider's own feedback report (GET /api/ratings/me/rider-report). */
  ratingsReport: (days = 30) =>
    unwrap<RiderRatingReport | null>(api.get('/api/ratings/me/rider-report', { params: { days } })),
  notifications: () =>
    unwrap<{ notifications: RiderNotification[]; unread: number }>(api.get('/api/rider/notifications')),
  /** One by id, or every unread one when no id is given. */
  readNotifications: (id?: string) => api.post('/api/rider/notifications/read', id ? { id } : {}),

  setPin: (pin: string) => api.post('/api/rider/wallet/pin/setup', { pin }),
  changePin: (currentPin: string, newPin: string) =>
    api.post('/api/rider/wallet/pin/change', { currentPin, newPin }),

  banks: () => unwrap<{ name: string; code: string }[]>(api.get('/api/rider/wallet/banks')),
  verifyBank: (bankCode: string, accountNumber: string) =>
    unwrap<{ accountName: string; bankName: string }>(
      api.post('/api/rider/wallet/bank-account/verify', { bankCode, accountNumber }),
    ),
  saveBank: (bankCode: string, accountNumber: string) =>
    unwrap<BankAccount>(api.post('/api/rider/wallet/bank-account', { bankCode, accountNumber })),
  removeBank: () => api.delete('/api/rider/wallet/bank-account'),

  withdraw: (amount: number, pin: string) =>
    unwrap<Withdrawal>(api.post('/api/rider/wallet/withdraw', { amount, pin })),
  withdrawals: () => unwrap<Withdrawal[]>(api.get('/api/rider/wallet/withdrawals')),
}

/* ── Bills ───────────────────────────────────────────────────────────────
   Airtime, data, electricity and TV, paid from the rider's earnings. The
   same endpoints the customer app uses, with `payer: 'rider'`, so the
   backend debits (and on failure refunds) this wallet, behind its PIN. */

export interface BillCategory {
  id: string
  label: string
}

export interface BillService {
  id: string
  category: string
  name: string
  color?: string
  /** What the form needs: phone, account, meterType, amount, variation. */
  inputs: string[]
  accountLabel?: string
  min?: number
  max?: number
  fee: number
  /** Large bills pay per started block of value; absent/null = `fee` is the whole fee. */
  feeRule?: { flat: number; every: number; perBlock: number } | null
}

/** The fee on a purchase of `amount` naira, as the backend will charge it. */
export function billFee(s: BillService | null | undefined, amount: number): number {
  if (!s) return 0
  const r = s.feeRule
  if (!r || !(r.every > 0)) return s.fee ?? 0
  return (r.flat ?? 0) + Math.max(1, Math.ceil(amount / r.every)) * r.perBlock
}

export interface BillPlan {
  code: string
  name: string
  amount: number
  /** "Daily", "Weekly", "Monthly"… on data plans; empty otherwise. */
  periodLabel?: string
  /** The data allowance, "1.5GB", when the provider says. */
  size?: string
  /** "30 days", "2 hours". */
  validity?: string
  /** Anything else the provider says about the plan. */
  details?: string
}

export interface BillPayment {
  id: string
  serviceName: string
  category: string
  amount: number
  fee: number
  totalAmount: number
  phone: string
  accountNumber: string
  variationName: string
  status: 'pending' | 'processing' | 'delivered' | 'failed' | 'refunded' | string
  token: string
  units: string
  failureReason: string
  createdAt: string | null
}

/**
 * SOS and the emergency contact — the same /api/safety the customer app uses,
 * with `as: 'rider'`. The server finds the delivery and the customer itself.
 */
export const safetyApi = {
  raise: (location: { latitude: number; longitude: number; accuracy?: number } | null, note?: string) =>
    unwrap<SosState & { repeated: boolean }>(
      api.post('/api/safety/sos', { as: 'rider', location, note: note || undefined }, { timeout: 20000 }),
    ),

  /** The rider's open alert, or null. */
  mine: () => unwrap<SosState | null>(api.get('/api/safety/sos/mine')),

  markSafe: (alertId: string) => api.post(`/api/safety/sos/${encodeURIComponent(alertId)}/safe`),

  emergencyContact: () => unwrap<EmergencyContact | null>(api.get('/api/safety/emergency-contact')),

  /** An empty phone clears it. */
  saveEmergencyContact: (name: string, phone: string) =>
    unwrap<EmergencyContact | null>(api.post('/api/safety/emergency-contact', { name, phone })),
}

export const billsApi = {
  catalog: () => unwrap<{ categories: BillCategory[]; services: BillService[] }>(api.get('/api/bills/catalog')),
  plans: (serviceKey: string) =>
    unwrap<{ variations: BillPlan[] }>(api.get(`/api/bills/services/${encodeURIComponent(serviceKey)}/variations`)),
  verifyCustomer: (serviceKey: string, accountNumber: string, meterType?: string) =>
    unwrap<{ name: string; address?: string }>(
      api.post('/api/bills/verify-customer', { serviceKey, accountNumber, meterType }),
    ),
  purchase: (body: {
    serviceKey: string
    amount?: number
    phone?: string
    accountNumber?: string
    variationCode?: string
    meterType?: string
    pin: string
    idempotencyKey: string
  }) => unwrap<BillPayment>(api.post('/api/bills/purchase', { ...body, payer: 'rider', paymentMethod: 'wallet' })),
  history: () =>
    unwrap<{ payments: BillPayment[] }>(api.get('/api/bills/history', { params: { payer: 'rider', limit: 10 } })),
}

export default api
