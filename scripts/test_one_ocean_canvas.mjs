import assert from 'node:assert/strict';
import { chromium } from '../apps/web/node_modules/playwright/index.mjs';
const url=process.argv[2] || 'http://127.0.0.1:4196/observatory/?z=1.63&c=-74.992%2C29.709';
const browser=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL || 'msedge'});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',e=>console.error(e.message));
  const res=await page.goto(url,{waitUntil:'domcontentloaded'});
  assert.equal(res.status(),200);
  const map=page.locator('canvas[aria-label="Spilhaus One-Ocean ESRI:54099"]');
  await page.waitForSelector('canvas[data-ready="true"]',{timeout:90000});
  const box=await map.boundingBox();assert.ok(box.width>600);
  assert.equal(await page.locator('select').filter({has:page.locator('option[value="one-ocean"]')}).inputValue(),'one-ocean');
  await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await page.getByRole('button',{name:/ESRI:54099/}).waitFor({timeout:8000});
  const sample=await page.getByRole('button',{name:/ESRI:54099/}).innerText();
  console.log('Map inspector',sample);assert.match(sample,/-74\.99°/);
  await page.mouse.wheel(0,-120);
  await page.waitForFunction(()=>new URL(location.href).searchParams.get('z')==='1.88');
  await page.locator('section[aria-label="Spilhaus One-Ocean"] summary').click();
  const whale=page.locator('section[aria-label="Spilhaus One-Ocean"] select');
  assert.ok(await whale.locator('option').count()>3);await whale.selectOption('*');
  await page.locator('section[aria-label="Spilhaus One-Ocean"] input[type="checkbox"]').first().check();
  await page.locator('section[aria-label="Spilhaus One-Ocean"] input[type="checkbox"]').nth(1).check();
  const projection=page.locator('select').filter({has:page.locator('option[value="one-ocean"]')});
  await projection.selectOption('classic');await map.waitFor({state:'detached'});
  await projection.selectOption('one-ocean');await map.waitFor();
  console.log('Default canvas, coordinates, URL, track controls and projection switch passed.');
} finally {await browser.close();}
