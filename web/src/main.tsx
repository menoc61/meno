import React from 'react';
import {createRoot} from 'react-dom/client';
import {AccountProvider} from './account';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import './style.css';

const App = React.lazy(() => import('./App'));
const BillingReturn = React.lazy(() => import('./BillingReturn'));
const billing = location.pathname.replace(/\/$/, '');
const isBillingReturn = billing === '/billing/success' || billing === '/billing/cancel' || billing === '/billing/notchpay';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense fallback={<div className="panel-loading" role="status">Opening Meno…</div>}>
      {isBillingReturn
        ? <BillingReturn cancelled={billing === '/billing/cancel'} notchpay={billing === '/billing/notchpay'}/>
        : <AccountProvider><App/></AccountProvider>}
    </React.Suspense>
  </React.StrictMode>,
);
