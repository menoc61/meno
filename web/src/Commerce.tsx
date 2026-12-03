import { toast } from 'sonner';
import AICheckout from './components/kokonutui/ai-checkout';
import CartButton from './components/kokonutui/cart-button';
import StudioDialog from './StudioDialog';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, Eye, EyeOff, ExternalLink, Loader2, LockKeyhole, RefreshCw, ShieldCheck, Wallet, X, Zap, Monitor, LogOut } from 'lucide-react';
import { api, useAccount } from './account';
import { command, desktop } from './realtime';
import CreditUsageChart from './CreditUsageChart';
import AccountActivity from './AccountActivity';
export const previewPacks = [{ id: 'starter', name: 'Starter', amount_cents: 1500, amount_xaf: null as number | null, credits: 500 }, { id: 'creator', name: 'Creator', amount_cents: 3900, amount_xaf: null as number | null, credits: 1500 }, { id: 'studio', name: 'Studio', amount_cents: 9900, amount_xaf: null as number | null, credits: 4000 }];
import { AuthForm } from './components/AuthForm';
export { AuthForm };
export { AccountModal } from './components/AccountModal';
type CreditPack = (typeof previewPacks)[number];
type PackOffer = {
  packs: CreditPack[];
  checkout_enabled: boolean;
  notchpay_checkout_enabled: boolean;
  standard_credits_per_minute: number;
  fast_credits_per_minute: number;
};

const previewOffer: PackOffer = {
  packs: previewPacks,
  checkout_enabled: false,
  notchpay_checkout_enabled: false,
  standard_credits_per_minute: 120,
  fast_credits_per_minute: 240,
};

const retryKeys = new Map<string, string>();
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const francs = new Intl.NumberFormat('fr-CM', { maximumFractionDigits: 0 });

export function CreditsModal({ close }: { close: () => void }) {
  const { profile, reload } = useAccount();
  const [offer, setOffer] = useState(previewOffer);
  const [selected, setSelected] = useState('creator');
  const [currency, setCurrency] = useState<'usd' | 'xaf'>('usd');
  const [auth, setAuth] = useState(false);
  const [review, setReview] = useState<'cart' | 'checkout'>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [quote, setQuote] = useState(true);
  const submitting = useRef(false);
  const pack = offer.packs.find(item => item.id === selected) ?? offer.packs[0];

  useEffect(() => {
    let mounted = true;
    api<PackOffer>('/api/v1/packs').then(value => {
      if (mounted) {
        setOffer(value);
        setQuote(false);
      }
    }).catch(() => { });
    return () => { mounted = false; };
  }, []);

  async function checkout(reportInReview = false) {
    if (!profile) {
      setAuth(true);
      return;
    }
    const checkoutEnabled = currency === 'usd' ? offer.checkout_enabled : offer.notchpay_checkout_enabled;
    if (!pack || !checkoutEnabled || submitting.current) {
      if (reportInReview) throw new Error('Checkout is unavailable for this currency.');
      return;
    }

    const popup = desktop ? null : window.open('about:blank', '_blank');
    if (!desktop && !popup) {
      if (reportInReview) throw new Error('Allow pop-ups to open secure checkout.');
      setNotice('Allow pop-ups to open secure checkout.');
      return;
    }
    if (popup) {
      popup.opener = null;
      popup.document.title = 'Opening secure checkout';
      popup.document.body.textContent = 'Opening secure checkout…';
    }

    submitting.current = true;
    setBusy(true);
    setNotice('');
    const attempt = `${profile.id}:${pack.id}:${currency}`;
    const key = retryKeys.get(attempt) ?? crypto.randomUUID();
    retryKeys.set(attempt, key);
    try {
      const result = await api<{ url: string }>(currency === 'usd' ? '/api/v1/purchases' : '/api/v1/notchpay/purchases', 'POST', { pack_id: pack.id }, key);
      const url = new URL(result.url);
      const expectedOrigin = currency === 'usd' ? 'https://checkout.stripe.com' : 'https://pay.notchpay.co';
      if (url.origin !== expectedOrigin || url.username || url.password) {
        throw new Error('Received an unexpected checkout address.');
      }
      if (desktop) await command('open_checkout', { url: result.url });
      else if (popup && !popup.closed) popup.location.replace(result.url);
      else throw new Error('The checkout window was closed. Select checkout again to reopen it.');
      retryKeys.delete(attempt);
      setNotice('Checkout opened. Return here after paying and refresh your balance.');
    } catch (error) {
      popup?.close();
      if (reportInReview) throw error;
      setNotice(error instanceof Error ? error.message : 'Checkout is temporarily unavailable.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const needsAccount = auth && !profile;
  const standard = offer.standard_credits_per_minute;
  const fast = offer.fast_credits_per_minute;
  return (
    <StudioDialog className="credits-modal" close={close} busy={busy}
      label={needsAccount ? 'Create your Meno account' : undefined}
      labelledBy={needsAccount ? undefined : 'credits-title'}>
      <button className="modal-close" aria-label="Close credits" onClick={close} disabled={busy}><X size={19} /></button>
      {needsAccount ? <>
        <button className="back-link" onClick={() => setAuth(false)}><ChevronLeft size={13} />Back to credits</button>
        <AuthForm initialRegister onDone={() => setAuth(false)} />
      </> : <>
        <div className="eyebrow">MORE ROOM TO CREATE</div>
        <h2 id="credits-title">A little credit. A lot of possibility.</h2>
        <p>Credits cover configured MenoSwap usage. Your balance and current processing rates are shown here.</p>
        <div className="wallet-summary">
          <span><Wallet size={15} />{profile
            ? `${profile.balance.available.toLocaleString()} credits available`
            : 'Sign in to see your balance'}</span>
          {profile && <button aria-label="Refresh credit balance" onClick={() => {
            reload().then(() => setNotice('Balance refreshed.'))
              .catch(() => setNotice('Could not refresh your balance. Try signing in again.'));
          }}><RefreshCw size={14} /></button>}
        </div>
        <div className="currency-switch" role="group" aria-label="Payment currency">
          <button type="button" aria-pressed={currency === 'usd'} onClick={() => { setCurrency('usd'); setReview(undefined) }}>USD · Card checkout</button>
          <button type="button" aria-pressed={currency === 'xaf'} onClick={() => { setCurrency('xaf'); setReview(undefined) }}>XAF · Local payment</button>
        </div>
        {profile && <><CreditUsageChart /><AccountActivity /></>}
        <div className="pack-grid" role="group" aria-label="Credit packs">
          {offer.packs.map(item => {
            const active = item.id === pack?.id;
            return (
              <button key={item.id} className={active ? 'pack pack-selected' : 'pack'}
                aria-pressed={active} disabled={busy} onClick={() => { setSelected(item.id); setReview(undefined); }}>
                {item.id === 'creator' && <span className="pack-popular">FOR EVERYDAY CREATORS</span>}
                <span className="pack-name">{item.name}</span>
                <strong>{currency === 'usd' ? dollars.format(item.amount_cents / 100) : item.amount_xaf ? `${francs.format(item.amount_xaf)} FCFA` : 'Not priced yet'}<small>{currency.toUpperCase()}</small></strong>
                <b>{item.credits.toLocaleString()} credits</b>
                <span>About {Math.floor(item.credits / standard)} min standard</span>
                <span className="pack-radio" aria-hidden="true">{active && <Check size={12} />}</span>
              </button>
            );
          })}
        </div>
        <div className="credit-explainer">
          <span><Zap size={15} /><strong>Standard</strong><b>{standard} credits/min</b></span>
          <span><Zap size={15} /><strong>Fast mode</strong><b>{fast} credits/min</b></span>
        </div>
        <ul className="plan-features">
          <li><Check size={13} />Studio licence for 2 devices included</li>
          <li><Check size={13} />No automatic renewal</li>
          <li><Check size={13} />Show the rate before every session</li>
        </ul>
        <button className="button start full checkout-button" onClick={() => void checkout()}
          disabled={busy || (!!profile && (!(currency === 'usd' ? offer.checkout_enabled : offer.notchpay_checkout_enabled) || (currency === 'xaf' && !pack?.amount_xaf) || !pack))}>
          {busy ? <><Loader2 size={16} className="spin" />Opening checkout…</> : <>
            {profile
              ? (currency === 'usd' ? offer.checkout_enabled : offer.notchpay_checkout_enabled) ? 'Continue to secure checkout' : 'Checkout unavailable'
              : 'Create an account to buy credits'}<ExternalLink size={14} />
          </>}
        </button>
        {pack && profile && currency === 'usd' && offer.checkout_enabled && <div className="pack-review">
          {!review && <button className="button secondary" type="button" onClick={() => setReview('cart')}>Review selected pack</button>}
          {review === 'cart' && <CartButton key={pack.id} className="meno-cart"
            items={[{
              id: pack.id, name: pack.name, price: pack.amount_cents / 100,
              detail: `${pack.credits} credits`, icon: Wallet, tint: 'bg-blue-100 text-blue-800', max: 1
            }]}
            defaultQuantities={{ [pack.id]: 1 }} onCheckout={() => setReview('checkout')} />}
          {review === 'checkout' && <AICheckout key={pack.id} className="meno-checkout-review"
            checkout={{
              merchant: 'Meno credits', currency: 'USD', delivery: 'Test checkout', taxRate: 0,
              item: {
                title: pack.name, subtitle: `${pack.credits} credits`, unitPrice: pack.amount_cents,
                quantity: 1, maxQuantity: 1, icon: <Wallet aria-hidden />
              }
            }}
            onOpenCheckout={() => checkout(true)} />}
        </div>}
        <div className="checkout-caption"><LockKeyhole size={12} />{currency === 'xaf' && offer.notchpay_checkout_enabled
          ? 'Notch Pay sandbox · XAF local payment'
          : offer.checkout_enabled
            ? 'Stripe test checkout · no real charges'
            : 'Preview pricing · payments are not available yet'}</div>
        {quote && <small className="quote-note">Indicative packs. The payment service will confirm current pricing before checkout.</small>}
        {notice && <div className="message" role="status">{notice}</div>}
        <p className="billing-footnote">Minutes are estimates. Credit reconciliation with live cloud video is pending.</p>
      </>}
    </StudioDialog>
  );
}
