import {test,expect} from '@playwright/test';
test.use({baseURL:process.env.MENO_E2E_URL ?? 'http://localhost:4173',colorScheme:'dark',viewport:{width:1440,height:1040},permissions:['camera']});
test.beforeEach(async({page},info)=>{if(!info.title.startsWith('new user'))await page.addInitScript(()=>localStorage.setItem('meno.onboarding.v1','done'))});
test('studio camera, effects and settings',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.getByRole('heading',{name:'Camera studio.'})).toBeVisible();
 await expect(page.getByText('Source footage · camera is off')).toBeVisible();
 await expect(page.locator('.studio-demo-video')).toBeVisible();
 await page.getByRole('button',{name:'Pause preview'}).click();
 await expect(page.getByRole('button',{name:'Play preview'})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Play preview'}).click();
 await page.screenshot({path:test.info().outputPath('meno-desktop.png'),fullPage:true});
 await page.getByRole('button',{name:/Anime world/}).click();await expect(page.locator('#prompt')).toHaveValue(/anime character/);
 await page.getByRole('button',{name:'Start camera',exact:true}).click();await expect(page.getByText('Your studio is live')).toBeVisible({timeout:20000});
 await expect(page.locator('.studio-demo-video')).toHaveCount(0);
 await expect(page.locator('.output-video')).toBeVisible();await expect(page.getByRole('button',{name:'Stop session'})).toBeVisible();
 await page.getByRole('button',{name:'Compare',exact:true}).click();await expect(page.locator('.input-video')).toBeVisible();
 await page.getByRole('button',{name:'Stop session'}).click();await expect(page.getByText('Ready when you are')).toBeVisible();
 await expect.poll(()=>page.locator('.output-video').evaluate((v:HTMLVideoElement)=>v.srcObject===null)).toBe(true);
 await page.getByRole('button',{name:'Settings',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();
 await page.getByLabel('Evaluation session token').fill('temporary-test-only');await page.getByRole('button',{name:'Done',exact:true}).click();
 expect(await page.evaluate(()=>Object.values(localStorage).some(v=>v.includes('temporary-test-only')))).toBe(false);
 await page.getByRole('button',{name:'Set up virtual camera'}).click();await expect(page.getByRole('heading',{name:'Virtual camera setup'})).toBeVisible();await expect(page.getByRole('heading',{name:'Use OBS as the virtual camera bridge'})).toBeVisible();await expect(page.getByRole('button',{name:'Download OBS Studio'})).toBeVisible();await expect(page.getByText(/WhatsApp Desktop or Telegram Desktop/)).toBeVisible();await expect(page.getByRole('button',{name:'OBS Virtual Camera setup and troubleshooting'})).toBeVisible();await expect(page.getByRole('button',{name:'Get the official DroidCam OBS plugin'})).toBeVisible();await page.getByRole('button',{name:'Got it'}).click();
 expect(errors).toEqual([]);
});
test('Windows setup distinguishes phone input from WhatsApp virtual output', async ({ page }) => {
 await page.addInitScript(() => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: { invoke: async (command: string) => command === 'driver_status' ? { available: false, platform: 'Windows', guidance: 'Use the OBS setup guide.' } : null } });
 });
 await page.goto('/?setup=1');
 await page.getByRole('button',{name:'Set up virtual camera'}).click();
 await expect(page.getByText(/DroidCam Virtual Output is a separate Windows option/)).toBeVisible();
 await expect(page.getByText(/DroidCam OBS plugin adds phone video as an OBS source/)).toBeVisible();
 await expect(page.getByText(/DroidCam Virtual Camera Drivers/)).toBeVisible();
 await expect(page.getByText(/Tools → DroidCam Virtual Output/)).toBeVisible();
 await expect(page.getByText(/choose DroidCam Video/)).toBeVisible();
 await expect(page.getByText(/requires administrator approval/)).toBeVisible();
 await expect(page.getByRole('button',{name:'Download Windows camera driver and OBS output plugin'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Review developer notes and compatibility'})).toBeVisible();
});
test('small screen has no horizontal overflow',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/');await expect(page.getByRole('heading',{name:'Camera studio.'})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:test.info().outputPath('meno-mobile.png'),fullPage:true});});

test('studio settings include camera, microphone permission, and appearance controls', async ({ page }) => {
  await page.goto('/?setup=1');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Studio settings' });
  await expect(dialog.getByRole('heading', { name: 'Camera & preview' })).toBeVisible();
  await expect(dialog.getByLabel('Camera input')).toBeVisible();
  await expect(dialog.getByRole('switch', { name: /Mirror preview/ })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Microphone' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Check microphone permission' })).toBeVisible();
  await page.context().grantPermissions(['camera', 'microphone']);
  await dialog.getByRole('button', { name: 'Check microphone permission' }).click();
  await expect(dialog.getByRole('status')).toContainText('Permission granted. The test stream was stopped');
  await expect(dialog.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  const brandLogo = dialog.locator('.settings-brand img');
  await expect(brandLogo).toHaveAttribute('src', '/brand/meno-product-mark-colour.svg');
  await expect.poll(() => brandLogo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
});

test('camera, mirror, and fast-mode preferences persist across app restarts', async ({ page }) => {
  await page.addInitScript(() => {
    const devices = [{
      deviceId: 'camera-settings-test',
      groupId: 'camera-settings-group',
      kind: 'videoinput' as MediaDeviceKind,
      label: 'Saved test camera',
      toJSON: () => ({}),
    }] as MediaDeviceInfo[];
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
      configurable: true,
      value: async () => devices,
    });
  });
  await page.goto('/?setup=1');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Studio settings' });
  await dialog.getByLabel('Camera input').selectOption('camera-settings-test');
  await dialog.getByRole('switch', { name: /Mirror preview/ }).click();
  await dialog.getByRole('switch', { name: /Fast mode/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('meno.camera-input'))).toBe('camera-settings-test');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const reopened = page.getByRole('dialog', { name: 'Studio settings' });
  await expect(reopened.getByLabel('Camera input')).toHaveValue('camera-settings-test');
  await expect(reopened.getByRole('switch', { name: /Mirror preview/ })).toHaveAttribute('aria-checked', 'false');
  await expect(reopened.getByRole('switch', { name: /Fast mode/ })).toHaveAttribute('aria-checked', 'true');
});

test('call launchers open a validated WhatsApp number and Telegram username', async ({ page }) => {
  await page.context().route('https://wa.me/**', route => route.fulfill({ status: 200, body: 'WhatsApp link opened' }));
  await page.context().route('https://t.me/**', route => route.fulfill({ status: 200, body: 'Telegram link opened' }));
  await page.goto('/?setup=1');

  await page.getByLabel('Phone number or call link').fill('+1 (555) 123-4567');
  const whatsappPopup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open WhatsApp' }).click();
  const whatsappPage = await whatsappPopup;
  await expect(whatsappPage).toHaveURL('https://wa.me/15551234567');
  await whatsappPage.close();

  await page.getByLabel('Username, phone, or call link').fill('@meno_studio');
  const telegramPopup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open Telegram' }).click();
  const telegramPage = await telegramPopup;
  await expect(telegramPage).toHaveURL('https://t.me/meno_studio');
});

test('call launchers open supported WhatsApp and Telegram call invites', async ({ page }) => {
  await page.context().route('https://call.whatsapp.com/**', route => route.fulfill({ status: 200, body: 'WhatsApp call invite' }));
  await page.context().route('https://t.me/call/**', route => route.fulfill({ status: 200, body: 'Telegram call invite' }));
  await page.goto('/?setup=1');

  const whatsappLink = 'https://call.whatsapp.com/video/meno-invite';
  await page.getByLabel('Phone number or call link').fill(whatsappLink);
  const whatsappPopup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open WhatsApp' }).click();
  const whatsappPage = await whatsappPopup;
  await expect(whatsappPage).toHaveURL(whatsappLink);
  await whatsappPage.close();

  const telegramLink = 'https://t.me/call/meno_invite';
  await page.getByLabel('Username, phone, or call link').fill(telegramLink);
  const telegramPopup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open Telegram' }).click();
  const telegramPage = await telegramPopup;
  await expect(telegramPage).toHaveURL(telegramLink);
  await expect(page.getByRole('status')).toContainText('Opening your Telegram call link');
});

test('new user onboarding explains credits and offers free preview',async({page})=>{await page.goto('/');await expect(page.getByRole('dialog',{name:'Welcome to Meno'})).toBeVisible();await page.screenshot({path:test.info().outputPath('meno-onboarding.png'),fullPage:true});await page.getByRole('button',{name:'Make yourself at home'}).click();await expect(page.getByRole('heading',{name:'Find a look that feels like you.'})).toBeVisible();await page.getByRole('button',{name:'Continue',exact:true}).click();await expect(page.getByText('On Windows and macOS, use OBS Virtual Camera. Linux output is experimental and requires v4l2loopback.')).toBeVisible();await expect(page.getByText('The virtual-camera guide includes OBS setup and optional DroidCam instructions.')).toBeVisible();await page.getByRole('button',{name:'Continue',exact:true}).click();await expect(page.getByText('Indicative preview pricing. Payments are not enabled yet.')).toBeVisible();await page.getByRole('button',{name:'Try free preview',exact:true}).click();await expect(page.getByRole('dialog',{name:'Welcome to Meno'})).not.toBeVisible();});

test('reference portrait, consent, capabilities and credit flow',async({page})=>{await page.goto('/');await page.getByLabel('Upload reference person photo').setInputFiles('tests/fixtures/reference.jpg');await expect(page.getByAltText('Your reference portrait')).toBeVisible();await page.getByRole('checkbox',{name:'This is my photo, or I have this person’s permission to use their likeness.'}).check();const remove = page.getByRole('button',{name:'Remove photo',exact:true});await remove.click();await expect(page.getByAltText('Your reference portrait')).not.toBeVisible();await page.getByRole('button',{name:'Undo removal'}).click();await expect(page.getByAltText('Your reference portrait')).toBeVisible();await expect(page.getByRole('checkbox',{name:'This is my photo, or I have this person’s permission to use their likeness.'})).toBeChecked();await page.getByRole('button',{name:'Remove photo',exact:true}).click();await expect(page.getByText('Photo removal complete.')).toBeVisible({timeout:7000});await expect(page.getByAltText('Your reference portrait')).not.toBeVisible();await page.getByRole('button',{name:'Background Edits',exact:true}).click();await expect(page.locator('#prompt')).toHaveValue(/Set the background/);await page.getByRole('button',{name:'Character swap',exact:true}).click();await expect(page.locator('#prompt')).toHaveValue(/Substitute the person/);await page.getByRole('button',{name:'Credits & licence',exact:true}).click();await expect(page.getByRole('heading',{name:'A little credit. A lot of possibility.'})).toBeVisible();await page.screenshot({path:test.info().outputPath('meno-credits.png'),fullPage:true});await page.getByRole('button',{name:'Create an account to buy credits'}).click();await expect(page.getByRole('heading',{name:'Make room for possibility.'})).toBeVisible();});

test('admin entry is protected and landing interactions work',async({page})=>{await page.goto('/?admin=1');await expect(page.getByRole('heading',{name:'Meno Control',exact:true})).toBeVisible();await expect(page.getByText('Saved values are never returned to the browser.')).not.toBeVisible();await page.screenshot({path:test.info().outputPath('meno-admin-entry.png'),fullPage:true});await page.goto('/landing/');await expect(page.getByRole('heading',{name:'A new look. Still you.'})).toBeVisible();await page.getByRole('tab',{name:'Neon nights'}).click();await expect(page.locator('#look-title')).toContainText('after-hours');await page.getByRole('button',{name:'Privacy notice'}).click();await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByRole('dialog').getByText(/our processing provider/)).toBeVisible();await page.getByRole('button',{name:'Close notice'}).click();await page.screenshot({path:test.info().outputPath('meno-landing.png'),fullPage:true});});

test('cancelled startup cannot attach a late camera stream', async ({ page }) => {
  await page.addInitScript(() => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => {
      const stream = await open(constraints);
      const enumerate = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = async () => {
        document.body.dataset.enumerating = 'true';
        await gate;
        return enumerate();
      };
      document.body.addEventListener('release-camera', release, { once: true });
      return stream;
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start camera', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-enumerating', 'true');
  await expect(page.getByText('Check camera inputs').first()).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.evaluate(() => document.body.dispatchEvent(new Event('release-camera')));
  await expect(page.getByText('Your studio is live')).not.toBeVisible();
  await expect.poll(() => page.locator('.output-video').evaluate((video: HTMLVideoElement) => video.srcObject)).toBeNull();
  await page.getByRole('button', { name: 'Start camera', exact: true }).click();
  await expect(page.getByText('Your studio is live')).toBeVisible();
});

test('studio dialog keeps focus inside and returns it to the opener', async ({ page }) => {
  await page.goto('/');
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.click();
  const dialog = page.getByRole('dialog', { name: 'Studio settings' });
  await expect(dialog).toBeVisible();
  for (let step = 0; step < 14; step++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement === document.body ||
      !!document.activeElement?.closest('dialog[open]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(settings).toBeFocused();
});

test('straightening applies a local crop, resets consent, and supports hold to remove', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByLabel('Upload reference person photo').setInputFiles('tests/fixtures/reference.jpg');
  const consent = page.getByRole('checkbox', { name: /permission to use their likeness/ });
  await consent.check();
  await page.getByRole('button', { name: 'Straighten photo' }).click();
  const editor = page.getByRole('dialog', { name: 'Straighten reference photo' });
  const ruler = editor.getByRole('slider', { name: 'Straighten' });
  await ruler.press('ArrowRight');
  await expect(ruler).not.toHaveAttribute('aria-valuenow', '0');
  await editor.getByRole('button', { name: /Slide to apply crop/ }).press('Enter');
  await expect(editor).toBeHidden();
  await expect(page.getByText('reference-straightened.jpg')).toBeVisible();
  await expect(page.getByText('Straightened photo saved in this tab.')).toBeVisible();
  await expect(consent).not.toBeChecked();
  await page.getByRole('button', { name: 'Straighten photo' }).click();
  const remove = editor.getByRole('button', { name: 'Hold to remove photo' });
  await remove.focus();
  await page.keyboard.down('Space');
  try {
    await expect(editor).toBeHidden();
  } finally {
    await page.keyboard.up('Space');
  }
  await expect(page.getByAltText('Your reference portrait')).toBeHidden();
});

test('look label tracks selection and an example prompt can be revealed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: /Anime world/ }).click();
  await expect(page.locator('.scene-look-text')).toContainText('Anime world');
  const spoiler = page.getByRole('button', { name: 'Reveal a sample lighting prompt' });
  await spoiler.press('Enter');
  await expect(page.getByText('Soft window light, a clean blue backdrop, and natural skin tones.')).toBeVisible();
});

test('studio command palette searches by keyword and appearance follows the saved preference', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Commands', exact: true })).toBeVisible();
  const palette = page.getByRole('dialog', { name: 'Studio commands' });
  await page.keyboard.press('Control+k');
  try {
    await expect(palette).toBeVisible({ timeout: 3000 });
  } catch {
    await page.getByRole('button', { name: 'Commands', exact: true }).click({ force: true });
    await expect(palette).toBeVisible({ timeout: 15000 });
  }
  const search = palette.getByRole('combobox', { name: 'Search studio commands' });
  await search.fill('appearance');
  await search.press('ArrowDown');
  await search.press('Enter');
  const settings = page.getByRole('dialog', { name: 'Studio settings' });
  await expect(settings).toBeVisible();
  const dark = settings.getByRole('button', { name: 'Dark theme' });
  await dark.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await settings.getByRole('button', { name: 'Use system theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
});

test('the apply control reports real local preview feedback and can dismiss it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Apply look', exact: true }).click();
  const notice = page.getByRole('button', { name: /Demo uses a local color filter.*show all/ });
  await expect(notice).toBeVisible();
  await notice.press('Enter');
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(notice).toBeHidden();
});

test('effect cards use a lightweight pointer spotlight and accessible selected state', async ({ page }) => {
  await page.goto('/');
  const anime = page.getByRole('button', { name: /Anime world/ });
  const neon = page.getByRole('button', { name: /Neon nights/ });
  await expect(anime).toHaveAttribute('aria-pressed', 'false');
  await anime.hover({ position: { x: 20, y: 20 } });
  await expect(anime).toHaveClass(/is-spotlit/);
  await expect.poll(() => anime.evaluate((el: HTMLElement) => el.style.getPropertyValue('--spot-x'))).not.toBe('');
  await neon.hover({ position: { x: 30, y: 25 } });
  await expect(anime).not.toHaveClass(/is-spotlit/);
  await expect(neon).toHaveClass(/is-spotlit/);
  await page.mouse.move(1, 1);
  await expect(neon).not.toHaveClass(/is-spotlit/);
  await anime.focus();
  await page.keyboard.press('Enter');
  await expect(anime).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await anime.hover({ position: { x: 20, y: 20 } });
  await expect(anime).not.toHaveClass(/is-spotlit/);
});

test('camera permission errors explain how to restore access', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: async () => [],
        getUserMedia: async () => { throw new DOMException('Permission denied', 'NotAllowedError'); },
      },
    });
  });
  await page.goto('/');
  await expect(page.locator('.capability-live')).toHaveText('READY');
  await expect(page.getByLabel('Camera input')).toContainText('No camera detected');
  await page.getByRole('button', { name: 'Start camera', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Camera access is blocked');
});

test('missing camera reports a clear reconnect message', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: async () => [],
        getUserMedia: async () => { throw new DOMException('No camera', 'NotFoundError'); },
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start camera', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No camera was found');
});
