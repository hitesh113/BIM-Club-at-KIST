import crypto from 'node:crypto'
import dotenv from 'dotenv'
import express from 'express'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const envPath = path.resolve(process.cwd(), '.env.local')
dotenv.config({ path: envPath })
dotenv.config()

const app = express()
const port = Number(process.env.ESEWA_API_PORT ?? 3001)
const merchantCode = process.env.ESEWA_MERCHANT_CODE ?? process.env.VITE_ESEWA_MERCHANT_CODE ?? ''
const merchantSecret = process.env.ESEWA_MERCHANT_SECRET ?? ''
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? ''
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const appBaseUrl = (process.env.APP_BASE_URL ?? 'http://localhost:5173').replace(/\/+$/, '')
const stripeSecretKey = (process.env.STRIPE_SECRET_KEY ?? '').trim()
const stripeWebhookSecret = (process.env.STRIPE_WEBHOOK_SECRET ?? '').trim()
const rawProductCode = process.env.ESEWA_PRODUCT_CODE || process.env.VITE_ESEWA_PRODUCT_CODE || ''
const esewaEnvDefault = (process.env.ESEWA_ENV ?? process.env.VITE_ESEWA_ENV ?? 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox'
const resolveEsewaProductCode = (environment, requestedProductCode = '') => {
  const candidate = String(requestedProductCode || rawProductCode || '').trim()
  if (environment === 'sandbox' && (!candidate || (merchantCode === 'EPAYTEST' && candidate === 'BIMCLUB'))) {
    return merchantCode || 'EPAYTEST'
  }
  return candidate || merchantCode || 'EPAYTEST'
}
const productCode = resolveEsewaProductCode(esewaEnvDefault)
const getEsewaStatusUrl = (environment = esewaEnvDefault) => environment === 'production'
  ? 'https://epay.esewa.com.np/api/epay/transaction/status/'
  : 'https://rc-epay.esewa.com.np/api/epay/transaction/status/'

const checkEsewaTransactionStatus = async ({ productCodeValue, totalAmount, transactionUuid, environment = esewaEnvDefault }) => {
  const url = new URL(getEsewaStatusUrl(environment))
  url.searchParams.set('product_code', productCodeValue)
  url.searchParams.set('total_amount', String(totalAmount))
  url.searchParams.set('transaction_uuid', transactionUuid)

  const statusResponse = await fetch(url.toString(), { method: 'GET' })
  if (!statusResponse.ok) {
    throw new Error(`eSewa status check failed with HTTP ${statusResponse.status}.`)
  }
  const statusData = await statusResponse.json().catch(() => null)
  if (!statusData || typeof statusData !== 'object') {
    throw new Error('eSewa returned an invalid status response.')
  }
  return statusData
}
const supabaseAdmin = supabaseUrl && supabaseServiceRoleKey
  ? createClient(supabaseUrl, supabaseServiceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null

const verifyStripeWebhookSignature = (rawBody, signatureHeader, secret) => {
  if (!signatureHeader || !secret) return false
  const parts = String(signatureHeader).split(',')
  let timestamp = ''
  const signatures = []
  for (const part of parts) {
    const [key, value] = part.trim().split('=')
    if (key === 't') timestamp = value
    if (key === 'v1' && value) signatures.push(value)
  }
  if (!timestamp || signatures.length === 0) return false
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp))
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`
  const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex')
  return signatures.some((sig) => {
    if (sig.length !== expected.length) return false
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))
  })
}

const completeEventRegistrationWithFallback = async ({ transactionUuid, memberId, paidAmount, paymentMethod }) => {
  const withMethod = await supabaseAdmin.rpc('complete_paid_event_registration', {
    target_transaction_uuid: transactionUuid,
    target_member_id: memberId,
    target_paid_amount: paidAmount,
    target_payment_method: paymentMethod,
  })
  if (!withMethod.error) return withMethod
  // Fallback if migration 009 hasn't been applied yet (3-arg signature)
  if (String(withMethod.error.message ?? '').includes('function') && String(withMethod.error.message ?? '').includes('does not exist')) {
    return supabaseAdmin.rpc('complete_paid_event_registration', {
      target_transaction_uuid: transactionUuid,
      target_member_id: memberId,
      target_paid_amount: paidAmount,
    })
  }
  return withMethod
}

// Stripe Webhook MUST receive the raw request body before express.json()
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), async (request, response) => {
  try {
    if (!stripeWebhookSecret) {
      response.status(503).json({ message: 'STRIPE_WEBHOOK_SECRET is not configured.' })
      return
    }
    const sigHeader = request.get('stripe-signature') ?? ''
    if (!verifyStripeWebhookSignature(request.body, sigHeader, stripeWebhookSecret)) {
      response.status(400).json({ message: 'Invalid Stripe webhook signature.' })
      return
    }

    const event = JSON.parse(request.body.toString('utf8'))
    const eventType = String(event?.type ?? '')
    const obj = event?.data?.object ?? {}

    if (eventType === 'checkout.session.completed' || eventType === 'checkout.session.async_payment_succeeded') {
      const metadata = obj.metadata ?? {}
      const paymentType = String(metadata.type ?? '')
      const paidAmount = Number(obj.amount_total ?? 0) / 100
      const transactionUuid = String(metadata.transaction_uuid ?? obj.id ?? '')

      if (paymentType === 'event' && metadata.event_id && metadata.member_id && supabaseAdmin && obj.payment_status === 'paid') {
        const { error } = await completeEventRegistrationWithFallback({
          transactionUuid,
          memberId: String(metadata.member_id),
          paidAmount,
          paymentMethod: 'Stripe',
        })
        if (error && !String(error.message ?? '').includes('already registered')) {
          console.error('Webhook event registration error:', error)
          response.status(500).json({ received: false, message: error.message })
          return
        }
      } else if (paymentType === 'donation' && supabaseAdmin && obj.payment_status === 'paid') {
        const { error } = await supabaseAdmin
          .from('donations')
          .insert({
            donor_profile_id: metadata.member_id || null,
            contributor_name: String(metadata.donor_name ?? 'BIM Club supporter'),
            purpose: String(metadata.purpose ?? 'Club donation'),
            amount: paidAmount,
            status: 'received',
            payment_method: 'Stripe',
            payment_ref: obj.id,
            paid_amount: paidAmount,
            paid_at: new Date().toISOString(),
          })
        // Ignore unique violation (duplicate webhook delivery) or missing optional columns
        if (error && error.code !== '23505') {
          console.error('Webhook donation insert error:', error)
        }
      }
    } else if (eventType === 'checkout.session.expired') {
      const transactionUuid = String(obj?.metadata?.transaction_uuid ?? '')
      if (transactionUuid && supabaseAdmin) {
        await supabaseAdmin
          .from('event_payment_intents')
          .delete()
          .eq('transaction_uuid', transactionUuid)
          .is('completed_at', null)
      }
    } else if (eventType === 'charge.refunded') {
      console.log('Stripe charge refunded:', obj.id, 'amount_refunded:', Number(obj.amount_refunded ?? 0) / 100)
    }

    response.json({ received: true })
  } catch (error) {
    console.error('Stripe webhook error:', error)
    response.status(400).json({ message: error instanceof Error ? error.message : 'Webhook handling failed.' })
  }
})

app.use(express.json({ limit: '1mb' }))
app.use((request, response, next) => {
  response.setHeader('Access-Control-Allow-Origin', '*')
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
  if (request.method === 'OPTIONS') {
    response.status(204).end()
    return
  }
  next()
})

const createSignature = ({ totalAmount, transactionUuid, productCode, secret }) => {
  if (!secret) {
    throw new Error('ESEWA_MERCHANT_SECRET is not configured.')
  }

  const message = `total_amount=${totalAmount},transaction_uuid=${transactionUuid},product_code=${productCode}`
  return crypto
    .createHmac('sha256', secret)
    .update(message)
    .digest('base64')
}


const getAuthenticatedUser = async (request) => {
  if (!supabaseAdmin) {
    const error = new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for server-side account management.')
    error.status = 503
    throw error
  }
  const authorization = request.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) {
    const error = new Error('Sign in before paying for an event.')
    error.status = 401
    throw error
  }
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data.user) {
    const authError = new Error('Your session is invalid or expired. Sign in again.')
    authError.status = 401
    throw authError
  }
  return data.user
}

const getAuthenticatedAdmin = async (request) => {
  const user = await getAuthenticatedUser(request)
  const { data: profile, error } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (error) throw error
  if (profile.role !== 'admin') {
    const authorizationError = new Error('Only administrators can invite BOD members.')
    authorizationError.status = 403
    throw authorizationError
  }
  return user
}

const bodPositions = new Set([
  'President',
  'Vice President',
  'Secretary',
  'Treasurer',
  'Technical Coordinator',
  'Event Coordinator',
  'PR & Marketing Coordinator',
  'Training Coordinator',
  'Research & Development Coordinator',
])

const parseEsewaCallback = (encodedData) => {
  if (typeof encodedData !== 'string' || encodedData.length > 16_384) {
    throw new Error('Missing or invalid eSewa callback data.')
  }
  let payload
  try {
    payload = JSON.parse(Buffer.from(encodedData, 'base64').toString('utf8'))
  } catch {
    throw new Error('The eSewa callback data could not be decoded.')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('The eSewa callback data is invalid.')
  }
  return payload
}

const verifyEsewaCallback = (payload) => {
  const signedFieldNames = String(payload.signed_field_names ?? '').split(',')
  const allowedFields = new Set([
    'transaction_code',
    'status',
    'total_amount',
    'transaction_uuid',
    'product_code',
    'signed_field_names',
  ])
  const requiredFields = ['status', 'total_amount', 'transaction_uuid', 'product_code']
  if (
    signedFieldNames.length !== new Set(signedFieldNames).size
    || signedFieldNames.some((field) => {
      const value = payload[field]
      return !allowedFields.has(field)
        || (typeof value !== 'string' && typeof value !== 'number')
        || (typeof value === 'number' && !Number.isFinite(value))
    })
    || requiredFields.some((field) => !signedFieldNames.includes(field))
  ) {
    return false
  }

  const canonical = signedFieldNames.map((field) => `${field}=${String(payload[field])}`).join(',')
  const expectedSignature = crypto.createHmac('sha256', merchantSecret).update(canonical).digest('base64')
  const providedSignature = String(payload.signature ?? '')
  return providedSignature.length === expectedSignature.length
    && crypto.timingSafeEqual(Buffer.from(providedSignature), Buffer.from(expectedSignature))
}

const buildEsewaResponse = ({
  amount,
  productCodeValue,
  successUrl,
  failureUrl,
  transactionId,
  environment,
}) => {
  const numericAmount = Number(amount)
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error('A positive donation amount is required before redirecting to eSewa.')
  }

  const totalAmount = numericAmount.toFixed(2)
  const resolvedProductCode = resolveEsewaProductCode(environment, productCodeValue)
  const uuid = transactionId || `bim-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const signature = createSignature({
    totalAmount,
    transactionUuid: uuid,
    productCode: resolvedProductCode,
    secret: merchantSecret,
  })

  return {
    formUrl: environment === 'production'
      ? 'https://epay.esewa.com.np/api/epay/main/v2/form'
      : 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
    payload: {
      amount: totalAmount,
      tax_amount: '0',
      total_amount: totalAmount,
      transaction_uuid: uuid,
      product_code: resolvedProductCode,
      product_service_charge: '0',
      product_delivery_charge: '0',
      success_url: successUrl,
      failure_url: failureUrl,
      signed_field_names: 'total_amount,transaction_uuid,product_code',
      signature,
    },
  }
}

app.get('/api/esewa/health', (_request, response) => {
  response.json({
    ok: true,
    merchantConfigured: Boolean(merchantCode && merchantSecret),
    environment: esewaEnvDefault,
    productCode,
    port,
  })
})

app.post('/api/admin/bod/invite', async (request, response) => {
  try {
    if (!supabaseAdmin) {
      const error = new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for BOD invitations.')
      error.status = 503
      throw error
    }

    await getAuthenticatedAdmin(request)
    const payload = request.body
    const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : ''
    const fullName = typeof payload?.fullName === 'string' ? payload.fullName.trim() : ''
    const academicYear = typeof payload?.academicYear === 'string' ? payload.academicYear.trim() : ''
    const positionTitle = typeof payload?.positionTitle === 'string' ? payload.positionTitle.trim() : ''

    if (
      !email
      || email.length > 320
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !fullName
      || fullName.length > 120
      || !academicYear
      || academicYear.length > 16
      || !bodPositions.has(positionTitle)
    ) {
      response.status(400).json({ message: 'Enter a valid name, email, academic year, and BOD position.' })
      return
    }

    const { data: year, error: yearError } = await supabaseAdmin
      .from('board_academic_years')
      .select('academic_year')
      .eq('academic_year', academicYear)
      .maybeSingle()
    if (yearError) throw yearError
    if (!year) {
      response.status(400).json({ message: 'Create this academic year in BOD Management before inviting a member.' })
      return
    }

    const { data: invitation, error: invitationError } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: `${appBaseUrl}/`,
    })
    if (invitationError) throw invitationError
    if (!invitation.user) throw new Error('Supabase did not return the invited account.')

    const { data: membershipId, error: assignmentError } = await supabaseAdmin.rpc('admin_assign_board_member', {
      target_profile_id: invitation.user.id,
      target_academic_year: academicYear,
      target_position_title: positionTitle,
    })
    if (assignmentError) {
      const { error: cleanupError } = await supabaseAdmin.auth.admin.deleteUser(invitation.user.id)
      if (cleanupError) {
        throw new Error(`The invitation was sent, but the BOD assignment failed: ${assignmentError.message}. Account cleanup also failed: ${cleanupError.message}`)
      }
      throw new Error(`The BOD assignment failed and the invited account was removed: ${assignmentError.message}`)
    }

    response.status(201).json({
      id: invitation.user.id,
      email,
      fullName,
      academicYear,
      positionTitle,
      membershipId,
    })
  } catch (error) {
    console.error('BOD invitation error:', error)
    const emailRateLimited = error?.code === 'over_email_send_rate_limit'
    response.status(emailRateLimited ? 429 : (error?.status ?? 500)).json({
      message: emailRateLimited
        ? 'Supabase Auth has rate-limited invitation emails. Configure custom SMTP in Supabase Auth settings or wait for the limit to reset. No BOD position was assigned.'
        : error instanceof Error ? error.message : 'Unable to invite this BOD member.',
    })
  }
})

app.post('/api/esewa/create-payment', (request, response) => {
  try {
    const payload = request.body ?? {}
    if (payload.eventId) {
      void (async () => {
        try {
          if (!merchantCode || !merchantSecret) {
            response.status(400).json({ message: 'Configure ESEWA_MERCHANT_CODE and ESEWA_MERCHANT_SECRET before accepting payments.' })
            return
          }
          const user = await getAuthenticatedUser(request)
          const transactionId = crypto.randomUUID()

          // Clear any previous incomplete payment intent for this member & event to allow retrying
          await supabaseAdmin
            .from('event_payment_intents')
            .delete()
            .eq('event_id', String(payload.eventId))
            .eq('member_id', user.id)
            .is('completed_at', null)

          const { data: expectedAmount, error: intentError } = await supabaseAdmin.rpc('create_event_payment_intent', {
            target_event_id: String(payload.eventId),
            target_member_id: user.id,
            target_transaction_uuid: transactionId,
          })
          if (intentError) throw intentError

          const esewaEnvironment = String(payload.environment ?? process.env.VITE_ESEWA_ENV ?? 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox'
          const result = buildEsewaResponse({
            amount: Number(expectedAmount),
            purpose: String(payload.purpose || 'Event registration'),
            donorName: String(payload.donorName || 'BIM Club member'),
            merchantCodeValue: merchantCode,
            productCodeValue: resolveEsewaProductCode(esewaEnvironment),
            successUrl: `${appBaseUrl}/`,
            failureUrl: `${appBaseUrl}/?event_payment=failed&event_id=${encodeURIComponent(String(payload.eventId))}`,
            transactionId,
            environment: esewaEnvironment,
          })
          response.json(result)
        } catch (error) {
          const message = error?.message || (typeof error === 'string' ? error : 'Unable to prepare the eSewa event payment.')
          console.error('Create payment error:', error)
          response.status(error?.status ?? 400).json({
            message,
          })
        }
      })()
      return
    }

    const amount = Number(payload.amount)
    const { purpose = 'Club donation', donorName = 'BIM Club member', merchantCodeValue = merchantCode, productCodeValue = process.env.VITE_ESEWA_PRODUCT_CODE || 'BIMCLUB', successUrl, failureUrl, transactionId, environment = process.env.VITE_ESEWA_ENV ?? 'sandbox' } = payload

    if (!merchantCodeValue) {
      response.status(400).json({ message: 'ESEWA_MERCHANT_CODE is missing. Set it in .env.local before starting the payment flow.' })
      return
    }

    if (!merchantSecret) {
      response.status(400).json({ message: 'ESEWA_MERCHANT_SECRET is missing. Add it to the backend environment before making a live payment.' })
      return
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      response.status(400).json({ message: 'The donation amount must be a positive number.' })
      return
    }

    const result = buildEsewaResponse({
      amount,
      purpose: String(purpose),
      donorName: String(donorName),
      merchantCodeValue: String(merchantCodeValue),
      productCodeValue: String(productCodeValue),
      successUrl: String(successUrl || process.env.VITE_ESEWA_SUCCESS_URL || 'http://localhost:5173/donations?payment=success'),
      failureUrl: String(failureUrl || process.env.VITE_ESEWA_FAILURE_URL || 'http://localhost:5173/donations?payment=failed'),
      transactionId: String(transactionId || `bim-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
      environment: String(environment).toLowerCase() === 'production' ? 'production' : 'sandbox',
    })

    response.json(result)
  } catch (error) {
    response.status(400).json({
      message: error instanceof Error ? error.message : 'Unable to create the eSewa payment request.',
    })
  }
})

app.post('/api/esewa/complete-event-payment', async (request, response) => {
  try {
    if (!merchantSecret) {
      response.status(400).json({ message: 'ESEWA_MERCHANT_SECRET is not configured. Payment verification cannot continue.' })
      return
    }
    const user = await getAuthenticatedUser(request)
    const payload = parseEsewaCallback(request.body?.data)
    if (!verifyEsewaCallback(payload)) {
      response.status(400).json({ message: 'The eSewa payment signature is invalid.' })
      return
    }
    if (String(payload.status).toUpperCase() !== 'COMPLETE') {
      response.status(400).json({ message: 'eSewa did not report a completed payment.' })
      return
    }
    if (String(payload.product_code) !== productCode) {
      response.status(400).json({ message: 'The eSewa payment was created for a different merchant product.' })
      return
    }
    const amount = Number(String(payload.total_amount).replace(/,/g, ''))
    if (!Number.isFinite(amount) || amount <= 0) {
      response.status(400).json({ message: 'The eSewa payment amount is invalid.' })
      return
    }

    const { data: intent, error: intentError } = await supabaseAdmin
      .from('event_payment_intents')
      .select('event_id')
      .eq('transaction_uuid', String(payload.transaction_uuid))
      .eq('member_id', user.id)
      .is('completed_at', null)
      .maybeSingle()
    if (intentError) throw intentError
    if (!intent) {
      response.status(400).json({ message: 'No active event payment matches this eSewa transaction.' })
      return
    }

    const statusCheck = await checkEsewaTransactionStatus({
      productCodeValue: String(payload.product_code),
      totalAmount: amount.toFixed(2),
      transactionUuid: String(payload.transaction_uuid),
      environment: esewaEnvDefault,
    })
    if (String(statusCheck.status ?? '').toUpperCase() !== 'COMPLETE') {
      response.status(400).json({ message: `eSewa transaction status is "${statusCheck.status ?? 'unknown'}", not COMPLETE.` })
      return
    }

    const { error: registrationError } = await supabaseAdmin.rpc('complete_paid_event_registration', {
      target_transaction_uuid: String(payload.transaction_uuid),
      target_member_id: user.id,
      target_paid_amount: amount,
    })
    if (registrationError) throw registrationError
    response.json({ eventId: intent.event_id, refId: statusCheck.ref_id ?? payload.transaction_code ?? null })
  } catch (error) {
    response.status(error?.status ?? 400).json({
      message: error instanceof Error ? error.message : 'Unable to confirm the eSewa event payment.',
    })
  }
})

app.post('/api/esewa/verify-payment', (request, response) => {
  try {
    const { amount, transaction_uuid, product_code, signature, signed_field_names } = request.body ?? {}

    if (!merchantSecret) {
      response.status(400).json({ message: 'ESEWA_MERCHANT_SECRET is missing. Verification cannot continue.' })
      return
    }

    if (!amount || !transaction_uuid || !product_code || !signature) {
      response.status(400).json({ message: 'Missing eSewa callback values for verification.' })
      return
    }

    const expectedSignature = createSignature({
      totalAmount: Number(String(amount).replace(/,/g, '')).toFixed(2),
      transactionUuid: transaction_uuid,
      productCode: product_code,
      secret: merchantSecret,
    })

    let valid = false
    const providedSignature = String(signature)
    if (providedSignature.length === expectedSignature.length) {
      valid = crypto.timingSafeEqual(Buffer.from(providedSignature), Buffer.from(expectedSignature))
    }

    response.json({
      valid,
      signedFieldNames: signed_field_names ?? 'total_amount,transaction_uuid,product_code',
    })
  } catch (error) {
    response.status(400).json({
      message: error instanceof Error ? error.message : 'Unable to verify the eSewa callback.',
    })
  }
})

app.post('/api/esewa/status', async (request, response) => {
  try {
    const transactionUuid = typeof request.body?.transaction_uuid === 'string' ? request.body.transaction_uuid.trim() : ''
    const totalAmountRaw = String(request.body?.total_amount ?? '').replace(/,/g, '')
    const totalAmount = Number(totalAmountRaw)
    const environment = String(request.body?.environment ?? esewaEnvDefault).toLowerCase() === 'production' ? 'production' : 'sandbox'
    const productCodeValue = resolveEsewaProductCode(environment, request.body?.product_code)

    if (!transactionUuid || !Number.isFinite(totalAmount) || totalAmount <= 0) {
      response.status(400).json({ message: 'Provide a valid transaction_uuid and positive total_amount.' })
      return
    }

    const statusData = await checkEsewaTransactionStatus({
      productCodeValue,
      totalAmount: totalAmount.toFixed(2),
      transactionUuid,
      environment,
    })
    response.json({
      ok: true,
      status: statusData.status ?? 'UNKNOWN',
      totalAmount: statusData.total_amount ?? totalAmount.toFixed(2),
      transactionUuid: statusData.transaction_uuid ?? transactionUuid,
      refId: statusData.ref_id ?? null,
    })
  } catch (error) {
    response.status(502).json({
      message: error instanceof Error ? error.message : 'Unable to check eSewa transaction status.',
    })
  }
})

const stripeRequest = async (endpoint, { method = 'GET', params } = {}) => {
  if (!stripeSecretKey) {
    const error = new Error('STRIPE_SECRET_KEY is missing in .env.local. Add a free Stripe test key (sk_test_...) from dashboard.stripe.com and restart the backend.')
    error.status = 400
    throw error
  }

  const options = {
    method,
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
    },
  }
  if (params) {
    options.headers['Content-Type'] = 'application/x-www-form-urlencoded'
    options.body = new URLSearchParams(params).toString()
  }

  const stripeResponse = await fetch(`https://api.stripe.com/v1${endpoint}`, options)
  const data = await stripeResponse.json().catch(() => ({}))
  if (!stripeResponse.ok) {
    const error = new Error(data?.error?.message || `Stripe request failed with HTTP ${stripeResponse.status}.`)
    error.status = stripeResponse.status >= 400 && stripeResponse.status < 500 ? 400 : 502
    throw error
  }
  return data
}

app.get('/api/stripe/health', (_request, response) => {
  response.json({
    ok: true,
    configured: Boolean(stripeSecretKey),
    mode: stripeSecretKey.startsWith('sk_live_') ? 'live' : 'test',
  })
})

app.post('/api/stripe/create-checkout-session', async (request, response) => {
  try {
    if (!stripeSecretKey) {
      response.status(400).json({
        message: 'STRIPE_SECRET_KEY is missing in .env.local. Add a free Stripe test key (sk_test_...) from dashboard.stripe.com/test/apikeys and restart npm run dev.',
      })
      return
    }

    const payload = request.body ?? {}
    const eventId = typeof payload.eventId === 'string' ? payload.eventId.trim() : ''
    let amountNpr = Number(payload.amount)
    let purpose = String(payload.purpose || 'BIM Club donation').trim().slice(0, 120)
    const donorName = String(payload.donorName || 'BIM Club member').trim().slice(0, 120)
    let transactionUuid = `STRIPE-${crypto.randomUUID()}`
    let memberId = ''

    if (eventId) {
      const user = await getAuthenticatedUser(request)
      memberId = user.id

      await supabaseAdmin
        .from('event_payment_intents')
        .delete()
        .eq('event_id', eventId)
        .eq('member_id', user.id)
        .is('completed_at', null)

      const { data: expectedAmount, error: intentError } = await supabaseAdmin.rpc('create_event_payment_intent', {
        target_event_id: eventId,
        target_member_id: user.id,
        target_transaction_uuid: transactionUuid,
      })
      if (intentError) throw intentError
      amountNpr = Number(expectedAmount)
    }

    if (!Number.isFinite(amountNpr) || amountNpr <= 0) {
      response.status(400).json({ message: 'A positive NPR amount is required for Stripe Checkout.' })
      return
    }

    const unitAmount = Math.round(amountNpr * 100)
    const defaultSuccessUrl = eventId
      ? `${appBaseUrl}/?stripe_event_payment=success&event_id=${encodeURIComponent(eventId)}&session_id={CHECKOUT_SESSION_ID}`
      : `${appBaseUrl}/?stripe_donation=success&session_id={CHECKOUT_SESSION_ID}`
    const defaultCancelUrl = eventId
      ? `${appBaseUrl}/?stripe_event_payment=cancelled&event_id=${encodeURIComponent(eventId)}`
      : `${appBaseUrl}/?stripe_donation=cancelled`

    const session = await stripeRequest('/checkout/sessions', {
      method: 'POST',
      params: {
        mode: 'payment',
        success_url: payload.successUrl ? String(payload.successUrl) : defaultSuccessUrl,
        cancel_url: payload.cancelUrl ? String(payload.cancelUrl) : defaultCancelUrl,
        'line_items[0][quantity]': '1',
        'line_items[0][price_data][currency]': 'npr',
        'line_items[0][price_data][unit_amount]': String(unitAmount),
        'line_items[0][price_data][product_data][name]': purpose,
        'line_items[0][price_data][product_data][description]': eventId
          ? `Paid event registration for ${donorName}`
          : `Donation by ${donorName}`,
        'metadata[type]': eventId ? 'event' : 'donation',
        'metadata[transaction_uuid]': transactionUuid,
        'metadata[donor_name]': donorName,
        'metadata[purpose]': purpose,
        ...(eventId ? { 'metadata[event_id]': eventId } : {}),
        ...(memberId ? { 'metadata[member_id]': memberId } : {}),
      },
    })

    response.json({
      sessionId: session.id,
      url: session.url,
    })
  } catch (error) {
    console.error('Stripe create checkout error:', error)
    response.status(error?.status ?? 400).json({
      message: error instanceof Error ? error.message : 'Unable to start Stripe Checkout.',
    })
  }
})

app.post('/api/stripe/complete-event-payment', async (request, response) => {
  try {
    const user = await getAuthenticatedUser(request)
    const sessionId = typeof request.body?.sessionId === 'string' ? request.body.sessionId.trim() : ''
    if (!sessionId) {
      response.status(400).json({ message: 'Missing Stripe Checkout session ID.' })
      return
    }

    const session = await stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`)
    if (session.payment_status !== 'paid') {
      response.status(400).json({ message: `Stripe payment status is "${session.payment_status}", not paid.` })
      return
    }

    const metadata = session.metadata ?? {}
    const eventId = String(metadata.event_id ?? '')
    const memberId = String(metadata.member_id ?? '')
    const transactionUuid = String(metadata.transaction_uuid ?? '')
    if (!eventId || !transactionUuid || memberId !== user.id) {
      response.status(400).json({ message: 'This Stripe payment session does not match your event registration.' })
      return
    }

    const paidAmount = Number(session.amount_total ?? 0) / 100
    const { error: registrationError } = await completeEventRegistrationWithFallback({
      transactionUuid,
      memberId: user.id,
      paidAmount,
      paymentMethod: 'Stripe',
    })
    if (registrationError) throw registrationError

    response.json({
      eventId,
      transactionUuid,
      paidAmount,
      paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
    })
  } catch (error) {
    console.error('Stripe complete event payment error:', error)
    response.status(error?.status ?? 400).json({
      message: error instanceof Error ? error.message : 'Unable to confirm the Stripe event payment.',
    })
  }
})

app.get('/api/stripe/session/:sessionId', async (request, response) => {
  try {
    const sessionId = String(request.params.sessionId ?? '').trim()
    if (!sessionId) {
      response.status(400).json({ message: 'Missing Stripe session ID.' })
      return
    }
    const session = await stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent.latest_charge`)
    const charge = session?.payment_intent?.latest_charge
    response.json({
      sessionId: session.id,
      status: session.status,
      paymentStatus: session.payment_status,
      amount: Number(session.amount_total ?? 0) / 100,
      currency: String(session.currency ?? 'npr').toUpperCase(),
      paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
      receiptUrl: typeof charge === 'object' && charge ? charge.receipt_url ?? null : null,
      metadata: session.metadata ?? {},
    })
  } catch (error) {
    response.status(error?.status ?? 400).json({
      message: error instanceof Error ? error.message : 'Unable to fetch Stripe session details.',
    })
  }
})

app.post('/api/stripe/refund', async (request, response) => {
  try {
    await getAuthenticatedAdmin(request)
    const paymentIntentId = typeof request.body?.paymentIntentId === 'string' ? request.body.paymentIntentId.trim() : ''
    const amountNpr = request.body?.amount != null ? Number(request.body.amount) : undefined
    const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''

    if (!paymentIntentId) {
      response.status(400).json({ message: 'paymentIntentId is required to issue a refund.' })
      return
    }

    const params = { payment_intent: paymentIntentId }
    if (amountNpr != null && Number.isFinite(amountNpr) && amountNpr > 0) {
      params.amount = String(Math.round(amountNpr * 100))
    }
    if (['duplicate', 'fraudulent', 'requested_by_customer'].includes(reason)) {
      params.reason = reason
    }

    const refund = await stripeRequest('/refunds', { method: 'POST', params })
    response.json({
      ok: true,
      refundId: refund.id,
      status: refund.status,
      amount: Number(refund.amount ?? 0) / 100,
      currency: String(refund.currency ?? 'npr').toUpperCase(),
    })
  } catch (error) {
    console.error('Stripe refund error:', error)
    response.status(error?.status ?? 400).json({
      message: error instanceof Error ? error.message : 'Unable to process Stripe refund.',
    })
  }
})

app.post('/api/stripe/verify-donation-session', async (request, response) => {
  try {
    const sessionId = typeof request.body?.sessionId === 'string' ? request.body.sessionId.trim() : ''
    if (!sessionId) {
      response.status(400).json({ message: 'Missing Stripe Checkout session ID.' })
      return
    }

    const session = await stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`)
    const paid = session.payment_status === 'paid'
    const metadata = session.metadata ?? {}
    response.json({
      paid,
      sessionId: session.id,
      amount: Number(session.amount_total ?? 0) / 100,
      purpose: String(metadata.purpose ?? 'Club donation'),
      donorName: String(metadata.donor_name ?? 'BIM Club supporter'),
    })
  } catch (error) {
    response.status(error?.status ?? 400).json({
      message: error instanceof Error ? error.message : 'Unable to verify Stripe donation session.',
    })
  }
})

app.listen(port, () => {
  console.log(`Payment backend listening on http://localhost:${port} (eSewa: ${esewaEnvDefault}, configured: ${Boolean(merchantCode && merchantSecret)}, Stripe: ${Boolean(stripeSecretKey)}, Webhook: ${Boolean(stripeWebhookSecret)})`)
})
