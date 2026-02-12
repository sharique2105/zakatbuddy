import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';

// ============================================================
// SHARED HELPERS (duplicated from zakatbuddy.spec.js)
// ============================================================

const SCREENSHOT_DIR = path.resolve(
  'tests',
  'results',
  process.env.PLAYWRIGHT_RUN_ID || 'latest',
  'screenshots'
);

test.afterEach(async ({ page }, testInfo) => {
  const cleanTitle = testInfo.title
    .replace(/[^a-zA-Z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `${cleanTitle}.png`;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const screenshotPath = path.join(SCREENSHOT_DIR, filename);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(cleanTitle, {
    path: screenshotPath,
    contentType: 'image/png',
  });
});

async function mockAPIs(page) {
  await page.route('**/api.metalpriceapi.com/**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        rates: { USDXAU: 95.0 * 31.1035, USDXAG: 1.05 * 31.1035 },
      }),
    })
  );
  await page.route('**/data-asg.goldprice.org/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  );
}

async function goToStep(page, targetStep) {
  await page.goto('/');
  await mockAPIs(page);
  await page.reload();
  if (targetStep === 0) return;
  await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
  if (targetStep === 1) return;
  await page.getByRole('button', { name: /Next/ }).click();
  if (targetStep === 2) return;
  for (let s = 2; s < targetStep; s++) {
    await page.getByRole('button', { name: s === 8 ? /Calculate Zakat/ : /Next/ }).click();
  }
}

async function clickNextTo(page, fromStep, toStep) {
  for (let s = fromStep; s < toStep; s++) {
    await page.getByRole('button', { name: s === 8 ? /Calculate Zakat/ : /Next/ }).click();
  }
}

async function clickBackTo(page, fromStep, toStep) {
  for (let s = fromStep; s > toStep; s--) {
    await page.getByRole('button', { name: /Back/ }).click();
  }
}

async function goToUpload(page) {
  await goToStep(page, 2);
  await page.getByText('Upload Statement').click();
}

// ============================================================
// BATCH 1: P0 — CALCULATION CORRECTNESS (REG-001 to REG-010)
// ============================================================
test.describe('P0 — Calculation Correctness', () => {

  test('REG-001: Hanbali madhab includes jewelry in Zakat', async ({ page }) => {
    // Hanbali treats jewelry same as Hanafi — all gold zakatable
    await goToStep(page, 1);
    // Select Hanbali
    await page.getByText('Hanbali').click();
    // Navigate to step 4 — weight mode, 24K, 100g gold jewelry
    await clickNextTo(page, 1, 4);
    // Verify NO jewelry exempt banner
    await expect(page.getByText(/regularly worn gold jewelry is.*exempt/i)).toHaveCount(0);
    // Verify label says "Gold Jewelry" (not "stored only")
    await expect(page.getByText('Gold Jewelry (stored only)')).toHaveCount(0);
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('100');
    // Navigate to results
    await clickNextTo(page, 4, 9);
    // 100g × $95/g = $9,500 → Zakat = $237.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$237.50').first()).toBeVisible();
    await expect(page.getByText(/2\.5% on \$9,500\.00/)).toBeVisible();
    // Verify "All zakatable" in Calculation Details
    await expect(page.getByText('All zakatable')).toBeVisible();
  });

  test('REG-002: multi-category E2E — all asset types + all deduction fields', async ({ page }) => {
    // Cash & Savings: $5k + $10k + $3k + $2k = $20,000
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(0).fill('5000');   // Cash on Hand
    await cashInputs.nth(1).fill('10000');  // Bank Accounts
    await cashInputs.nth(2).fill('3000');   // Fixed Deposits
    await cashInputs.nth(3).fill('2000');   // Foreign Currency
    // Verify category total
    await expect(page.getByText('$20,000.00')).toBeVisible();

    // Gold & Silver (value mode): $4k + $3k + $1k = $8,000
    await clickNextTo(page, 3, 4);
    await page.getByText('Enter by Value').click();
    const goldInputs = page.locator('input[type="number"]');
    await goldInputs.nth(0).fill('4000');   // Gold Jewelry
    await goldInputs.nth(1).fill('3000');   // Gold Bars
    await goldInputs.nth(2).fill('1000');   // Silver
    await expect(page.getByText('$8,000.00')).toBeVisible();

    // Investments: $5k + $1k + $2k + $1k + $3k = $12,000
    await clickNextTo(page, 4, 5);
    const invInputs = page.locator('input[type="number"]');
    await invInputs.nth(0).fill('5000');    // Stocks
    await invInputs.nth(1).fill('1000');    // Mutual Funds
    await invInputs.nth(2).fill('2000');    // Crypto
    await invInputs.nth(3).fill('1000');    // Sukuk
    await invInputs.nth(4).fill('3000');    // Retirement
    await expect(page.getByText('$12,000.00')).toBeVisible();

    // Business: $8k + $2k + $1k + $500 = $11,500
    await clickNextTo(page, 5, 6);
    const bizInputs = page.locator('input[type="number"]');
    await bizInputs.nth(0).fill('8000');    // Inventory
    await bizInputs.nth(1).fill('2000');    // Receivables
    await bizInputs.nth(2).fill('1000');    // Business Cash
    await bizInputs.nth(3).fill('500');     // Rental Income
    await expect(page.getByText('$11,500.00')).toBeVisible();

    // Agriculture: crops=$10k (irrigated 5%), livestock=$2k → total=$12,000
    await clickNextTo(page, 6, 7);
    const agrInputs = page.locator('input[type="number"]');
    await agrInputs.nth(0).fill('10000');   // Crops
    // Irrigation type defaults to "Artificially Irrigated (5%)" — keep default
    await agrInputs.nth(1).fill('2000');    // Livestock
    await expect(page.getByText('$12,000.00')).toBeVisible();

    // Deductions: $3k + $1.5k + $500 + $1k = $6,000
    await clickNextTo(page, 7, 8);
    const dedInputs = page.locator('input[type="number"]');
    await dedInputs.nth(0).fill('3000');    // Debts Due Now
    await dedInputs.nth(1).fill('1500');    // Business Liabilities
    await dedInputs.nth(2).fill('500');     // Taxes Owed
    await dedInputs.nth(3).fill('1000');    // Personal Debts

    // Navigate to results
    await clickNextTo(page, 8, 9);

    // Expected calculation:
    // grossStd = cash(20k) + gold(8k) + inv(12k) + biz(11.5k) + livestock(2k) = 53,500
    // netStd = 53,500 - 6,000 = 47,500
    // eff = 47,500 (no min balance)
    // stdZ = 47,500 × 2.5% = 1,187.50
    // agrZ = 10,000 × 5% = 500.00
    // total = 1,687.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$1,687.50').first()).toBeVisible();
    // Adjustment explainer should mention crops at 5%
    await expect(page.getByText(/Crops.*\$10,000\.00.*taxed separately at 5%/)).toBeVisible();
  });

  test('REG-003: Shafi\'i jewelry exempt + gold bars still counted', async ({ page }) => {
    await goToStep(page, 1);
    await page.getByText("Shafi'i").click();
    await clickNextTo(page, 1, 4);

    // Verify exempt banner visible
    await expect(page.getByText(/regularly worn gold jewelry is.*exempt/i)).toBeVisible();

    // Weight mode (default), 24K, grams: 100g jewelry + 50g bars
    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(0).fill('100');  // Gold Jewelry
    await weightInputs.nth(1).fill('50');   // Gold Bars

    await clickNextTo(page, 4, 9);

    // Jewelry 100g×$95=$9,500 → EXEMPT
    // Bars 50g×$95=$4,750 → zakatable
    // gold = 0 + 4750 = $4,750
    // Silver Nisab = $642.98 → wealth > nisab
    // Zakat = $4,750 × 2.5% = $118.75
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$118.75').first()).toBeVisible();
    await expect(page.getByText('Worn exempt')).toBeVisible();
  });

  test('REG-004: silver weight E2E through results', async ({ page }) => {
    await goToStep(page, 4);
    // Weight mode, grams — enter 1000g silver (3rd weight field)
    const weightInputs = page.locator('input[type="number"]');
    // Gold Jewelry = 0 (skip), Gold Bars = 0 (skip), Silver:
    await weightInputs.nth(2).fill('1000');

    await clickNextTo(page, 4, 9);

    // 1000g × $1.05/g = $1,050
    // Silver Nisab = $642.98 → passes
    // Zakat = $1,050 × 2.5% = $26.25
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$26.25').first()).toBeVisible();
    await expect(page.getByText(/2\.5% on \$1,050\.00/)).toBeVisible();
  });

  test('REG-005: gold bars weight E2E through results', async ({ page }) => {
    await goToStep(page, 4);
    // Weight mode, 24K, grams — enter 100g gold bars (2nd weight field)
    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(1).fill('100');  // Gold Bars

    await clickNextTo(page, 4, 9);

    // 100g × $95/g = $9,500
    // Zakat = $9,500 × 2.5% = $237.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$237.50').first()).toBeVisible();
    await expect(page.getByText(/2\.5% on \$9,500\.00/)).toBeVisible();
  });

  test('REG-006: 21K karat E2E through results', async ({ page }) => {
    await goToStep(page, 4);
    // Select 21K karat
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('21');
    await expect(page.getByText(/21K purity/)).toBeVisible();

    // Enter 100g gold jewelry
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('100');

    // Verify "based on" shows ~$83.13/g (95 × 21/24 = 83.125 → rounded to 83.13)
    const calcText = await page.getByText(/based on/).first().textContent();
    expect(calcText).toMatch(/83\.13/);

    await clickNextTo(page, 4, 9);

    // goldJewelryLocal = Math.round(95*(21/24)*100)/100 = 83.13
    // weightToValue(100,"g",83.13) = Math.round(100*1*83.13*100)/100 = $8,313.00
    // Zakat = 8313 × 2.5% = $207.83
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$207.83').first()).toBeVisible();
  });

  test('REG-007: 14K karat E2E through results', async ({ page }) => {
    await goToStep(page, 4);
    // Select 14K karat
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('14');
    await expect(page.getByText(/14K purity/)).toBeVisible();

    // Enter 200g gold jewelry
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('200');

    // Verify "based on" shows ~$55.42/g (95 × 14/24 = 55.4167 → rounded to 55.42)
    const calcText = await page.getByText(/based on/).first().textContent();
    expect(calcText).toMatch(/55\.42/);

    await clickNextTo(page, 4, 9);

    // 200g × $55.42/g = $11,083.33 (via weightToValue: Math.round(200*1*55.42*100)/100)
    // Wait — let's calculate precisely:
    // goldJewelryLocal = Math.round(95*(14/24)*100)/100 = Math.round(55.41666*100)/100 = Math.round(5541.666)/100 = 5541.67/100 = 55.42
    // weightToValue(200, "g", 55.42) = Math.round(200*1*55.42*100)/100 = Math.round(1108400)/100 = 11084/1 = $11,084.00
    // Zakat = 11084 × 0.025 = $277.10
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$277.10').first()).toBeVisible();
  });

  test('REG-008: agricultural Zakat rain-fed (10%) + standard Zakat', async ({ page }) => {
    // Bank=$20k, crops=$15k rain-fed, livestock=$5k
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('20000');  // Bank Accounts

    // Skip to step 7 (Agriculture)
    await clickNextTo(page, 3, 7);
    const agrInputs = page.locator('input[type="number"]');
    await agrInputs.nth(0).fill('15000');   // Crops

    // Switch irrigation to rain-fed
    const irrigSelect = page.locator('select').filter({ hasText: /Irrigated/ });
    await irrigSelect.selectOption('r');

    await agrInputs.nth(1).fill('5000');    // Livestock

    await clickNextTo(page, 7, 9);

    // grossStd = cash(20k) + livestock(5k) = 25,000
    // eff = 25,000 - 0 = 25,000
    // stdZ = 25,000 × 2.5% = 625
    // agrZ = 15,000 × 10% = 1,500
    // total = 2,125.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$2,125.00').first()).toBeVisible();
    // Adjustment explainer mentions 10%
    await expect(page.getByText(/Crops.*\$15,000\.00.*taxed separately at 10%/)).toBeVisible();
  });

  test('REG-009: net negative wealth (deductions exceed assets)', async ({ page }) => {
    // Cash=$3k, deductions=$20k across all 4 fields
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(0).fill('1000');   // Cash on Hand
    await cashInputs.nth(1).fill('2000');   // Bank Accounts

    // Navigate to deductions
    await clickNextTo(page, 3, 8);
    const dedInputs = page.locator('input[type="number"]');
    await dedInputs.nth(0).fill('5000');    // Debts Due Now
    await dedInputs.nth(1).fill('10000');   // Business Liabilities
    await dedInputs.nth(2).fill('3000');    // Taxes Owed
    await dedInputs.nth(3).fill('2000');    // Personal Debts

    await clickNextTo(page, 8, 9);

    // gross = 3,000, ded = 20,000, net = -17,000
    // Below Nisab ($642.98)
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    await expect(page.getByText(/Net wealth.*below Nisab/)).toBeVisible();
    // Wealth summary shows negative net (fmt produces "$-17,000.00")
    await expect(page.getByText('$-17,000.00', { exact: true })).toBeVisible();
  });

  test('REG-010: min balance + non-cash assets combined', async ({ page }) => {
    // 12 months all $3,000 + bank=$50k + goldBars=$10k + stocks=$5k
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    for (let i = 0; i < 12; i++) {
      await balInputs.nth(i).fill('3000');
    }

    // Cash
    await clickNextTo(page, 2, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('50000');  // Bank Accounts

    // Gold (value mode)
    await clickNextTo(page, 3, 4);
    await page.getByText('Enter by Value').click();
    const goldInputs = page.locator('input[type="number"]');
    await goldInputs.nth(1).fill('10000');  // Gold Bars

    // Investments
    await clickNextTo(page, 4, 5);
    const invInputs = page.locator('input[type="number"]');
    await invInputs.nth(0).fill('5000');    // Stocks

    await clickNextTo(page, 5, 9);

    // cash=50k, gold=10k, inv=5k, ded=0
    // grossStd = 50k + 10k + 5k = 65k
    // minBal = 3k (all equal), cashForCalc = min(50k, 3k) = 3k
    // eff = 65k - (50k - 3k) = 18k
    // Zakat = 18k × 2.5% = $450.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$450.00').first()).toBeVisible();
    // Adjustment explainer
    await expect(page.getByText(/Cash adjusted to 12-month minimum balance of \$3,000\.00/)).toBeVisible();
  });

});

// ============================================================
// BATCH 2: P0 continued + P1 Feature Coverage (REG-011 to REG-020)
// ============================================================

// Helper for PDF tests in regression suite
async function getPdfHtml(page) {
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: /Download PDF Report/ }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  const html = await popup.content();
  await popup.close();
  return html;
}

test.describe('P0 continued — Calculation Correctness', () => {

  test('REG-011: value mode gold E2E (no karat/units)', async ({ page }) => {
    await goToStep(page, 4);
    // Switch to value mode
    await page.getByText('Enter by Value').click();
    // Verify no karat selector visible
    await expect(page.locator('select').filter({ hasText: '24K' })).toHaveCount(0);

    const goldInputs = page.locator('input[type="number"]');
    await goldInputs.nth(0).fill('5000');   // Gold Jewelry
    await goldInputs.nth(1).fill('3000');   // Gold Bars
    await goldInputs.nth(2).fill('2000');   // Silver

    await clickNextTo(page, 4, 9);

    // Hanafi: all gold zakatable → gold = 5k + 3k + 2k = $10,000
    // Zakat = $10,000 × 2.5% = $250.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$250.00').first()).toBeVisible();
    await expect(page.getByText(/2\.5% on \$10,000\.00/)).toBeVisible();
  });

  test('REG-012: individual untested asset fields all contribute', async ({ page }) => {
    // Only fields NOT tested in other tests: fixedDeposits, foreignCurrency,
    // crypto, retirement, sukuk, mutualFunds, receivables, bizCash, rental,
    // livestock, bizLiab, taxesOwed, persDebts
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(2).fill('1000');   // Fixed Deposits
    await cashInputs.nth(3).fill('500');    // Foreign Currency
    // Verify cash category total = $1,500
    await expect(page.getByText('$1,500.00')).toBeVisible();

    await clickNextTo(page, 3, 5);
    const invInputs = page.locator('input[type="number"]');
    await invInputs.nth(1).fill('500');     // Mutual Funds
    await invInputs.nth(2).fill('1000');    // Crypto
    await invInputs.nth(3).fill('500');     // Sukuk
    await invInputs.nth(4).fill('1000');    // Retirement
    // Verify inv category total = $3,000
    await expect(page.getByText('$3,000.00')).toBeVisible();

    await clickNextTo(page, 5, 6);
    const bizInputs = page.locator('input[type="number"]');
    await bizInputs.nth(1).fill('1000');    // Receivables
    await bizInputs.nth(2).fill('500');     // Business Cash
    await bizInputs.nth(3).fill('500');     // Rental Income
    // Verify biz category total = $2,000
    await expect(page.getByText('$2,000.00')).toBeVisible();

    await clickNextTo(page, 6, 7);
    const agrInputs = page.locator('input[type="number"]');
    await agrInputs.nth(1).fill('1000');    // Livestock

    await clickNextTo(page, 7, 8);
    const dedInputs = page.locator('input[type="number"]');
    await dedInputs.nth(1).fill('500');     // Business Liabilities
    await dedInputs.nth(2).fill('200');     // Taxes Owed
    await dedInputs.nth(3).fill('300');     // Personal Debts

    await clickNextTo(page, 8, 9);

    // cash=1500, gold=0, inv=3000, biz=2000, livestock=1000
    // ded=1000 (bizLiab+taxes+personal)
    // grossStd = 1500+0+3000+2000+1000 = 7500
    // netStd = 7500 - 1000 = 6500
    // net = 7500 - 1000 = 6500 (no crops)
    // Zakat = 6500 × 2.5% = $162.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$162.50').first()).toBeVisible();
  });

});

test.describe('P1 — Feature Coverage (Currencies)', () => {

  test('REG-013: GBP currency — symbol, FX, Nisab', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('GBP');

    // Verify FX badge
    await expect(page.getByText(/FX: 1 USD ≈ 0.79 GBP/)).toBeVisible();
    // Nisab "Based on" text: silverLocal = 0.83, so "612.36g silver @ £0.83/g"
    await expect(page.getByText(/612\.36g silver @ £0\.83\/g/)).toBeVisible();

    // Enter bank balance and go to results
    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('1000');
    await clickNextTo(page, 3, 9);

    // Verify results show £ and GBP
    await expect(page.getByText('£ GBP')).toBeVisible();
  });

  test('REG-014: EUR currency E2E', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('EUR');

    await expect(page.getByText(/FX: 1 USD ≈ 0.92 EUR/)).toBeVisible();
    // Nisab "Based on": silverLocal = 0.97
    await expect(page.getByText(/612\.36g silver @ €0\.97\/g/)).toBeVisible();

    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('50000');
    await clickNextTo(page, 3, 9);

    await expect(page.getByText('€1,250.00').first()).toBeVisible();
    await expect(page.getByText('€ EUR')).toBeVisible();
  });

  test('REG-015: IDR — very large FX rate, no overflow', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('IDR');

    await expect(page.getByText(/FX: 1 USD ≈ 15800 IDR/)).toBeVisible();
    // Nisab "Based on": silverLocal = 16590
    await expect(page.getByText(/612\.36g silver @ Rp16590\/g/)).toBeVisible();

    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('50000000');
    await clickNextTo(page, 3, 9);

    // Zakat = 50,000,000 * 2.5% = 1,250,000
    await expect(page.getByText('Rp1,250,000.00').first()).toBeVisible();
    await expect(page.getByText('Rp IDR')).toBeVisible();
  });

  test('REG-016: SAR currency — symbol and FX', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('SAR');

    await expect(page.getByText(/FX: 1 USD ≈ 3.75 SAR/)).toBeVisible();
    // Nisab "Based on": silverLocal = 3.94
    await expect(page.getByText(/612\.36g silver @ ﷼3\.94\/g/)).toBeVisible();
  });

  test('REG-017: INR, MYR, BDT, TRY — symbol and FX spot checks', async ({ page }) => {
    const currencies = [
      { code: 'INR', symbol: '₹', rate: '83.5' },
      { code: 'MYR', symbol: 'RM', rate: '4.47' },
      { code: 'BDT', symbol: '৳', rate: '110' },
      { code: 'TRY', symbol: '₺', rate: '32' },
    ];
    // Start at step 1, then just switch currencies via dropdown
    await goToStep(page, 1);
    for (const cur of currencies) {
      // The currency dropdown on step 1 — find the one that has the current selection
      const currSelect = page.locator('select').nth(0);
      await currSelect.selectOption(cur.code);
      // Verify FX rate shown
      await expect(page.getByText(new RegExp(`FX: 1 USD ≈ ${cur.rate} ${cur.code}`))).toBeVisible();
    }
  });

  test('REG-018: CAD full E2E with gold weight', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('CAD');

    await clickNextTo(page, 1, 4);
    // Weight mode, 24K, grams — 50g gold bars (2nd weight input)
    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(1).fill('50');

    // goldLocal = Math.round(95*1.36*100)/100 = C$129.20/g
    // Bars value = 50 * 129.20 = C$6,460.00
    // Verify the calculated value shows C$6,460.00
    await expect(page.getByText('C$6,460.00', { exact: true })).toBeVisible();

    await clickNextTo(page, 4, 9);

    // Zakat = 6460 * 2.5% = C$161.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('C$161.50').first()).toBeVisible();
    await expect(page.getByText('C$ CAD')).toBeVisible();
  });

});

test.describe('P1 — Feature Coverage (Balance & Flow)', () => {

  test('REG-019: Hijri calendar with balances + PDF', async ({ page }) => {
    await goToStep(page, 2);
    // Switch to Hijri calendar
    await page.getByText('Hijri (Muharram').click();
    // Select manual entry
    await page.getByText('Manual Entry').click();

    // Verify Hijri month labels (exact match to avoid toggle label collision)
    await expect(page.getByText('Muharram', { exact: true })).toBeVisible();
    await expect(page.getByText('Ramadan', { exact: true })).toBeVisible();
    await expect(page.getByText('Dhul Hijjah', { exact: true })).toBeVisible();

    // Fill 12 months with $5,000 each
    const balInputs = page.locator('input[type="number"]');
    for (let i = 0; i < 12; i++) {
      await balInputs.nth(i).fill('5000');
    }

    // Navigate to cash, enter bank, go to results
    await clickNextTo(page, 2, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('20000');
    await clickNextTo(page, 3, 9);

    // Open PDF and verify Hijri month names
    const html = await getPdfHtml(page);
    expect(html).toContain('Muharram');
    expect(html).toContain('Ramadan');
    expect(html).toContain('Dhul Hijjah');
    expect(html).toContain('12-Month Balance');
  });

  test('REG-020: balance tracker skip (no entry)', async ({ page }) => {
    // Go to step 2, do NOT choose manual or upload, just click Next
    await goToStep(page, 2);
    await clickNextTo(page, 2, 3);

    // Enter $50k bank
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('50000');
    await clickNextTo(page, 3, 9);

    // No hawl check, no adjustment
    // Zakat = 50,000 × 2.5% = $1,250.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$1,250.00').first()).toBeVisible();
    // No "Cash adjusted to 12-month minimum" text
    await expect(page.getByText(/Cash adjusted to 12-month minimum/)).toHaveCount(0);
    // No "Hawl" status on results page adjustment section
    await expect(page.getByText(/Adjusted calculation basis/)).toHaveCount(0);

    // PDF should NOT contain balance tracker section
    const html = await getPdfHtml(page);
    expect(html).not.toContain('12-Month Balance');
  });

});

// ============================================================
// BATCH 3: P1 continued + UI (REG-021 to REG-030)
// ============================================================

test.describe('P1 — Feature Coverage (Advanced)', () => {

  test('REG-021: Column mapper CSV flow (auto-detect fails)', async ({ page }) => {
    await goToUpload(page);
    // CSV with 4 non-standard headers — none match date/balance/time/posted/closing/amount
    const csv = [
      'Ref,Period,Category,Value',
      '001,2025-03-15,Savings,5000',
      '002,2025-05-15,Savings,5200',
      '003,2025-07-15,Savings,5100',
      '004,2025-09-15,Savings,5300',
      '005,2025-11-15,Savings,5500',
      '006,2026-01-15,Savings,5400',
    ].join('\n');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    });
    // Mapper UI should appear (auto-detect failed for 4-column non-standard headers)
    await expect(page.getByText('Map your columns')).toBeVisible();
    await expect(page.getByText('Quick column mapping')).toBeVisible();
    await expect(page.getByText('Preview (first 3 rows)')).toBeVisible();

    // Default mapping: date=headers[0]="Ref", balance=headers[3]="Value"
    // Change date column to "Period"
    const selects = page.locator('select');
    await selects.nth(0).selectOption('Period');
    // Balance already defaults to "Value" (last column) — leave it

    // Click Apply
    await page.getByRole('button', { name: /Apply & Calculate Balances/ }).click();

    // Balances should be parsed — 6 rows across 6 months
    await expect(page.getByText(/across 6 months/)).toBeVisible();
    const monthInputs = page.locator('input[type="number"]');
    await expect(monthInputs.nth(0)).toHaveValue('5000');
  });

  test('REG-022: Custom Nisab — persist and revert', async ({ page }) => {
    await goToStep(page, 1);
    // Check "Override manually" checkbox
    await page.getByLabel('Override manually').check();
    // Fill custom nisab = $5,000
    const nisabInput = page.locator('input[type="number"]').first();
    await nisabInput.fill('5000');
    await expect(page.getByText(/Enter the Nisab threshold/)).toBeVisible();

    // Navigate to cash, enter bank=$10k, then to results
    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('10000');
    await clickNextTo(page, 3, 9);

    // Results should show "Custom override" in calculation details
    await expect(page.getByText('Custom override')).toBeVisible();

    // Reload — verify custom nisab persists in localStorage
    await page.reload();
    const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('zakatbuddy-state')));
    expect(saved.customNisab).toBe(5000);

    // Navigate back to step 1 via Recalculate
    await page.getByRole('button', { name: /Recalculate/ }).click();
    // Uncheck the override checkbox
    await page.getByLabel('Override manually').uncheck();
    // Verify auto nisab restored — "Based on" text appears (only when custom is null)
    await expect(page.getByText(/612\.36g silver @ \$1\.05\/g/)).toBeVisible();
  });

  test('REG-023: Weight unit round-trip preserves precision', async ({ page }) => {
    await goToStep(page, 4);
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('10');
    // Category total = 10g × $95/g = $950.00
    await expect(page.getByText('$950.00', { exact: true })).toBeVisible();

    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    // grams → tola
    await unitSelect.selectOption('tola');
    const tolaVal = parseFloat(await weightInput.inputValue());
    expect(tolaVal).toBeCloseTo(10 / 11.664, 2);
    // tola → troy oz
    await unitSelect.selectOption('oz');
    const ozVal = parseFloat(await weightInput.inputValue());
    expect(ozVal).toBeCloseTo(10 / 31.1035, 2);
    // troy oz → grams (round-trip)
    await unitSelect.selectOption('g');
    const gramVal = parseFloat(await weightInput.inputValue());
    expect(gramVal).toBeCloseTo(10, 1);

    // Category total preserved
    await expect(page.getByText('$950.00', { exact: true })).toBeVisible();
  });

  test('REG-024: Livestock field E2E', async ({ page }) => {
    // Bank=$1k + Livestock=$5k, no crops → (1k+5k) × 2.5% = $150.00
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('1000');

    await clickNextTo(page, 3, 7);
    const agrInputs = page.locator('input[type="number"]');
    // Step 7 number inputs: nth(0)=crops, nth(1)=livestock
    await agrInputs.nth(1).fill('5000');

    await clickNextTo(page, 7, 9);

    // Livestock at standard 2.5% rate
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$150.00').first()).toBeVisible();
  });

  test('REG-025: API fallback prices (both APIs fail)', async ({ page }) => {
    // Mock both metal price APIs to fail BEFORE loading the page
    await page.route('**/api.metalpriceapi.com/**', route => route.fulfill({ status: 500 }));
    await page.route('**/data-asg.goldprice.org/**', route => route.fulfill({ status: 500 }));
    await page.goto('/');

    // Step 0: Verify fallback price badges (amber "Approx." instead of green "Live")
    // Fallback: gold=$159/g, silver=$2.67/g
    await expect(page.getByText(/Approx\. Gold: \$159\/g/)).toBeVisible();
    await expect(page.getByText(/Approx\. Silver: \$2\.67\/g/)).toBeVisible();

    // Navigate to step 1
    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();

    // Verify "Approximate metal prices" badge on Nisab section
    await expect(page.getByText('Approximate metal prices')).toBeVisible();
    // Nisab with fallback: 612.36g × $2.67/g
    await expect(page.getByText(/612\.36g silver @ \$2\.67\/g/)).toBeVisible();
  });

});

test.describe('P1 — Feature Coverage (UI)', () => {

  test('REG-026: Progress bar at each step', async ({ page }) => {
    await goToStep(page, 1);
    const expected = [
      { step: 1, pct: '13%' },
      { step: 2, pct: '25%' },
      { step: 3, pct: '38%' },
      { step: 4, pct: '50%' },
      { step: 5, pct: '63%' },
      { step: 6, pct: '75%' },
      { step: 7, pct: '88%' },
      { step: 8, pct: '100%' },
    ];
    for (const { step, pct } of expected) {
      await expect(page.getByText(`Step ${step} of 8`)).toBeVisible();
      await expect(page.getByText(pct, { exact: true })).toBeVisible();
      if (step < 8) {
        await page.getByRole('button', { name: /Next/ }).click();
      }
    }
    // Step 9: no progress bar
    await page.getByRole('button', { name: /Calculate Zakat/ }).click();
    await expect(page.getByText(/Step \d+ of 8/)).toHaveCount(0);
  });

  test('REG-027: Feature badges on welcome', async ({ page }) => {
    await goToStep(page, 0);
    const badges = [
      '4 Madhabs', 'Gold & Silver by Weight', 'Full Asset Coverage',
      '12-Month Balance Tracking', 'PDF Report', 'CSV Upload',
      '12 Currencies', 'Live Gold & Silver Prices', 'Private & Free',
      'Auto-Save Progress', 'Educational Tooltips', 'Hawl Tracking',
    ];
    for (const badge of badges) {
      await expect(page.getByText(badge).first()).toBeVisible();
    }
  });

  test('REG-028: Ramadan countdown display', async ({ page }) => {
    await goToStep(page, 0);
    // RAMADAN_START = 2026-02-17, today ≈ 2026-02-10
    // Countdown shows days:hours with "until Ramadan" label
    await expect(page.getByText('days', { exact: true })).toBeVisible();
    await expect(page.getByText('hours', { exact: true })).toBeVisible();
    await expect(page.getByText(/until Ramadan/)).toBeVisible();
    await expect(page.getByText(/Calculate your Zakat before Ramadan/)).toBeVisible();
  });

  test('REG-029: Tooltip visibility on asset steps', async ({ page }) => {
    // Step 3: Cash — hover over "Cash on Hand" tooltip icon
    await goToStep(page, 3);
    const cashTip = page.locator('label').filter({ hasText: 'Cash on Hand' }).locator('span').first();
    await cashTip.hover();
    // Tooltip text should appear
    await expect(page.getByText('Include all physical cash at home')).toBeVisible();
    // Hover away — tooltip dismisses (mouseLeave)
    await page.locator('label').filter({ hasText: 'Bank Accounts' }).hover();
    await expect(page.getByText('Include all physical cash at home')).toHaveCount(0);

    // Step 7: Agriculture — hover livestock tooltip
    await clickNextTo(page, 3, 7);
    await expect(page.getByText('Agriculture & Livestock')).toBeVisible();
    const livestockTip = page.locator('label').filter({ hasText: 'Livestock Value' }).locator('span').first();
    await livestockTip.hover();
    await expect(page.getByText(/Only applies to freely grazing/)).toBeVisible();
  });

  test('REG-030: Mobile viewport rendering (375x812)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // Step 0: welcome
    await goToStep(page, 0);
    let overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await expect(page.getByRole('heading', { name: 'ZakatBuddy' })).toBeVisible();

    // Step 3: form with inputs
    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
    await page.getByRole('button', { name: /Next/ }).click();
    await page.getByRole('button', { name: /Next/ }).click();
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('10000');
    overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // Step 9: results
    await clickNextTo(page, 3, 9);
    overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
  });

});

// ============================================================
// BATCH 4: P2 — Edge Cases (REG-031 to REG-040)
// ============================================================

test.describe('P2 — Edge Cases (PDF Variants)', () => {

  test('REG-031: PDF with agricultural Zakat', async ({ page }) => {
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('30000');   // Bank Accounts

    await clickNextTo(page, 3, 7);
    const agrInputs = page.locator('input[type="number"]');
    await agrInputs.nth(0).fill('10000');    // Crops (irrigated by default = 5%)

    await clickNextTo(page, 7, 9);

    // stdZ=30000×2.5%=$750, agrZ=10000×5%=$500, total=$1,250.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$1,250.00').first()).toBeVisible();

    const html = await getPdfHtml(page);
    expect(html).toContain('agricultural Zakat of');
    expect(html).toContain('$500.00');
    expect(html).toContain('Crops');
    expect(html).toContain('5% (irrigated)');
  });

  test('REG-032: PDF with Hawl broken', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    // 12 months: most at $5,000, month 6 at $100 (below nisab $642.98)
    for (let i = 0; i < 12; i++) {
      await balInputs.nth(i).fill(i === 5 ? '100' : '5000');
    }

    await clickNextTo(page, 2, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('20000');
    await clickNextTo(page, 3, 9);

    // minBal=$100, minTotalWealth=$100 < nisab → hawlBroken=true
    const html = await getPdfHtml(page);
    expect(html).toContain('Hawl Not Complete');
    expect(html).toContain('Broken');
    expect(html).toContain('Wealth dropped below Nisab');
  });

  test('REG-033: PDF with Below Nisab', async ({ page }) => {
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(0).fill('100');     // Cash on Hand = $100
    await clickNextTo(page, 3, 9);

    // net=$100 < nisab=$642.98
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();

    const html = await getPdfHtml(page);
    expect(html).toContain('Below Nisab');
    expect(html).toContain('$100.00');
    expect(html).toContain('below Nisab of');
    expect(html).toContain('$642.98');
  });

  test('REG-034: PDF with non-USD currency (GBP)', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('GBP');

    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('50000');
    await clickNextTo(page, 3, 9);

    const html = await getPdfHtml(page);
    expect(html).toContain('GBP');
    expect(html).toContain('£');
    expect(html).toContain('converted from USD');
  });

  test('REG-035: PDF with custom Nisab', async ({ page }) => {
    await goToStep(page, 1);
    await page.getByLabel('Override manually').check();
    const nisabInput = page.locator('input[type="number"]').first();
    await nisabInput.fill('2000');

    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('5000');
    await clickNextTo(page, 3, 9);

    const html = await getPdfHtml(page);
    expect(html).toContain('Custom override');
    expect(html).toContain('$2,000.00');
  });

  test('REG-036: PDF with livestock', async ({ page }) => {
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('5000');    // Bank

    await clickNextTo(page, 3, 7);
    const agrInputs = page.locator('input[type="number"]');
    await agrInputs.nth(1).fill('3000');     // Livestock

    await clickNextTo(page, 7, 9);

    const html = await getPdfHtml(page);
    expect(html).toContain('Livestock');
    expect(html).toContain('$3,000.00');
    expect(html).toContain('2.5%');
  });

});

test.describe('P2 — Edge Cases (UI & Calculation)', () => {

  test('REG-037: Hanbali jewelry UI (no exempt banner)', async ({ page }) => {
    await goToStep(page, 1);
    await page.getByText('Hanbali').click();
    await clickNextTo(page, 1, 4);

    // No exempt banner for Hanbali (only Shafi'i/Maliki get exemption)
    await expect(page.getByText(/regularly worn gold jewelry is exempt/)).toHaveCount(0);
    await expect(page.getByText('Gold Jewelry (stored only)')).toHaveCount(0);
    await expect(page.getByText('Gold Jewelry').first()).toBeVisible();

    // Fill 100g jewelry — included in Zakat (not exempt)
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('100');
    await clickNextTo(page, 4, 9);

    // 100g × $95/g = $9,500 × 2.5% = $237.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$237.50').first()).toBeVisible();
  });

  test('REG-038: Closing balance type affects min-balance calculation', async ({ page }) => {
    await goToStep(page, 2);
    // Switch to Closing balance type
    await page.getByText(/📅 Closing/).click();
    await expect(page.getByText('End-of-month balance')).toBeVisible();

    await page.getByText('Manual Entry').click();
    await expect(page.getByText(/Enter closing balance for each month/)).toBeVisible();

    // Enter varying closing balances — minimum is $3,000
    const balances = [8000, 7000, 6000, 5000, 4000, 3000, 4000, 5000, 6000, 7000, 8000, 9000];
    const balInputs = page.locator('input[type="number"]');
    for (let i = 0; i < 12; i++) {
      await balInputs.nth(i).fill(String(balances[i]));
    }

    await clickNextTo(page, 2, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('20000');
    await clickNextTo(page, 3, 9);

    // minBal=$3,000, cashForCalc=min(20k,3k)=$3,000, Zakat=$75.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$75.00').first()).toBeVisible();
    await expect(page.getByText(/Cash adjusted to 12-month minimum/)).toBeVisible();
  });

  test('REG-039: Average balance type with CSV', async ({ page }) => {
    await goToUpload(page);
    // CSV with multiple entries per month (Mar/Apr/May have 2-3 entries)
    const csv = [
      'Date,Balance',
      '2025-03-01,4000', '2025-03-15,5000', '2025-03-28,6000',
      '2025-04-10,3000', '2025-04-20,5000',
      '2025-05-05,4500', '2025-05-25,5500',
      '2025-06-15,4000', '2025-07-15,5000', '2025-08-15,4800',
      '2025-09-15,5200', '2025-10-15,4600', '2025-11-15,5400',
      '2025-12-15,4700', '2026-01-15,5100', '2026-02-15,4900',
    ].join('\n');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'multi.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    });
    await expect(page.getByText(/Parsed.*across 12 months/)).toBeVisible();

    // Default is Minimum — Mar min(4000,5000,6000)=4000
    const monthInputs = page.locator('input[type="number"]');
    await expect(monthInputs.nth(0)).toHaveValue('4000');

    // Switch to Average (first match = balance type button, second = comparison card)
    await page.getByText(/📊 Average/).first().click();
    await expect(page.getByText('Monthly average')).toBeVisible();

    // Mar avg=(4000+5000+6000)/3=5000, Apr avg=(3000+5000)/2=4000, May avg=(4500+5500)/2=5000
    await expect(monthInputs.nth(0)).toHaveValue('5000');
    await expect(monthInputs.nth(1)).toHaveValue('4000');
    await expect(monthInputs.nth(2)).toHaveValue('5000');
  });

  test('REG-040: Switching madhab mid-calc preserves gold data', async ({ page }) => {
    // Hanafi (default) → fill gold on step 4
    await goToStep(page, 4);
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('22');
    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(0).fill('50');    // Gold Jewelry (50g)
    await weightInputs.nth(1).fill('20');    // Gold Bars (20g)

    // Go back to step 1, switch to Maliki
    await clickBackTo(page, 4, 1);
    await page.getByText('Maliki').click();

    // Forward to step 4 — verify data preserved
    await clickNextTo(page, 1, 4);
    await expect(page.getByText(/22K purity/)).toBeVisible();
    const restoredWeights = page.locator('input[type="number"]');
    await expect(restoredWeights.nth(0)).toHaveValue('50');
    await expect(restoredWeights.nth(1)).toHaveValue('20');

    // Maliki exempt banner now visible
    await expect(page.getByText(/regularly worn gold jewelry is exempt/)).toBeVisible();

    // Go to results — jewelry exempt, only bars counted
    await clickNextTo(page, 4, 9);

    // bars = 20g × $95/g = $1,900 × 2.5% = $47.50 (jewelry exempt)
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$47.50').first()).toBeVisible();
  });

});

// ============================================================
// BATCH 5: P2 continued + P3 — UI/Cosmetic (REG-041 to REG-050)
// ============================================================

test.describe('P2 — Edge Cases (continued)', () => {

  test('REG-041: Value mode with Shafi\'i exemption', async ({ page }) => {
    await goToStep(page, 1);
    await page.getByText("Shafi'i").click();
    await clickNextTo(page, 1, 4);

    // Switch to value mode
    await page.getByText('Enter by Value').click();
    const goldInputs = page.locator('input[type="number"]');
    await goldInputs.nth(0).fill('8000');    // Gold Jewelry (exempt)
    await goldInputs.nth(1).fill('2000');    // Gold Bars
    await goldInputs.nth(2).fill('500');     // Silver

    await clickNextTo(page, 4, 9);

    // jewelry exempt → gold = 0 + 2000 + 500 = $2,500
    // Zakat = $2,500 × 2.5% = $62.50
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$62.50').first()).toBeVisible();
    await expect(page.getByText('Worn exempt')).toBeVisible();
  });

  test('REG-042: All four deduction fields reduce Zakat', async ({ page }) => {
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('100000');   // Bank = $100k

    await clickNextTo(page, 3, 8);
    const dedInputs = page.locator('input[type="number"]');
    await dedInputs.nth(0).fill('10000');     // Short-term Debts
    await dedInputs.nth(1).fill('5000');      // Business Liabilities
    await dedInputs.nth(2).fill('3000');      // Taxes Owed
    await dedInputs.nth(3).fill('2000');      // Personal Debts

    await clickNextTo(page, 8, 9);

    // ded = 10k+5k+3k+2k = $20k, net = $80k, Zakat = $2,000.00
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$2,000.00').first()).toBeVisible();
    await expect(page.getByText('$20,000.00').first()).toBeVisible();
  });

  test('REG-043: Hijri calendar — all 12 month labels', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Hijri (Muharram').click();
    await page.getByText('Manual Entry').click();

    const months = [
      'Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani',
      'Jumada al-Ula', 'Jumada al-Thani', 'Rajab', "Sha'ban",
      'Ramadan', 'Shawwal', "Dhul Qi'dah", 'Dhul Hijjah',
    ];
    for (const month of months) {
      await expect(page.getByText(month, { exact: true })).toBeVisible();
    }
  });

  test('REG-044: Weight/value mode switch preserves karat', async ({ page }) => {
    await goToStep(page, 4);
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('21');
    await expect(page.getByText(/21K purity/)).toBeVisible();
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('10');

    // Value mode — karat and unit dropdowns disappear
    await page.getByText('Enter by Value').click();
    await expect(page.locator('select').filter({ hasText: '21K' })).toHaveCount(0);
    await expect(page.locator('select').filter({ hasText: 'Grams' })).toHaveCount(0);

    // Back to weight mode — 21K and 10g preserved
    await page.getByText('Enter by Weight').click();
    await expect(page.locator('select').filter({ hasText: '21K' }).first()).toBeVisible();
    await expect(page.getByText(/21K purity/)).toBeVisible();
    await expect(page.locator('input[type="number"]').first()).toHaveValue('10');
  });

});

test.describe('P3 — UI/Cosmetic', () => {

  test('REG-045: PDF disclaimer for fallback prices', async ({ page }) => {
    // Mock both APIs to FAIL (can't use goToStep which mocks success)
    await page.route('**/api.metalpriceapi.com/**', route => route.fulfill({ status: 500 }));
    await page.route('**/data-asg.goldprice.org/**', route => route.fulfill({ status: 500 }));
    await page.goto('/');

    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
    await page.getByRole('button', { name: /Next/ }).click(); // 1→2
    await page.getByRole('button', { name: /Next/ }).click(); // 2→3
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('5000');
    await clickNextTo(page, 3, 9);

    const html = await getPdfHtml(page);
    expect(html).toContain('approximate and may not reflect current market rates');
    expect(html).not.toContain('fetched live');
  });

  test('REG-046: Results disclaimer for non-USD', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('EUR');

    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('5000');
    await clickNextTo(page, 3, 9);

    await expect(page.getByText(/Exchange rates for EUR are approximate/)).toBeVisible();
  });

  test('REG-047: Nisab dropdown shows FX-adjusted prices', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('INR');

    // Nisab standard select is 2nd dropdown on step 1
    const nisabSelect = page.locator('select').nth(1);

    // silverLocal = Math.round(1.05*83.5*100)/100 = 87.68
    // silverNisab = 612.36 × 87.68 ≈ ₹53,691.72
    const silverOpt = await nisabSelect.locator('option[value="silver"]').textContent();
    expect(silverOpt).toMatch(/53,691/);

    // goldLocal = Math.round(95*83.5*100)/100 = 7932.50
    // goldNisab = 87.48 × 7932.50 ≈ ₹693,935.10
    const goldOpt = await nisabSelect.locator('option[value="gold"]').textContent();
    expect(goldOpt).toMatch(/693,935/);
  });

  test('REG-048: Gold weight "based on" text shows non-USD symbol', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('GBP');

    await clickNextTo(page, 1, 4);
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('10');

    // goldLocal = Math.round(95*0.79*100)/100 = £75.05/g
    const calcText = await page.getByText(/based on/).first().textContent();
    expect(calcText).toMatch(/£75\.05/);
  });

  test('REG-049: Step nav labels match content', async ({ page }) => {
    const expected = [
      { step: 1, label: 'Settings' },
      { step: 2, label: 'Balance Tracker' },
      { step: 3, label: 'Cash' },
      { step: 4, label: 'Gold & Silver' },
      { step: 5, label: 'Investments' },
      { step: 6, label: 'Business' },
      { step: 7, label: 'Agriculture' },
      { step: 8, label: 'Deductions' },
    ];
    await goToStep(page, 1);
    for (const { step, label } of expected) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
      if (step < 8) {
        await page.getByRole('button', { name: /Next/ }).click();
      }
    }
  });

  test('REG-050: Donation section NOT present (removed)', async ({ page }) => {
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('10000');
    await clickNextTo(page, 3, 9);

    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText(/Stripe/i)).toHaveCount(0);
    await expect(page.getByText(/donate/i)).toHaveCount(0);
    await expect(page.getByText(/donation/i)).toHaveCount(0);
  });

});

// ============================================================
// BATCH 6: Gap Coverage (REG-051 to REG-053)
// ============================================================

test.describe('P0 — Maliki Madhab', () => {

  test('REG-051: Maliki full E2E — jewelry exempt, bars + bank counted', async ({ page }) => {
    await goToStep(page, 1);
    await page.getByText('Maliki').click();

    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('10000');   // Bank

    await clickNextTo(page, 3, 4);
    // Exempt banner visible for Maliki
    await expect(page.getByText(/regularly worn gold jewelry is exempt/)).toBeVisible();
    await expect(page.getByText(/Maliki/)).toBeVisible();

    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(0).fill('100');   // Gold Jewelry (100g, exempt)
    await weightInputs.nth(1).fill('50');    // Gold Bars (50g, counted)

    await clickNextTo(page, 4, 9);

    // Jewelry exempt → only bars: 50g × $95/g = $4,750
    // Bank = $10,000, total = $14,750
    // Zakat = $14,750 × 2.5% = $368.75
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$368.75').first()).toBeVisible();
    await expect(page.getByText('Worn exempt')).toBeVisible();
  });

});

test.describe('P1 — Recalculate Flow', () => {

  test('REG-052: Recalculate preserves all settings and asset data', async ({ page }) => {
    // Set non-default settings
    await goToStep(page, 1);
    await page.getByText("Shafi'i").click();
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('GBP');

    // Enter assets across multiple steps
    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('20000');   // Bank

    await clickNextTo(page, 3, 4);
    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(1).fill('30');    // Gold Bars

    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();

    // Click Recalculate
    await page.getByRole('button', { name: /Recalculate/ }).click();

    // Verify we're on step 1
    await expect(page.getByText('Step 1 of 8')).toBeVisible();

    // Settings preserved: Shafi'i selected, GBP selected
    const currValue = await page.locator('select').nth(0).inputValue();
    expect(currValue).toBe('GBP');

    // Navigate forward — assets preserved
    await clickNextTo(page, 1, 3);
    await expect(page.locator('input[type="number"]').nth(1)).toHaveValue('20000');

    await clickNextTo(page, 3, 4);
    await expect(page.locator('input[type="number"]').nth(1)).toHaveValue('30');
  });

  test('REG-053: Custom Nisab + GBP currency E2E', async ({ page }) => {
    await goToStep(page, 1);

    // Select GBP
    const currSelect = page.locator('select').nth(0);
    await currSelect.selectOption('GBP');

    // Enable custom Nisab override
    await page.getByLabel('Override manually').check();
    const nisabInput = page.locator('input[type="number"]').first();
    await nisabInput.fill('3000');

    // Enter bank balance
    await clickNextTo(page, 1, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('10000');
    await clickNextTo(page, 3, 9);

    // Results: Custom override shown with £ symbol
    await expect(page.getByText('Custom override')).toBeVisible();
    await expect(page.getByText('£10,000.00').first()).toBeVisible();
    // Zakat = £10,000 × 2.5% = £250.00
    await expect(page.getByText('£250.00').first()).toBeVisible();
    await expect(page.getByText('£ GBP')).toBeVisible();

    // PDF also shows custom override + GBP
    const html = await getPdfHtml(page);
    expect(html).toContain('Custom override');
    expect(html).toContain('GBP');
    expect(html).toContain('£');
  });

});

// ============================================================
// BATCH 7: Auto-Fill Guard Conditions (REG-054 to REG-055)
// ============================================================

test.describe('P1 — Auto-Fill Guard Conditions', () => {

  test('REG-054: auto-fill does not trigger when Step 2 has no balances', async ({ page }) => {
    // Go to Step 2, do NOT enter any balances, click Next
    await goToStep(page, 2);
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('Cash & Savings')).toBeVisible();

    // Bank Accounts should be empty (no auto-fill)
    const bankInput = page.locator('input[type="number"]').nth(1);
    await expect(bankInput).toHaveValue('');

    // No hint text
    await expect(page.getByText(/Pre-filled from your Balance Tracker/)).toHaveCount(0);
  });

  test('REG-055: auto-fill picks most recent month with data', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    // Only fill months 0 and 11 — month 11 should win
    await balInputs.nth(0).fill('3000');
    await balInputs.nth(11).fill('9000');

    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('Cash & Savings')).toBeVisible();

    // Should use month 11 ($9,000), not month 0 ($3,000)
    const bankInput = page.locator('input[type="number"]').nth(1);
    await expect(bankInput).toHaveValue('9000');
    await expect(page.getByText(/Pre-filled from your Balance Tracker/)).toBeVisible();
  });

});
