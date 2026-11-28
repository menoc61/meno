import {test,expect,type APIRequestContext,type Page} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';

test.skip(process.env.MENO_NEXT_INTEGRATION!=='1','Requires Next admin, Rust API, PostgreSQL and Redis');
const apiOrigin=process.env.MENO_TEST_API_ORIGIN??'http://127.0.0.1:4318';
const api=`${apiOrigin}/api/v1`;
const adminOrigin=process.env.MENO_TEST_ADMIN_ORIGIN??'http://localhost:3001';
test.use({baseURL:adminOrigin,viewport:{width:1440,height:1000},colorScheme:'light'});

async function createAccount(request:APIRequestContext,admin:boolean){
  const email=`next-${randomUUID()}@test.local`,password=randomBytes(24).toString('hex');
  const response=await request.post(`${api}/auth/register`,{data:{email,password}});
  expect(response.ok()).toBeTruthy();
  const {access_token,refresh_token}=await response.json();
  if(admin)execFileSync('docker',['exec',process.env.MENO_TEST_DB_CONTAINER??'meno-postgres','psql','-U','postgres','-d',process.env.MENO_TEST_DB_NAME??'meno_runtime','-c',`UPDATE users SET role='admin' WHERE email='${email}'`],{stdio:'ignore'});
  const me=await request.get(`${api}/me`,{headers:{Authorization:`Bearer ${access_token}`}});
  const {id}=await me.json();
  return {id,email,password,access_token,refresh_token};
}
async function login(page:Page,account:{email:string;password:string}){
  await page.goto('/login');
  await page.getByLabel('Work email').fill(account.email);
  await page.getByLabel('Password',{exact:true}).fill(account.password);
  const response=page.waitForResponse(value=>value.url().endsWith('/api/auth/login')&&value.request().method()==='POST');
  await page.getByRole('button',{name:'Enter workspace'}).click();
  const result=await response;
  if(result.ok())await expect(page.getByRole('heading',{name:'A clear view of your business.'})).toBeVisible();
  else await expect(page.locator('[data-slot=alert]')).toContainText('Administrator access required');
}
async function save(page:Page,button:string,index?:number){
  const response=page.waitForResponse(r=>r.url().includes('/api/control/')&&['PUT','POST'].includes(r.request().method()));
  const locator=page.getByRole('button',{name:button,exact:true});
  await (index===undefined?locator:locator.nth(index)).click();
  expect((await response).status()).toBe(204);
}

test('anonymous and ordinary users cannot access admin services; CSRF is rejected',async({page,request})=>{
  expect((await request.get('/api/control/accounts')).status()).toBe(401);
  const crossSite=await request.post('/api/auth/login',{headers:{Origin:'https://foreign.invalid'},data:{email:'owner@example.com',password:'irrelevant'}});
  expect(crossSite.status()).toBe(403);
  await page.goto('/accounts');await expect(page).toHaveURL(/login/);
  await login(page,await createAccount(request,false));
  await expect(page.locator('[data-slot=alert]')).toContainText('Administrator access required');
  expect((await page.context().cookies()).some(c=>c.name==='meno_admin')).toBe(false);
});

test('Next admin secures sessions and persists keys, prices, prompts, credits, licences and suspensions',async({page,request,browser})=>{
  test.setTimeout(60000);
  const account=await createAccount(request,true),customer=await createAccount(request,false);
  const reason='Next admin adjustment '+customer.email;
  await login(page,account);
  await expect(page.getByRole('heading',{name:'A clear view of your business.'})).toBeVisible();
  const firstAccountPage=await page.request.get('/api/control/accounts?limit=1');expect(firstAccountPage.ok()).toBeTruthy();
  const firstAccountData=await firstAccountPage.json() as {accounts:{id:string}[];next_cursor:string|null};expect(firstAccountData.accounts).toHaveLength(1);expect(firstAccountData.next_cursor).toBeTruthy();
  const secondAccountPage=await page.request.get('/api/control/accounts?limit=1&cursor='+encodeURIComponent(firstAccountData.next_cursor!));expect(secondAccountPage.ok()).toBeTruthy();
  const secondAccountData=await secondAccountPage.json() as {accounts:{id:string}[];next_cursor:string|null};expect(secondAccountData.accounts).toHaveLength(1);expect(secondAccountData.accounts[0].id).not.toBe(firstAccountData.accounts[0].id);
  expect((await page.request.get('/api/control/accounts?limit=101')).status()).toBe(400);
  const searched=await page.request.get('/api/control/accounts?limit=25&q='+encodeURIComponent(customer.email));expect((await searched.json()).accounts.map((row:{email:string})=>row.email)).toEqual([customer.email]);
  expect((await (await page.request.get('/api/control/accounts?limit=25&q=%25')).json()).accounts).toEqual([]);
  await page.getByRole('link',{name:'Accounts & credits'}).click();await page.getByLabel('Search accounts').fill(customer.email);await page.getByRole('button',{name:'Search',exact:true}).click();await expect(page.getByRole('row',{name:new RegExp(customer.email)})).toBeVisible();await expect(page.getByRole('status')).toContainText('1 account on this page');
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Administrator sessions'})).toBeVisible();
  await expect(page.getByText('Current integration settings snapshot. No historical uptime is collected.')).toBeVisible();
  const sessionsResponse=await page.request.get('/api/auth/sessions');expect(sessionsResponse.ok()).toBeTruthy();
  const sessionRows=(await sessionsResponse.json()).sessions as {id:string;current:boolean}[];
  expect(sessionRows.some(row=>row.current)).toBe(true);
  expect(JSON.stringify(sessionRows)).not.toMatch(/access|refresh|meno_admin/i);
  const currentSession=sessionRows.find(row=>row.current)!;
  expect((await page.request.post('/api/auth/sessions',{headers:{Origin:adminOrigin},data:{action:'revoke',id:currentSession.id}})).status()).toBe(400);
  await expect(page.getByRole('figure',{name:'Credit activity for the past 30 days'})).toBeVisible();
  const secondContext=await browser.newContext({baseURL:adminOrigin}),secondPage=await secondContext.newPage();
  await login(secondPage,account);
  await expect(secondPage.getByRole('heading',{name:'A clear view of your business.'})).toBeVisible();
  await page.reload();
  const secondSessions=await (await secondPage.request.get('/api/auth/sessions')).json();
  const secondSession=secondSessions.sessions.find((row:{current:boolean})=>row.current);
  expect(secondSession).toBeTruthy();
  const revokeOther=page.locator(`[data-session="${secondSession.id}"]`).getByRole('button',{name:/Sign out/});
  await expect(revokeOther).toBeVisible();const revokeResponse=page.waitForResponse(response=>response.url().endsWith('/api/auth/sessions')&&response.request().method()==='POST');await revokeOther.click();expect((await revokeResponse).status()).toBe(200);
  expect((await secondPage.request.get('/api/control/accounts')).status()).toBe(401);
  await secondContext.close();
  const cookie=(await page.context().cookies()).find(c=>c.name==='meno_admin');
  expect(cookie?.httpOnly).toBe(true);expect(cookie?.sameSite).toBe('Strict');
  expect(await page.evaluate(()=>document.cookie)).not.toContain('meno_admin');
  expect(await page.evaluate(()=>localStorage.length)).toBe(0);
  await page.screenshot({path:test.info().outputPath('next-admin-overview.png'),fullPage:true});

  await page.getByRole('link',{name:'Integrations',exact:true}).click();
  await page.getByLabel('New provider API key').fill('development-next-fixture-not-a-real-key');
  await save(page,'Save encrypted key');
  await expect(page.getByLabel('New provider API key')).toHaveValue('');
  const integration=await (await page.request.get('/api/control/integrations')).json();
  expect(integration.video_provider_configured).toBe(true);
  expect(JSON.stringify(integration)).not.toContain('development-next-fixture');
  await page.screenshot({path:test.info().outputPath('next-admin-integrations.png'),fullPage:true});

  await page.getByRole('link',{name:'Pricing & packs',exact:true}).click();
  const price=page.getByLabel('Price in USD cents').first();
  await expect(price).toBeVisible();const initialPrice=await price.inputValue();
  await price.fill(String(Number(initialPrice)+1));
  await page.getByLabel('Reason for these changes').fill('Verify price persistence '+customer.email);
  await save(page,'Save credit pack',0);
  await page.reload();await expect(page.getByLabel('Price in USD cents').first()).toHaveValue(String(Number(initialPrice)+1));
  await page.getByLabel('Price in USD cents').first().fill(initialPrice);
  await page.getByLabel('Reason for these changes').fill('Restore test pricing '+customer.email);
  await save(page,'Save credit pack',0);

  await page.getByRole('link',{name:'Prompt library',exact:true}).click();
  const prompt=page.getByLabel('Character swap prompt');
  await expect(prompt).toBeVisible();const initialPrompt=await prompt.inputValue();
  const updatedPrompt=initialPrompt+' Match natural light.';
  await prompt.fill(updatedPrompt);
  await page.getByLabel('Reason for these changes').fill('Verify prompt persistence '+customer.email);
  const promptCard=page.locator('[data-slot=card]').filter({has:prompt});
  const promptSaved=page.waitForResponse(r=>r.url().includes('/api/control/templates/')&&r.request().method()==='PUT');
  await promptCard.getByRole('button',{name:'Save template'}).click();expect((await promptSaved).status()).toBe(204);
  await page.reload();await expect(page.getByLabel('Character swap prompt')).toHaveValue(updatedPrompt);
  await page.getByLabel('Character swap prompt').fill(initialPrompt);
  await page.getByLabel('Reason for these changes').fill('Restore test prompt '+customer.email);
  const restored=page.waitForResponse(r=>r.url().includes('/api/control/templates/')&&r.request().method()==='PUT');
  await page.locator('[data-slot=card]').filter({has:page.getByLabel('Character swap prompt')}).getByRole('button',{name:'Save template'}).click();expect((await restored).status()).toBe(204);

  await page.getByRole('link',{name:'Accounts & credits',exact:true}).click();
  await page.getByLabel('Search accounts').fill(customer.email);
  await page.getByRole('button',{name:`Manage ${customer.email}`}).click();
  await page.getByLabel('Reason for this change').fill(reason);await save(page,'Confirm change');
  await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.getByText('100',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:`Manage ${customer.email}`}).click();
  await page.getByLabel('Action',{exact:true}).selectOption('licence');
  await page.getByLabel('Studio licence active · 2 devices').check();
  await page.getByLabel('Reason for this change').fill('Grant test licence '+customer.email);await save(page,'Confirm change');
  await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.getByText('Studio',{exact:true})).toBeVisible();
  const customerHeaders={Authorization:`Bearer ${customer.access_token}`};
  const activation=await request.post(`${api}/licenses/activate`,{headers:customerHeaders,data:{device_id:randomUUID(),device_name:'Integration test device'}});
  expect(activation.status()).toBe(200);expect((await activation.json()).license).toMatch(/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/);
  await page.getByRole('button',{name:`Manage ${customer.email}`}).click();
  await page.getByLabel('Action',{exact:true}).selectOption('suspension');
  await page.getByLabel('Reason for this change').fill('Suspend test account '+customer.email);await save(page,'Confirm change');
  await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.getByText('Suspended',{exact:true})).toBeVisible();
  expect((await request.get(`${api}/balance`,{headers:customerHeaders})).status()).toBe(403);
  await page.getByRole('button',{name:`Manage ${customer.email}`}).click();
  await page.getByLabel('Action',{exact:true}).selectOption('suspension');
  await page.getByLabel('Reason for this change').fill('Restore test account '+customer.email);await save(page,'Confirm change');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect((await request.get(`${api}/balance`,{headers:customerHeaders})).status()).toBe(200);
  await page.getByRole('link',{name:'Audit log',exact:true}).click();await expect(page.getByText(reason,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();await expect(page).toHaveURL(/login/);
  expect((await page.request.get('/api/control/accounts')).status()).toBe(401);
});

test('mobile admin navigation is usable without horizontal overflow',async({page,request})=>{
  await page.setViewportSize({width:390,height:844});await login(page,await createAccount(request,true));
  await expect(page.getByRole('heading',{name:'A clear view of your business.'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('link',{name:'Integrations',exact:true}).click();
  await expect(page.getByLabel('New provider API key')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('next-admin-mobile.png'),fullPage:true});
});

test('admin finance records USD/XAF payments, idempotent grants, refunds and durable inbox events',async({page,request})=>{
  test.setTimeout(60000);
  const admin=await createAccount(request,true),customer=await createAccount(request,false);
  await login(page,admin);
  const customerHeaders={Authorization:`Bearer ${customer.access_token}`};
  const initial=await (await request.get(`${api}/me`,{headers:customerHeaders})).json();
  const financeBefore=await (await page.request.get('/api/control/finance')).json() as {revenue:{currency:string;gross:number;refunds:number}[]};
  const usdPayment={customer_id:customer.id,method:'card',currency:'usd',amount:1500,credits:500,reference:`card-${randomUUID()}`,verification_note:'Verified test receipt in fixture',reason:'Integration test card payment'};
  const paymentKey=randomUUID();
  const postPayment=(data:typeof usdPayment,key=paymentKey)=>page.request.post('/api/control/manual-payments',{headers:{Origin:adminOrigin,'Idempotency-Key':key},data});
  const [first,concurrentRetry]=await Promise.all([postPayment(usdPayment),postPayment(usdPayment)]);
  expect(first.status()).toBe(204);expect(concurrentRetry.status()).toBe(204);
  const storedPayment=execFileSync('docker',['exec',process.env.MENO_TEST_DB_CONTAINER??'meno-postgres','psql','-U','postgres','-d',process.env.MENO_TEST_DB_NAME??'meno_runtime','-Atc',`SELECT concat_ws('|',p.user_id::text,p.amount_cents,p.currency,p.credits,m.external_reference,m.payment_method,m.verified_by::text,m.reason) FROM manual_payment_records m JOIN purchases p ON p.id=m.purchase_id WHERE m.external_reference='${usdPayment.reference}'`],{encoding:'utf8'}).trim();
  expect(storedPayment).toBe(`${customer.id}|1500|usd|500|${usdPayment.reference}|card|${admin.id}|Integration test card payment`);
  expect((await postPayment({...usdPayment,amount:1600})).status()).toBe(409);
  const duplicateReference=await postPayment({...usdPayment,reason:'Duplicate reference check'},randomUUID());
  expect(duplicateReference.status()).toBe(409);

  const xafPayment={customer_id:customer.id,method:'bank_transfer',currency:'xaf',amount:12000,credits:2500,reference:`bank-${randomUUID()}`,verification_note:'Matched incoming transfer in fixture',reason:'Integration test bank transfer'};
  expect((await postPayment(xafPayment,randomUUID())).status()).toBe(204);
  const afterPayments=await (await request.get(`${api}/me`,{headers:customerHeaders})).json();
  expect(afterPayments.balance.available).toBe(initial.balance.available+3000);

  const history=await (await page.request.get(`/api/control/accounts/${customer.id}/finance`)).json() as {activity:{id:string;event_type:string;reference:string|null;amount:number|null;currency:string|null;credits_delta:number|null}[]};
  const usdPurchase=history.activity.find(row=>row.event_type==='purchase'&&row.reference===usdPayment.reference)!;
  const xafPurchase=history.activity.find(row=>row.event_type==='purchase'&&row.reference===xafPayment.reference)!;
  expect(usdPurchase).toMatchObject({amount:1500,currency:'usd',credits_delta:500});
  expect(xafPurchase).toMatchObject({amount:12000,currency:'xaf',credits_delta:2500});

  const refund={amount:1500,credits:500,reference:`refund-${randomUUID()}`,verification_note:'Refund shown as completed in test fixture',reason:'Integration test refund'};
  const refundKey=randomUUID();
  const postRefund=(data:typeof refund,key=refundKey)=>page.request.post(`/api/control/purchases/${usdPurchase.id}/refunds`,{headers:{Origin:adminOrigin,'Idempotency-Key':key},data});
  const [refundRecorded,refundRetry]=await Promise.all([postRefund(refund),postRefund(refund)]);
  expect(refundRecorded.status()).toBe(204);expect(refundRetry.status()).toBe(204);
  expect((await postRefund({...refund,credits:400})).status()).toBe(409);
  const duplicateRefundReference=await page.request.post(`/api/control/purchases/${xafPurchase.id}/refunds`,{headers:{Origin:adminOrigin,'Idempotency-Key':randomUUID()},data:{...refund,amount:1000,credits:100}});
  expect(duplicateRefundReference.status()).toBe(409);
  const afterRefund=await (await request.get(`${api}/me`,{headers:customerHeaders})).json();
  expect(afterRefund.balance.available).toBe(initial.balance.available+2500);
  const exportDay=new Date().toISOString().slice(0,10);

  const customerInbox=await (await request.get(`${api}/me/notifications`,{headers:customerHeaders})).json() as {notifications:{id:string;event_type:string;is_read:boolean}[]};
  expect(customerInbox.notifications.filter(item=>item.event_type==='payment_received')).toHaveLength(2);
  const paymentNotice=customerInbox.notifications.find(item=>item.event_type==='payment_received')!;
  expect(customerInbox.notifications.some(item=>item.event_type==='refund_recorded')).toBe(true);
  expect((await request.post(`${api}/me/notifications/${paymentNotice.id}/read`,{headers:customerHeaders})).status()).toBe(204);
  await request.post(`${api}/auth/logout`,{data:{refresh_token:customer.refresh_token}});
  const relogin=await request.post(`${api}/auth/login`,{data:{email:customer.email,password:customer.password}});
  expect(relogin.ok()).toBeTruthy();
  const reauthenticated={Authorization:`Bearer ${(await relogin.json()).access_token}`};
  const persisted=await (await request.get(`${api}/me/notifications`,{headers:reauthenticated})).json();
  expect(persisted.notifications.find((item:{id:string})=>item.id===paymentNotice.id).is_read).toBe(true);
  const persistedActivity=await (await request.get(`${api}/me/activity`,{headers:reauthenticated})).json();
  expect(persistedActivity.activity.some((item:{reference:string|null})=>item.reference===usdPayment.reference)).toBe(true);
  expect(persistedActivity.activity.some((item:{event_type:string;reference:string|null})=>item.event_type==='refund'&&item.reference===refund.reference)).toBe(true);
  const customerStatement=await request.get(`${api}/me/activity/export?from=${exportDay}&to=${exportDay}`,{headers:reauthenticated});
  expect(customerStatement.ok()).toBeTruthy();
  const statementRows=(await customerStatement.json()).records as {reference:string|null;event_type:string;amount:number|null;credits_delta:number|null}[];
  expect(statementRows.some(row=>row.reference===usdPayment.reference&&row.amount===1500&&row.credits_delta===500)).toBe(true);
  expect(statementRows.some(row=>row.reference===refund.reference&&row.event_type==='refund'&&row.amount===-1500&&row.credits_delta===-500)).toBe(true);
  expect((await request.get(`${api}/me/activity/export?from=2026-02-30&to=2026-02-30`,{headers:reauthenticated})).status()).toBe(400);
  expect((await request.get(`${api}/me/activity/export?from=2025-01-01&to=2026-01-03`,{headers:reauthenticated})).status()).toBe(400);

  const financeAfter=await (await page.request.get('/api/control/finance')).json() as {revenue:{currency:string;gross:number;refunds:number}[]};
  const total=(rows:typeof financeBefore.revenue,currency:string,field:'gross'|'refunds')=>rows.find(row=>row.currency===currency)?.[field]??0;
  expect(total(financeAfter.revenue,'usd','gross')-total(financeBefore.revenue,'usd','gross')).toBe(1500);
  expect(total(financeAfter.revenue,'usd','refunds')-total(financeBefore.revenue,'usd','refunds')).toBe(1500);
  expect(total(financeAfter.revenue,'xaf','gross')-total(financeBefore.revenue,'xaf','gross')).toBe(12000);
  const exported=await page.request.get(`/api/control/finance/export?from=${exportDay}&to=${exportDay}`);
  expect(exported.ok()).toBeTruthy();expect(exported.headers()['content-type']).toContain('text/csv');
  const csv=await exported.text();
  expect(csv).toContain('occurred_at,customer_email,record_type,status,method,currency,amount_minor,credits_delta,reference,admin_email,reason');
  expect(csv).toContain(usdPayment.reference);expect(csv).toContain(xafPayment.reference);expect(csv).toContain(refund.reference);
  expect((await page.request.get('/api/control/finance/export?from=2026-02-30&to=2026-02-30')).status()).toBe(400);
  expect((await page.request.get('/api/control/finance/export?from=2025-01-01&to=2026-01-03')).status()).toBe(400);
  const adminInbox=await (await page.request.get('/api/control/notifications')).json() as {notifications:{event_type:string}[]};
  expect(adminInbox.notifications.some(item=>item.event_type==='payment_received')).toBe(true);
  expect(adminInbox.notifications.some(item=>item.event_type==='refund_recorded')).toBe(true);
});
