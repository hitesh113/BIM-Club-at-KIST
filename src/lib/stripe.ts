export type StripeCheckoutInput = {
  amount: number
  purpose: string
  donorName: string
  eventId?: string
  accessToken?: string
  successUrl?: string
  cancelUrl?: string
}

export type StripeCheckoutSession = {
  url: string
  sessionId: string
}

export const createStripeCheckoutSession = async (
  input: StripeCheckoutInput,
): Promise<StripeCheckoutSession> => {
  const response = await fetch('/api/stripe/create-checkout-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(input.accessToken ? { Authorization: `Bearer ${input.accessToken}` } : {}),
    },
    body: JSON.stringify({
      eventId: input.eventId,
      amount: input.amount,
      purpose: input.purpose,
      donorName: input.donorName,
      successUrl: input.successUrl,
      cancelUrl: input.cancelUrl,
    }),
  })

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body.message ?? 'Unable to create Stripe Checkout session.')
  }
  if (typeof body.url !== 'string' || typeof body.sessionId !== 'string') {
    throw new Error('Stripe did not return a valid checkout URL.')
  }

  return {
    url: body.url,
    sessionId: body.sessionId,
  }
}

export const startStripeCheckout = async (input: StripeCheckoutInput) => {
  const session = await createStripeCheckoutSession(input)
  window.location.assign(session.url)
  return session
}

export const completeStripeEventPayment = async (
  sessionId: string,
  accessToken: string,
): Promise<{ eventId: string; transactionUuid: string; paidAmount: number }> => {
  const response = await fetch('/api/stripe/complete-event-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ sessionId }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body.message ?? 'Unable to verify the Stripe event payment.')
  }
  return {
    eventId: String(body.eventId ?? ''),
    transactionUuid: String(body.transactionUuid ?? ''),
    paidAmount: Number(body.paidAmount ?? 0),
  }
}

export const verifyStripeDonationSession = async (
  sessionId: string,
): Promise<{
  paid: boolean
  sessionId: string
  amount: number
  purpose: string
  donorName: string
}> => {
  const response = await fetch('/api/stripe/verify-donation-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body.message ?? 'Unable to verify Stripe donation payment.')
  }
  return body
}

export const getStripeSessionDetails = async (
  sessionId: string,
): Promise<{
  sessionId: string
  status: string
  paymentStatus: string
  amount: number
  currency: string
  paymentIntentId: string | null
  receiptUrl: string | null
  metadata: Record<string, string>
}> => {
  const response = await fetch(`/api/stripe/session/${encodeURIComponent(sessionId)}`)
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body.message ?? 'Unable to fetch Stripe session details.')
  }
  return body
}

export const issueStripeRefund = async ({
  paymentIntentId,
  accessToken,
  amount,
  reason,
}: {
  paymentIntentId: string
  accessToken: string
  amount?: number
  reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer'
}): Promise<{
  ok: boolean
  refundId: string
  status: string
  amount: number
  currency: string
}> => {
  const response = await fetch('/api/stripe/refund', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ paymentIntentId, amount, reason }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body.message ?? 'Unable to issue Stripe refund.')
  }
  return body
}
