import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, ShieldCheck, X } from 'lucide-react';
import { api } from './account';

export default function BillingReturn({ cancelled, notchpay = false }: { cancelled: boolean; notchpay?: boolean }) {
  const [status, setStatus] = useState<'checking'|'complete'|'pending'|'failed'>('checking');
  useEffect(() => {
    if (!notchpay) return;
    const reference = new URLSearchParams(location.search).get('reference');
    if (!reference) { setStatus('failed'); return; }
    api<{status:string}>('/api/v1/notchpay/verify','POST',{reference})
      .then(result => setStatus(result.status === 'complete' ? 'complete' : ['failed','canceled','expired'].includes(result.status) ? 'failed' : 'pending'))
      .catch(() => setStatus('pending'));
  }, [notchpay]);
  const heading = notchpay
    ? status === 'checking' ? 'Checking your payment…' : status === 'complete' ? 'Payment confirmed.' : status === 'failed' ? 'Payment not completed.' : 'Payment is processing.'
    : cancelled ? 'Checkout cancelled.' : 'Checkout submitted.';
  return <main className="billing-return">
    <section aria-labelledby="billing-return-title">
      <div className="billing-return-icon">{notchpay&&status==='checking'?<Loader2 className="spin" aria-hidden="true"/>:notchpay&&status==='failed'?<X aria-hidden="true"/>:cancelled?<X aria-hidden="true"/>:<ShieldCheck aria-hidden="true"/>}</div>
      <span className="eyebrow">{notchpay ? 'Notch Pay · XAF' : 'Stripe test checkout'}</span>
      <h1 id="billing-return-title">{heading}</h1>
      <p>{notchpay
        ? status === 'complete' ? 'Your credits have been added. Sign in to Meno to see your updated balance.' : status === 'failed' ? 'No credits were added. Return to Meno to try another payment method.' : 'The provider has not confirmed the final status yet. Reopen Meno and refresh your balance in a moment.'
        : cancelled
        ? 'Return to your studio to select a credit pack whenever you are ready.'
        : 'Credits appear after Meno receives confirmation from Stripe. Return to your original studio tab and refresh your balance.'}</p>
      <a className="button secondary" href="/?credits=1"><ArrowLeft size={16} aria-hidden="true"/> Back to Meno</a>
    </section>
  </main>;
}
