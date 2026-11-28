import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';

const api = `${process.env.MENO_TEST_API_ORIGIN ?? 'http://127.0.0.1:4318'}/api/v1`;
const webOrigin = process.env.MENO_TEST_WEB_ORIGIN ?? 'http://localhost:4173';

test('signed test webhook credits an account once and checkout stays disabled without Stripe credentials', async ({ request }) => {
  test.skip(process.env.MENO_NEXT_INTEGRATION !== '1', 'Requires the local integration stack');
  const secret = process.env.MENO_TEST_WEBHOOK_SECRET!;
  const registration = await request.post(`${api}/auth/register`, {
    data: { email: `payment-${randomUUID()}@test.local`, password: randomUUID() },
  });
  expect(registration.ok()).toBeTruthy();
  const tokens = await registration.json();
  const headers = { Authorization: `Bearer ${tokens.access_token}` };
  const me = () => request.get(`${api}/me`, { headers }).then(response => response.json());
  const customer = await me();
  const initialBalance = customer.balance.available;
  const emptyUsage = await request.get(`${api}/me/usage?days=7`, { headers });
  expect(emptyUsage.ok()).toBeTruthy();
  expect((await emptyUsage.json()).activity).toHaveLength(7);
  expect((await request.get(`${api}/me/usage?days=6`, { headers })).status()).toBe(400);
  expect((await request.get(`${api}/me/usage?days=30`)).status()).toBe(401);
  const packs = await request.get(`${api}/packs`);
  expect((await packs.json()).checkout_enabled).toBe(false);
  const disabledCheckout = await request.post(`${api}/purchases`, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data: { pack_id: 'starter' },
  });
  expect(disabledCheckout.status()).toBe(503);

  const checkout = `cs_test_${randomUUID().replaceAll('-', '')}`;
  execFileSync('docker', [
    'exec', process.env.MENO_TEST_DB_CONTAINER!, 'psql', '-v', 'ON_ERROR_STOP=1',
    '-U', 'postgres', '-d', process.env.MENO_TEST_DB_NAME!, '-c',
    `INSERT INTO purchases(id,user_id,idempotency_key,amount_cents,credits,checkout_id)
      VALUES('${randomUUID()}','${customer.id}','${randomUUID()}',1500,500,'${checkout}')`,
  ], { stdio: 'ignore' });

  const event = {
    id: `evt_${randomUUID()}`,
    type: 'checkout.session.completed',
    livemode: false,
    data: { object: { id: checkout, payment_status: 'paid', amount_total: 1500, currency: 'usd' } },
  };
  function send(value: unknown, key = secret, offset = 0) {
    const data = JSON.stringify(value);
    const timestamp = Math.floor(Date.now() / 1000) + offset;
    const signature = createHmac('sha256', key).update(`${timestamp}.${data}`).digest('hex');
    return request.post(`${api}/stripe/webhook`, {
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${timestamp},v1=${signature}` },
      data,
    });
  }

  expect((await send(event, 'wrong-key')).status()).toBe(400);
  expect((await send(event, secret, -301)).status()).toBe(400);
  expect((await send({ ...event, livemode: true })).status()).toBe(400);
  expect((await send({ ...event, data: { object: { ...event.data.object, payment_status: 'unpaid' } } })).ok()).toBeTruthy();
  expect((await send({ ...event, data: { object: { ...event.data.object, amount_total: 1499 } } })).ok()).toBeFalsy();
  expect((await send({ ...event, data: { object: { ...event.data.object, currency: 'eur' } } })).ok()).toBeFalsy();
  expect((await me()).balance.available).toBe(initialBalance);

  const responses = await Promise.all([
    send(event), send(event), send({ ...event, id: `evt_${randomUUID()}`, type: 'checkout.session.async_payment_succeeded' }),
  ]);
  expect(responses.every(response => response.ok())).toBeTruthy();
  const paid = await me();
  expect(paid.balance.available).toBe(initialBalance + 500);
  expect(paid.license.active).toBe(true);
  const usage = await (await request.get(`${api}/me/usage?days=30`, { headers })).json();
  expect(usage.activity.reduce((total:number, day:{purchased:number}) => total + day.purchased, 0)).toBe(500);
});

test('checkout return routes show the appropriate result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  for (const [path, heading] of [['success', 'Checkout submitted.'], ['cancel', 'Checkout cancelled.']]) {
    await page.goto(`${webOrigin}/billing/${path}`);
    const title = page.getByRole('heading', { name: heading });
    await expect(title).toBeVisible();
    await expect(title).toHaveCSS('color', 'rgb(243, 247, 255)');
    await expect(page.getByRole('link', { name: 'Back to Meno' })).toHaveAttribute('href', '/?credits=1');
  }
});

test('credit picker preserves the retry key and opens checkout after a transient failure', async ({ page, context }) => {
  const purchaseKeys: string[] = [];
  await page.route('**/api/v1/packs', route => route.fulfill({ json: {
    checkout_enabled: true,
    standard_credits_per_minute: 120,
    fast_credits_per_minute: 240,
    packs: [{ id: 'starter', name: 'Starter', amount_cents: 1575, credits: 500 }],
  } }));
  await page.route('**/api/v1/auth/register', route => route.fulfill({ json: {
    access_token: 'fixture-access', refresh_token: 'fixture-refresh',
  } }));
  await page.route('**/api/v1/me', route => route.fulfill({ json: {
    id: 'fixture-purchaser', email: 'buyer@test.local', balance: { available: 0 },
  } }));
  await page.route('**/api/v1/purchases', route => {
    const request = route.request();
    purchaseKeys.push(request.headers()['idempotency-key']);
    expect(request.postDataJSON()).toEqual({ pack_id: 'starter' });
    return purchaseKeys.length === 1
      ? route.fulfill({ status: 503, json: { error: 'Try checkout again.' } })
      : route.fulfill({ json: { url: 'https://checkout.stripe.com/c/pay/cs_test_fixture' } });
  });
  await context.route('https://checkout.stripe.com/**', route => route.fulfill({ body: 'Simulated Stripe checkout' }));

  await page.goto(`${webOrigin}/?credits=1`);
  await expect(page.getByRole('button', { name: /Starter/ })).toContainText('$15.75');
  await page.getByRole('button', { name: 'Create an account to buy credits' }).click();
  await page.getByLabel('Email address').fill('buyer@test.local');
  await page.getByLabel('Password', { exact: true }).fill('local-fixture-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  const checkout = () => page.getByRole('button', { name: 'Continue to secure checkout' });
  await checkout().click();
  await expect(page.getByText('Try checkout again.',{exact:true})).toBeVisible();
  await page.getByRole('button', { name: 'Close credits' }).click();
  await page.getByRole('button', { name: 'Explore credits', exact: true }).click();
  await page.getByRole('button', { name: 'Review selected pack' }).click();
  await page.getByRole('button', { name: 'Checkout', exact: true }).click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open Stripe checkout' }).click();
  await expect((await popup).getByText('Simulated Stripe checkout')).toBeVisible();
  await expect(page.getByText('Payment complete', { exact: true })).toHaveCount(0);
  expect(purchaseKeys).toHaveLength(2);
  expect(purchaseKeys[0]).toBeTruthy();
  expect(purchaseKeys[1]).toBe(purchaseKeys[0]);
});
