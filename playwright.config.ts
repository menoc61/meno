import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests',workers:1,use:{launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE === 'playwright' ? undefined : process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/usr/bin/chromium',args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']}}});
