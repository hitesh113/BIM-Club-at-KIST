import { useState } from 'react'
import {
  ArrowLeft,
  Check,
  CreditCard,
  ExternalLink,
  Wallet,
  X,
} from 'lucide-react'
import { hasEsewaConfig, submitEsewaPayment } from '../lib/esewa'
import { startStripeCheckout } from '../lib/stripe'
import type { Donation, Role } from '../types'

type CheckoutStep = 'details' | 'payment'
type PaymentMethodId = 'stripe' | 'esewa-sandbox'

type DonationCheckoutModalProps = {
  onClose: () => void
  onSave?: (donation: Omit<Donation, 'id' | 'date' | 'status'>) => Promise<void>
  role: Role
  memberName: string
  mode?: 'donation' | 'event'
  lockedAmount?: number
  lockedPurpose?: string
  heading?: string
  eyebrow?: string
  onEsewaRedirect?: () => Promise<void>
  onStripeRedirect?: () => Promise<void>
}

const presetAmounts = [100, 250, 500, 1000, 2500]
const purposePresets = [
  'Club Workshop Fund',
  'Student Projects',
  'Hackathon Prize Pool',
  'Equipment & Hosting',
]

const createId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`

const formatNpr = (value: number) =>
  `NPR ${Number(value || 0).toLocaleString('en-NP', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function DonationCheckoutModal({
  onClose,
  role,
  memberName,
  mode = 'donation',
  lockedAmount,
  lockedPurpose,
  heading,
  eyebrow,
  onEsewaRedirect,
  onStripeRedirect,
}: DonationCheckoutModalProps) {
  const isEventMode = mode === 'event'
  const [step, setStep] = useState<CheckoutStep>('details')
  const [name, setName] = useState(role === 'Participant' || isEventMode ? memberName : '')
  const [purpose, setPurpose] = useState(lockedPurpose ?? 'Club Workshop Fund')
  const [amount, setAmount] = useState(lockedAmount != null ? String(lockedAmount) : '500')
  const [method, setMethod] = useState<PaymentMethodId>('stripe')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const numericAmount = lockedAmount != null && isEventMode ? lockedAmount : Number(amount)
  const effectiveName = (role === 'Participant' || isEventMode ? memberName : name).trim()
  const effectivePurpose = (lockedPurpose != null && isEventMode ? lockedPurpose : purpose).trim()
  const isFormReady =
    Boolean(effectiveName) &&
    Boolean(effectivePurpose) &&
    Number.isFinite(numericAmount) &&
    numericAmount > 0

  const goToPayment = () => {
    if (!isFormReady) {
      setError('Enter a valid contributor name, purpose, and positive amount.')
      return
    }
    setError('')
    setStep('payment')
  }

  const launchStripeCheckout = async () => {
    try {
      setBusy(true)
      setError('')
      if (!isFormReady) {
        setError('Enter the contributor, purpose, and amount before opening Stripe.')
        return
      }
      if (onStripeRedirect) {
        await onStripeRedirect()
        return
      }
      await startStripeCheckout({
        amount: numericAmount,
        purpose: effectivePurpose,
        donorName: effectiveName,
      })
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : 'Unable to start Stripe Checkout.')
    } finally {
      setBusy(false)
    }
  }

  const launchEsewaSandbox = async () => {
    try {
      setBusy(true)
      setError('')
      if (!isFormReady) {
        setError('Enter the contributor, purpose, and amount before opening eSewa.')
        return
      }
      if (onEsewaRedirect) {
        await onEsewaRedirect()
        return
      }
      if (!hasEsewaConfig) {
        setError('eSewa sandbox is not configured in .env.local. Choose Stripe Checkout instead.')
        return
      }
      await submitEsewaPayment({
        amount: numericAmount,
        purpose: effectivePurpose,
        donorName: effectiveName,
        merchantCode: import.meta.env.VITE_ESEWA_MERCHANT_CODE,
        productCode: import.meta.env.VITE_ESEWA_PRODUCT_CODE,
        successUrl: import.meta.env.VITE_ESEWA_SUCCESS_URL,
        failureUrl: import.meta.env.VITE_ESEWA_FAILURE_URL,
        transactionId: createId('BIM'),
      })
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : 'Unable to start eSewa sandbox.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal checkout-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="donation-checkout-title"
      >
        <div className="modal-heading checkout-modal-heading">
          <div>
            <span className="eyebrow checkout-eyebrow">
              {eyebrow ?? 'SECURE CHECKOUT'}
            </span>
            <h2 id="donation-checkout-title">
              {heading ?? (role === 'Participant' ? 'Make a contribution' : 'Make a donation')}
            </h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close"
            disabled={busy}
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>

        <div className="checkout-stepper" aria-label="Checkout progress">
          <span className="active">1. Details</span>
          <span className="checkout-step-line" />
          <span className={step === 'payment' ? 'active' : ''}>2. Payment</span>
        </div>

        <div className="modal-body checkout-body">
          {step === 'details' && (
            <>
              {isEventMode ? (
                <div className="checkout-order-summary">
                  <div>
                    <small>{effectivePurpose}</small>
                    <b>{effectiveName}</b>
                  </div>
                  <strong>{formatNpr(numericAmount)}</strong>
                </div>
              ) : (
                <>
                  {role !== 'Participant' && (
                    <label className="form-label">
                      Contributor name
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Name or organization"
                      />
                    </label>
                  )}

                  <div className="form-label">
                    <span>Donation amount (NPR)</span>
                    <div className="amount-chips">
                      {presetAmounts.map((preset) => (
                        <button
                          type="button"
                          key={preset}
                          className={`amount-chip ${Number(amount) === preset ? 'selected' : ''}`}
                          onClick={() => setAmount(String(preset))}
                        >
                          NPR {preset.toLocaleString()}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder="Enter custom amount"
                    />
                  </div>

                  <div className="form-label">
                    <span>Purpose</span>
                    <div className="purpose-chips">
                      {purposePresets.map((item) => (
                        <button
                          type="button"
                          key={item}
                          className={`purpose-chip ${purpose === item ? 'selected' : ''}`}
                          onClick={() => setPurpose(item)}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                    <input
                      value={purpose}
                      onChange={(event) => setPurpose(event.target.value)}
                      placeholder="Or type a custom purpose"
                    />
                  </div>
                </>
              )}

              <div className="form-label">
                <span>Choose payment method</span>
                <div className="method-grid">
                  <button
                    type="button"
                    className={`method-card ${method === 'stripe' ? 'selected' : ''}`}
                    onClick={() => setMethod('stripe')}
                  >
                    <CreditCard size={18} />
                    <div>
                      <b>Stripe Checkout (Card)</b>
                      <small>Visa / Mastercard · Global test mode</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`method-card ${method === 'esewa-sandbox' ? 'selected' : ''}`}
                    onClick={() => setMethod('esewa-sandbox')}
                  >
                    <Wallet size={18} />
                    <div>
                      <b>eSewa Sandbox</b>
                      <small>Nepal digital wallet redirect</small>
                    </div>
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 'payment' && (
            <div className="checkout-payment-panel">
              <div className="checkout-order-summary">
                <div>
                  <small>{effectivePurpose}</small>
                  <b>{effectiveName}</b>
                </div>
                <strong>{formatNpr(numericAmount)}</strong>
              </div>

              {method === 'stripe' && (
                <div className="esewa-fallback-box">
                  <CreditCard size={28} />
                  <b>Stripe Hosted Checkout (Test Mode)</b>
                  <p>
                    Redirects to Stripe&apos;s secure payment page where you can pay in NPR with test card <code>4242 4242 4242 4242</code> (any future date &amp; CVV).
                  </p>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={() => void launchStripeCheckout()}
                  >
                    {busy ? 'Opening Stripe…' : `Pay ${formatNpr(numericAmount)} with Stripe`} <ExternalLink size={14} />
                  </button>
                </div>
              )}

              {method === 'esewa-sandbox' && (
                <div className="esewa-fallback-box">
                  <Wallet size={28} />
                  <b>eSewa Sandbox Redirect</b>
                  <p>
                    Redirects to <code>rc-epay.esewa.com.np</code> to complete your payment with your eSewa sandbox account.
                  </p>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={() => void launchEsewaSandbox()}
                  >
                    {busy ? 'Opening eSewa…' : 'Continue to eSewa Sandbox'} <ExternalLink size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {error && <div className="event-data-error" role="alert">{error}</div>}
        </div>

        <div className="modal-footer checkout-footer">
          {step === 'details' && (
            <>
              <button className="button button-quiet" onClick={onClose}>Cancel</button>
              <button
                className="button button-primary"
                disabled={!isFormReady}
                onClick={goToPayment}
              >
                Continue to payment <Check size={15} />
              </button>
            </>
          )}

          {step === 'payment' && (
            <>
              <button className="button button-quiet" disabled={busy} onClick={() => setStep('details')}>
                <ArrowLeft size={14} /> Back
              </button>
              <button className="button button-quiet" disabled={busy} onClick={onClose}>Cancel</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
