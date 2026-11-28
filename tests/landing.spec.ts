import {test,expect} from '@playwright/test';
test.use({baseURL:process.env.MENO_E2E_URL ?? 'http://localhost:4173',viewport:{width:1440,height:1000}});
test('reference-inspired landing carousel, comparison and motion controls',async({page})=>{const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/landing/');await expect(page.getByRole('heading',{name:'A new look. Still you.'})).toBeVisible();await page.getByRole('button',{name:'View Neon nights'}).click();await expect(page.locator('#hero-look-name')).toHaveText('Neon nights');await page.getByRole('button',{name:'Next look'}).click();await expect(page.locator('#hero-look-name')).toHaveText('Anime world');await page.getByRole('button',{name:'Next look'}).press('ArrowLeft');await expect(page.locator('#hero-look-name')).toHaveText('Neon nights');await page.getByRole('button',{name:'Pause motion',exact:true}).click();await expect(page.getByRole('button',{name:'Resume motion'})).toHaveAttribute('aria-pressed','true');await page.getByRole('tab',{name:'Neon nights'}).click();await page.getByRole('slider',{name:'Compare studio and neon illustrations'}).fill('72');await expect(page.locator('.comparison')).toHaveAttribute('style',/72%/);await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo(0,0)});await page.screenshot({path:test.info().outputPath('meno-landing-reference.png'),fullPage:true});expect(errors).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)});
test('mobile menu and reduced-motion content remain usable',async({page})=>{await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:390,height:844});await page.goto('/landing/');await page.getByRole('button',{name:'Open navigation'}).click();await expect(page.locator('#mobile-menu')).toBeVisible();await page.locator('#mobile-menu').getByRole('link',{name:'The method'}).click();await expect(page.locator('#mobile-menu')).not.toBeVisible();await expect(page.getByRole('button',{name:'Reduced motion'})).toBeDisabled();await page.getByRole('tab',{name:'Anime world'}).click();await expect(page.locator('#look-title')).toContainText('dimension');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:test.info().outputPath('meno-landing-reference-mobile.png'),fullPage:true});});

test('motion preference updates without reloading the landing page', async ({ page }) => {
  await page.goto('/landing/');
  await expect(page.getByRole('button', { name: 'Pause motion' })).toBeEnabled();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('button', { name: 'Reduced motion' })).toBeDisabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByRole('button', { name: 'Pause motion' })).toBeEnabled();
});

test('the illustrated deck switches depth with keyboard controls and respects reduced motion', async ({ page }) => {
  for (const path of ['/landing/', '/landing/features/']) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const deck = page.getByRole('region', { name: /One portrait.*Three directions/ });
    const neon = deck.getByRole('button', { name: 'Neon nights' });
    await neon.focus();
    await page.keyboard.press('Enter');
    await expect(neon).toHaveAttribute('aria-pressed', 'true');
    await expect(deck.locator('[data-look-plane="1"]')).toHaveAttribute('data-slot', '0');
    await expect(deck.locator('[data-look-plane="1"]')).toHaveCSS('transition-duration', '0s');
    await expect(deck.getByText('Colour and contrast for an after-hours look.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('scroll expansion reveals its illustration and overlay accessibly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/landing/');
  const section = page.locator('.scroll-expand-section');
  await section.scrollIntoViewIfNeeded();
  const stage = page.locator('.scroll-expand__stage');
  await expect(stage).toBeVisible();
  const overlay = page.locator('.scroll-expand__overlay');
  await expect(overlay).toHaveAttribute('aria-hidden', 'true');
  const scrollToExpansionEnd = await page.evaluate(() => {
    const element = document.querySelector('.scroll-expand__track')!;
    return element.getBoundingClientRect().top + scrollY + innerHeight * 0.76;
  });
  await page.evaluate(y => window.scrollTo(0, y), scrollToExpansionEnd);
  await expect(overlay).toHaveAttribute('aria-hidden', 'false');
  await expect(overlay.getByRole('heading', { name: /Keep the movement/ })).toBeVisible();
  await expect(overlay.getByRole('link', { name: /Try the free studio preview/ })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('source reel is disclosed, accessible and only plays on request', async ({ page }) => {
  await page.goto('/landing/');
  const reel = page.getByRole('region', { name: /Expressions move/ });
  await expect(reel).toBeVisible();
  await expect(reel.getByText(/unaltered source footage, not MenoSwap or Lucy output/)).toBeVisible();
  const videos = reel.locator('video');
  await expect(videos).toHaveCount(6);
  for (const video of await videos.all()) {
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('playsinline', '');
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).toHaveAttribute('data-poster', /-source-poster\.jpg$/);
    await expect(video).not.toHaveAttribute('poster');
  }
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('-source-poster.jpg')))).toBe(false);
  await reel.scrollIntoViewIfNeeded();
  await expect(videos.first()).toHaveAttribute('poster', '/media/portrait-source-poster.jpg');
  await expect(videos.nth(2)).toHaveAttribute('poster', '/media/portrait-diverse-source-poster.jpg');
  await expect(videos.nth(3)).toHaveAttribute('poster', '/media/creator-vertical-source-poster.jpg');
  await expect(videos.nth(4)).toHaveAttribute('poster', '/media/portrait-fashion-source-poster.jpg');
  await expect(videos.nth(5)).toHaveAttribute('poster', '/media/duo-creator-source-poster.jpg');
  await expect(reel.getByText('Playback starts only when you press play.')).toBeVisible();
  const portrait = videos.first();
  await portrait.evaluate((element: HTMLVideoElement) => element.play());
  await expect.poll(() => portrait.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0);
  await portrait.evaluate((element: HTMLVideoElement) => element.pause());
});
