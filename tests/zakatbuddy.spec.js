import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';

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

// Mock metal price APIs to avoid flaky network-dependent tests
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

// Helper: navigate from step 0 to a target step
async function goToStep(page, targetStep) {
  await page.goto('/');
  await mockAPIs(page);
  await page.reload();
  if (targetStep === 0) return;

  // Step 0 → 1
  await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
  if (targetStep === 1) return;

  // Step 1 → 2
  await page.getByRole('button', { name: /Next/ }).click();
  if (targetStep === 2) return;

  // Steps 2 → targetStep
  for (let s = 2; s < targetStep; s++) {
    await page.getByRole('button', { name: s === 8 ? /Calculate Zakat/ : /Next/ }).click();
  }
}

// Helper: navigate from current step forward to target
async function clickNextTo(page, fromStep, toStep) {
  for (let s = fromStep; s < toStep; s++) {
    await page.getByRole('button', { name: s === 8 ? /Calculate Zakat/ : /Next/ }).click();
  }
}

// Helper: navigate backward
async function clickBackTo(page, fromStep, toStep) {
  for (let s = fromStep; s > toStep; s--) {
    await page.getByRole('button', { name: /Back/ }).click();
  }
}

// Helper: navigate to step 2 and click "Upload Statement"
async function goToUpload(page) {
  await goToStep(page, 2);
  await page.getByText('Upload Statement').click();
}

// ============================================================
// 1. WELCOME
// ============================================================
test.describe('Welcome', () => {
  test.beforeEach(async ({ page }) => {
    await mockAPIs(page);
    await page.goto('/');
  });

  test('TC-001: app loads with ZakatBuddy title', async ({ page }) => {
    await expect(page.locator('h1')).toContainText('ZakatBuddy');
  });

  test('TC-002: metal prices display with currency codes', async ({ page }) => {
    // Merged: TC-002 + TC-097 + TC-098
    await expect(page.getByText(/Gold:/)).toBeVisible();
    await expect(page.getByText(/Silver:/)).toBeVisible();
    await expect(page.getByText(/Gold:.*\(USD\)/)).toBeVisible();
    await expect(page.getByText(/Silver:.*\(USD\)/)).toBeVisible();
  });

  test('TC-003: Begin Calculation navigates to step 1', async ({ page }) => {
    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
    await expect(page.getByText('Settings', { exact: true })).toBeVisible();
  });
});

// ============================================================
// 2. SETTINGS
// ============================================================
test.describe('Settings', () => {
  test.beforeEach(async ({ page }) => {
    await goToStep(page, 1);
  });

  test('TC-004: settings page displays all control options', async ({ page }) => {
    // Merged: TC-004 + TC-005 + TC-009
    // 4 madhabs
    await expect(page.getByText('Hanafi')).toBeVisible();
    await expect(page.getByText("Shafi'i")).toBeVisible();
    await expect(page.getByText('Maliki')).toBeVisible();
    await expect(page.getByText('Hanbali')).toBeVisible();
    // 12 currencies
    const select = page.locator('select').filter({ hasText: 'USD' });
    const options = select.locator('option');
    await expect(options).toHaveCount(12);
    for (const code of ['USD', 'GBP', 'EUR', 'CAD', 'AED', 'SAR', 'PKR', 'INR', 'MYR', 'BDT', 'IDR', 'TRY']) {
      await expect(select.locator(`option:has-text("${code}")`)).toBeAttached();
    }
    // Nisab dropdown shows formatted gold/silver prices
    const nisabSelect = page.locator('select').filter({ hasText: /Silver/ });
    await expect(nisabSelect.locator('option[value="silver"]')).toContainText('$642');
    await expect(nisabSelect.locator('option[value="gold"]')).toContainText('$8,310');
  });

  test('TC-005: selecting non-USD currency updates symbols and shows FX info', async ({ page }) => {
    // Merged: TC-006 + TC-010
    const select = page.locator('select').filter({ hasText: 'USD' });
    await select.selectOption('PKR');
    await expect(select).toHaveValue('PKR');
    await expect(page.locator('select option:checked').first()).toContainText('₨');
    // FX badge with rate
    await expect(page.getByText(/FX: 1 USD ≈ 278 PKR/)).toBeVisible();
    // Conversion info box
    await expect(page.getByText(/approximate exchange rate/)).toBeVisible();
  });

  test('TC-006: Next button advances to step 2', async ({ page }) => {
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('12-Month Balance Tracker')).toBeVisible();
  });

  test('TC-007: live price source badge shown', async ({ page }) => {
    await expect(page.getByText('Live metal prices')).toBeVisible();
  });

  test('TC-008: Hijri/Gregorian toggle changes month labels', async ({ page }) => {
    // Navigate to step 2 for month labels
    await page.getByRole('button', { name: /Next/ }).click();
    await page.getByText('Manual Entry').click();
    await expect(page.getByText('March 2025')).toBeVisible();
    await expect(page.getByText('Safar', { exact: true })).not.toBeVisible();
    // Switch to Hijri
    await page.getByText(/Hijri.*Muharram/).click();
    await expect(page.getByText('Muharram', { exact: true })).toBeVisible();
    await expect(page.getByText('Safar', { exact: true })).toBeVisible();
    await expect(page.getByText('March 2025')).not.toBeVisible();
    // Switch back to English
    await page.getByText(/English.*Mar 2025/).click();
    await expect(page.getByText('March 2025')).toBeVisible();
    await expect(page.getByText('Safar', { exact: true })).not.toBeVisible();
  });
});

// ============================================================
// 3. BALANCE TRACKER
// ============================================================
test.describe('Balance Tracker', () => {
  test('TC-009: balance tracker displays month inputs and balance type selector', async ({ page }) => {
    // Merged: TC-012 + TC-013
    await goToStep(page, 2);
    // Balance type buttons
    await expect(page.getByText(/📉 Minimum/)).toBeVisible();
    await expect(page.getByText(/📅 Closing/)).toBeVisible();
    await expect(page.getByText(/📊 Average/)).toBeVisible();
    // Manual entry shows 12 inputs
    await page.getByText('Manual Entry').click();
    const inputs = page.locator('input[type="number"]');
    await expect(inputs).toHaveCount(12);
  });
});

// ============================================================
// 3b. AUTO-FILL (Step 2 → Step 3)
// ============================================================
test.describe('Auto-Fill (Step 2 → Step 3)', () => {
  test('TC-068: auto-fill Step 3 bank from Step 2 manual balances', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    // Fill all 12 months with $5,300 — minBal = $5,300, no adjustment
    for (let i = 0; i < 12; i++) await balInputs.nth(i).fill('5300');

    // Navigate to Step 3
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('Cash & Savings')).toBeVisible();

    // Bank Accounts should be auto-filled with $5,300 (month 11, most recent)
    const bankInput = page.locator('input[type="number"]').nth(1);
    await expect(bankInput).toHaveValue('5300');

    // Hint text visible
    await expect(page.getByText(/Pre-filled from your Balance Tracker/)).toBeVisible();

    // Zakat calculation uses auto-filled value: $5,300 × 2.5% = $132.50
    // minBal = $5,300 (all months same), no adjustment
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$132.50').first()).toBeVisible();
  });

  test('TC-069: auto-fill hint disappears when user edits bank field', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    for (let i = 0; i < 12; i++) await balInputs.nth(i).fill('6000');

    // Navigate to Step 3 — auto-fill triggers
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('Cash & Savings')).toBeVisible();

    // Hint visible
    await expect(page.getByText(/Pre-filled from your Balance Tracker/)).toBeVisible();
    const bankInput = page.locator('input[type="number"]').nth(1);
    await expect(bankInput).toHaveValue('6000');

    // Edit the value — hint should disappear
    await bankInput.fill('10000');
    await expect(page.getByText(/Pre-filled from your Balance Tracker/)).toHaveCount(0);

    // Value sticks after edit
    await expect(bankInput).toHaveValue('10000');
  });
});

// ============================================================
// 4. CSV UPLOAD
// ============================================================
test.describe('CSV Upload', () => {
  test('TC-010: CSV download buttons generate correct filenames', async ({ page }) => {
    // Merged: TC-014 + TC-015
    await goToUpload(page);
    // Template download
    let downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download CSV Template/ }).click();
    let download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('zakatbuddy-template.csv');
    // Sample download
    downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download Sample/ }).click();
    download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('zakatbuddy-sample.csv');
  });

  test('TC-011: CSV parsing handles complete and partial month data', async ({ page }) => {
    // Merged: TC-016 + TC-017
    await goToUpload(page);
    // Full 12-month CSV
    const fullCsv = [
      'Date,Balance',
      '2025-03-15,5000', '2025-04-15,4800', '2025-05-15,5200', '2025-06-15,4500',
      '2025-07-15,5100', '2025-08-15,4900', '2025-09-15,5300', '2025-10-15,4700',
      '2025-11-15,5500', '2025-12-15,4600', '2026-01-15,5400', '2026-02-15,4800',
    ].join('\n');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'balances.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(fullCsv),
    });
    await expect(page.getByText(/Parsed 12 transactions across 12 months/)).toBeVisible();
    const monthInputs = page.locator('input[type="number"]');
    await expect(monthInputs).toHaveCount(12);
    await expect(monthInputs.nth(0)).toHaveValue('5000');
    await expect(monthInputs.nth(11)).toHaveValue('4800');
    // Now test partial CSV (6 months) — clear localStorage and fresh page
    await page.evaluate(() => localStorage.clear());
    await goToUpload(page);
    const partialCsv = [
      'Date,Balance',
      '2025-03-15,5000', '2025-05-15,5200', '2025-07-15,5100',
      '2025-09-15,5300', '2025-11-15,5500', '2026-01-15,5400',
    ].join('\n');
    const fileInput2 = page.locator('input[type="file"]');
    await fileInput2.setInputFiles({
      name: 'partial.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(partialCsv),
    });
    await expect(page.getByText(/across 6 months/)).toBeVisible();
    await expect(monthInputs.nth(0)).toHaveValue('5000');
    await expect(monthInputs.nth(1)).toHaveValue('');
  });

  test('TC-012: invalid CSV data shows appropriate errors', async ({ page }) => {
    // Merged: TC-018 + TC-019
    await goToUpload(page);
    const fileInput = page.locator('input[type="file"]');
    // Negative values
    const negCsv = [
      'Date,Balance',
      '2025-03-15,5000', '2025-04-15,-200', '2025-05-15,5200', '2025-06-15,-500',
      '2025-07-15,5100', '2025-08-15,-100', '2025-09-15,5300', '2025-10-15,4700',
      '2025-11-15,5500', '2025-12-15,4600', '2026-01-15,5400', '2026-02-15,4800',
    ].join('\n');
    await fileInput.setInputFiles({
      name: 'negatives.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(negCsv),
    });
    await expect(page.getByText(/3 negative balance/)).toBeVisible();
    await expect(page.getByText(/across 9 months/)).toBeVisible();
    // Non-CSV file — clear localStorage and fresh page
    await page.evaluate(() => localStorage.clear());
    await goToUpload(page);
    const fileInput2 = page.locator('input[type="file"]');
    await fileInput2.setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not a csv'),
    });
    await expect(page.getByText(/Unsupported file type/)).toBeVisible();
  });

  test('TC-013: multi-column CSV auto-detects date and balance', async ({ page }) => {
    await goToUpload(page);
    const csv = [
      'Transaction Date,Description,Debit,Credit,Balance',
      '2025-03-15,Salary,0,5000,5000', '2025-04-15,Rent,1500,0,3500',
      '2025-05-15,Salary,0,5000,8500', '2025-06-15,Groceries,300,0,8200',
      '2025-07-15,Salary,0,5000,13200', '2025-08-15,Bills,800,0,12400',
    ].join('\n');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'bank-statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    });
    await expect(page.getByText(/Map your columns/)).not.toBeVisible();
    await expect(page.getByText(/across 6 months/)).toBeVisible();
  });

  test('TC-014: min/closing/average balance types update values', async ({ page }) => {
    await goToUpload(page);
    const csv = [
      'Date,Balance',
      '2025-03-05,3000', '2025-03-15,5000', '2025-03-25,4000',
      '2025-04-10,2000', '2025-04-20,6000',
    ].join('\n');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'multi-entry.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    });
    await expect(page.getByText(/across 2 months/)).toBeVisible();
    const monthInputs = page.locator('input[type="number"]');
    // Minimum (default)
    await expect(monthInputs.nth(0)).toHaveValue('3000');
    await expect(monthInputs.nth(1)).toHaveValue('2000');
    // Closing
    await page.getByText(/📅 Closing/).first().click();
    await expect(monthInputs.nth(0)).toHaveValue('4000');
    await expect(monthInputs.nth(1)).toHaveValue('6000');
    // Average
    await page.getByText(/📊 Average/).first().click();
    await expect(monthInputs.nth(0)).toHaveValue('4000');
    await expect(monthInputs.nth(1)).toHaveValue('4000');
  });
});

// ============================================================
// 5. ASSET ENTRY
// ============================================================
test.describe('Asset Entry', () => {
  test('TC-015: cash entry: fields visible, accept input, update category total', async ({ page }) => {
    // Merged: TC-022 + TC-023 + TC-024
    await goToStep(page, 3);
    await expect(page.getByText('Cash on Hand')).toBeVisible();
    await expect(page.getByText('Bank Accounts')).toBeVisible();
    const cashField = page.locator('input[type="number"]').first();
    await cashField.fill('1000');
    await expect(cashField).toHaveValue('1000');
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('2000');
    await expect(page.getByText('Category Total')).toBeVisible();
    await expect(page.getByText('$3,000.00')).toBeVisible();
  });

  test('TC-016: gold weight mode: toggle, unit dropdown, conversions, calculated value', async ({ page }) => {
    // Merged: TC-025 + TC-026 + TC-027 + TC-028
    await goToStep(page, 4);
    // Weight mode is default — unit dropdown visible with 3 options
    await expect(page.getByText('Enter by Weight')).toBeVisible();
    await expect(page.getByText('Enter by Value')).toBeVisible();
    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    await expect(unitSelect).toBeVisible();
    await expect(unitSelect.locator('option')).toHaveCount(3);
    await expect(unitSelect.locator('option:has-text("Grams")')).toBeAttached();
    await expect(unitSelect.locator('option:has-text("Tola")')).toBeAttached();
    await expect(unitSelect.locator('option:has-text("Troy Oz")')).toBeAttached();
    // Enter 1 tola → shows calculated value
    await unitSelect.selectOption('tola');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('1');
    await expect(page.getByText(/based on/)).toBeVisible();
    // Enter 10g → switch to tola → value changes
    await unitSelect.selectOption('g');
    await weightInput.fill('10');
    const gramText = await page.getByText(/based on/).first().textContent();
    await unitSelect.selectOption('tola');
    const newValue = await weightInput.inputValue();
    expect(parseFloat(newValue)).not.toBe(10);
    // Switch to value mode — unit dropdown disappears
    await page.getByText('Enter by Value').click();
    await expect(page.locator('select').filter({ hasText: 'Grams' })).toHaveCount(0);
  });

  test('TC-016b: karat selector: UI, purity adjustment, bars unaffected, hidden in value mode', async ({ page }) => {
    await goToStep(page, 4);
    // Karat dropdown visible with 5 options, defaults to 24K
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await expect(karatSelect).toBeVisible();
    await expect(karatSelect.locator('option')).toHaveCount(5);
    // Enter 10g gold jewelry at 24K
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('10');
    const calcText24 = await page.getByText(/based on/).first().textContent();
    expect(calcText24).toMatch(/95/); // $95/g at 24K
    // Switch to 22K — jewelry value should decrease
    await karatSelect.selectOption('22');
    await expect(page.getByText(/22K purity/)).toBeVisible();
    const calcText22 = await page.getByText(/based on/).first().textContent();
    expect(calcText22).toMatch(/87/); // ~$87.08/g at 22K (95 * 22/24)
    const valueText = await page.getByText(/^=\s*\$/).first().textContent();
    expect(valueText).toMatch(/870/); // 10g × $87.08 ≈ $870.83
    // Bars field still uses full 24K price (unaffected by karat)
    const barsInput = page.locator('input[type="number"]').nth(1);
    await barsInput.fill('10');
    const allCalcTexts = page.getByText(/based on/);
    const barsText = await allCalcTexts.nth(1).textContent();
    expect(barsText).toMatch(/95/); // bars still at $95/g (24K)
    // Switch to value mode — karat dropdown disappears
    await page.getByText('Enter by Value').click();
    await expect(page.locator('select').filter({ hasText: '24K' })).toHaveCount(0);
    await expect(page.locator('select').filter({ hasText: '22K' })).toHaveCount(0);
    // Switch back to weight mode — karat dropdown reappears with 22K preserved
    await page.getByText('Enter by Weight').click();
    const restoredKarat = page.locator('select').filter({ hasText: '22K' }).first();
    await expect(restoredKarat).toBeVisible();
  });

  test('TC-016c: 22K karat E2E — Zakat calculated on karat-adjusted value', async ({ page }) => {
    // 100g of 22K gold jewelry: value = 100 × $87.08 = $8,708.00
    // Silver Nisab default = 612.36g × $1.05 = ~$642.98
    // Zakat = $8,708.00 × 2.5% = $217.70
    await goToStep(page, 4);
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('22');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('100');
    await clickNextTo(page, 4, 9);
    // Results page should show karat-adjusted Zakat
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$217.70').first()).toBeVisible();
    await expect(page.getByText(/2\.5% on \$8,708\.00/)).toBeVisible();
    // Verify "Gold & Silver" category shows $8,708.00 (not $9,500 which would be 24K)
    await expect(page.getByText('$8,708.00').first()).toBeVisible();
  });

  test('TC-016d: karat selection persists in UI after page reload', async ({ page }) => {
    await goToStep(page, 4);
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('18');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('20');
    // Verify 18K price shown: $95 × (18/24) = $71.25/g
    await expect(page.getByText(/18K purity/)).toBeVisible();
    const calcText = await page.getByText(/based on/).first().textContent();
    expect(calcText).toMatch(/71\.25/);
    // Reload — karat and weight should restore
    await page.reload();
    await expect(page.getByText('🪙 Gold & Silver')).toBeVisible();
    const restoredKarat = page.locator('select').filter({ hasText: '18K' }).first();
    await expect(restoredKarat).toBeVisible();
    await expect(page.getByText(/18K purity/)).toBeVisible();
    const restoredCalc = await page.getByText(/based on/).first().textContent();
    expect(restoredCalc).toMatch(/71\.25/);
  });

  test('TC-017: investment and business fields accept input', async ({ page }) => {
    // Merged: TC-029 + TC-030
    await goToStep(page, 5);
    await expect(page.getByText('Stocks & Equities')).toBeVisible();
    const stocksField = page.locator('input[type="number"]').first();
    await stocksField.fill('10000');
    await expect(stocksField).toHaveValue('10000');
    // Business assets (step 6)
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('Inventory / Trade Goods')).toBeVisible();
    const inventoryField = page.locator('input[type="number"]').first();
    await inventoryField.fill('25000');
    await expect(inventoryField).toHaveValue('25000');
  });
});

// ============================================================
// 6. AGRICULTURE & DEDUCTIONS
// ============================================================
test.describe('Agriculture & Deductions', () => {
  test('TC-018: agricultural and debt fields visible and accept input', async ({ page }) => {
    // Merged: TC-031 + TC-032
    await goToStep(page, 7);
    await expect(page.getByText('Agricultural Produce')).toBeVisible();
    await expect(page.locator('select').filter({ hasText: /Irrigated/ })).toBeVisible();
    // Debt field (step 8)
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('Debts Due Now')).toBeVisible();
    const debtField = page.locator('input[type="number"]').first();
    await debtField.fill('2000');
    await expect(debtField).toHaveValue('2000');
  });

  test('TC-066: irrigation type toggle changes rate label', async ({ page }) => {
    await goToStep(page, 7);

    // Default: Artificially Irrigated (5%)
    const irrigSelect = page.locator('select').filter({ hasText: 'Artificially Irrigated' });
    await expect(irrigSelect).toBeVisible();
    await expect(irrigSelect).toHaveValue('i');

    // Switch to Rain-fed (10%)
    await irrigSelect.selectOption('r');
    await expect(irrigSelect).toHaveValue('r');

    // Switch back to Irrigated
    await irrigSelect.selectOption('i');
    await expect(irrigSelect).toHaveValue('i');
  });

  test('TC-019: Calculate Zakat navigates to results', async ({ page }) => {
    await goToStep(page, 8);
    await page.getByRole('button', { name: /Calculate Zakat/ }).click();
    await expect(page.getByText('Calculation Details')).toBeVisible();
  });
});

// ============================================================
// 7. RESULTS PAGE
// ============================================================
test.describe('Results Page', () => {
  test('TC-020: results page displays Zakat status and calculation details', async ({ page }) => {
    // Merged: TC-034 + TC-035
    await goToStep(page, 9);
    await expect(page.getByText(/Below Nisab|Your Zakat Due|Hawl Not Complete/)).toBeVisible();
    await expect(page.getByText('Calculation Details')).toBeVisible();
    await expect(page.getByText('Nisab Threshold')).toBeVisible();
  });

  test('TC-021: PDF button visible and download completes without errors', async ({ page }) => {
    // Merged: TC-036 + TC-038
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByRole('button', { name: /Download PDF Report/ })).toBeVisible();
    // Click and verify no errors
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const downloadPromise = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    await page.getByRole('button', { name: /Download PDF Report/ }).click();
    const download = await downloadPromise;
    expect(errors).toHaveLength(0);
    if (download) {
      expect(download.suggestedFilename()).toBe('zakatbuddy-report.html');
    }
  });

  test('TC-022: navigation buttons work correctly', async ({ page }) => {
    // Merged: TC-039 + TC-040
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    // Recalculate returns to step 1
    await page.getByRole('button', { name: /Recalculate/ }).click();
    await expect(page.getByText('Settings', { exact: true })).toBeVisible();
    await expect(page.getByText('Hanafi')).toBeVisible();
    // Go back through to results, then test Start New
    await page.getByText("Shafi'i").click();
    await clickNextTo(page, 1, 3);
    const bankField2 = page.locator('input[type="number"]').nth(1);
    await bankField2.fill('50000');
    await clickNextTo(page, 3, 9);
    await page.getByRole('button', { name: /Start New Calculation/ }).click();
    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
    // Madhab should still be Shafi'i
    await expect(page.getByText("Shafi'i")).toBeVisible();
    await clickNextTo(page, 1, 4);
    await expect(page.getByText(/jewelry.*exempt/i)).toBeVisible();
  });

  test('TC-023: assets above Nisab show Zakat amount', async ({ page }) => {
    await goToStep(page, 3);
    const inputs = page.locator('input[type="number"]');
    await inputs.nth(1).fill('50000');
    for (let s = 3; s < 9; s++) {
      await page.getByRole('button', { name: s === 8 ? /Calculate Zakat/ : /Next/ }).click();
    }
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
  });

  test('TC-024: Asnaf guide lists all 8 recipient categories', async ({ page }) => {
    await goToStep(page, 9);
    await expect(page.getByText('Who Receives Zakat?')).toBeVisible();
    const asnafNames = ['Al-Fuqara', 'Al-Masakin', 'Al-Amileen', 'Al-Mu\'allafah', 'Ar-Riqab', 'Al-Gharimeen', 'Fi Sabilillah', 'Ibn As-Sabil'];
    for (const name of asnafNames) {
      await expect(page.getByText(name)).toBeVisible();
    }
  });

  test('TC-065: feedback widget: rate, comment, submit, persistence', async ({ page }) => {
    // Navigate to results with $50k bank (above Nisab)
    await goToStep(page, 3);
    const cashInputs = page.locator('input[type="number"]');
    await cashInputs.nth(1).fill('50000');
    await clickNextTo(page, 3, 9);

    // Stars render (5 empty stars visible)
    await expect(page.getByText('☆').first()).toBeVisible();

    // Click 4th star
    const stars = page.locator('span').filter({ hasText: /^[★☆]$/ });
    await stars.nth(3).click();

    // Comment textarea + submit button appear after rating
    const textarea = page.locator('textarea');
    await expect(textarea).toBeVisible();
    await expect(page.getByRole('button', { name: /Submit Feedback/ })).toBeVisible();

    // Enter comment and submit
    await textarea.fill('Great tool!');
    await page.getByRole('button', { name: /Submit Feedback/ }).click();

    // Thank you message replaces widget
    await expect(page.getByText('✅ Thank you for your feedback!')).toBeVisible();
    await expect(page.getByRole('button', { name: /Submit Feedback/ })).toHaveCount(0);

    // Persistence: reload → widget stays hidden
    await page.reload();
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('✅ Thank you for your feedback!')).toBeVisible();
    await expect(page.locator('textarea')).toHaveCount(0);

    // Verify localStorage key
    const fbState = await page.evaluate(() => localStorage.getItem('zakatbuddy-feedback'));
    expect(fbState).toBe('sent');
  });

  test('TC-025: multi-category breakdown chart with correct Zakat', async ({ page }) => {
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('10000');
    await page.getByRole('button', { name: /Next/ }).click(); // → step 4
    await page.getByText('Enter by Value').click();
    const goldBarsField = page.locator('input[type="number"]').nth(1);
    await goldBarsField.fill('5000');
    await page.getByRole('button', { name: /Next/ }).click(); // → step 5
    const stocksField = page.locator('input[type="number"]').first();
    await stocksField.fill('3000');
    await clickNextTo(page, 5, 9);
    await expect(page.getByText('Breakdown by Category')).toBeVisible();
    await expect(page.locator('.recharts-wrapper')).toBeVisible();
    await expect(page.getByText('$450.00').first()).toBeVisible();
  });
});

// ============================================================
// 8. FAQ
// ============================================================
test.describe('FAQ', () => {
  test.beforeEach(async ({ page }) => {
    await goToStep(page, 1);
  });

  test('TC-026: FAQ section visible on settings page', async ({ page }) => {
    await expect(page.getByText('Frequently Asked Questions')).toBeVisible();
  });

  test('TC-027: FAQ accordion: expand/collapse, only one open, works repeatedly', async ({ page }) => {
    // Merged: TC-044 + TC-045 + TC-046 + TC-047
    const q1 = page.getByText('What is Zakat?');
    const q2 = page.getByText('How is Zakat calculated?');
    const q3 = page.getByText('What is Nisab?');
    const a1 = 'Zakat is one of the five pillars of Islam';
    const a2 = 'First, determine if your total eligible wealth';
    const a3 = 'Nisab is the minimum amount of wealth';
    // Answer not visible initially
    await expect(page.getByText(a1, { exact: false })).not.toBeVisible();
    // Click to expand
    await q1.click();
    await expect(page.getByText(a1, { exact: false })).toBeVisible();
    // Click again to collapse
    await q1.click();
    await expect(page.getByText(a1, { exact: false })).not.toBeVisible();
    // Opening one closes the previous
    await q1.click();
    await expect(page.getByText(a1, { exact: false })).toBeVisible();
    await q2.click();
    await expect(page.getByText(a2, { exact: false })).toBeVisible();
    await expect(page.getByText(a1, { exact: false })).not.toBeVisible();
    // Works repeatedly
    for (let i = 0; i < 3; i++) {
      await q3.click();
      await expect(page.getByText(a3, { exact: false })).toBeVisible();
      await q3.click();
      await expect(page.getByText(a3, { exact: false })).not.toBeVisible();
    }
  });

  test('TC-028: all 20 FAQ questions present', async ({ page }) => {
    const faqQuestions = [
      'What is Zakat?',
      'How is Zakat calculated?',
      'What is Nisab?',
      'How do I calculate Zakat on gold jewelry?',
      'What is the difference between the four madhabs on Zakat?',
      'What is Hawl?',
      'Do I pay Zakat on my house or car?',
      'Do I pay Zakat on money I owe?',
      'What is the difference between gold and silver Nisab?',
      'Can I use ZakatBuddy as a fatwa?',
      'What madhabs does ZakatBuddy support?',
      'How does the gold and silver weight entry work?',
      'What is the 12-month balance tracking feature?',
      'What currencies does ZakatBuddy support?',
      'How does the PDF report work?',
      'Is my data safe?',
      'What is Hawl tracking and why does it matter?',
      'What asset types does ZakatBuddy cover?',
      'What are the educational tooltips?',
      'How does auto-save work?',
    ];
    for (const q of faqQuestions) {
      await expect(page.getByText(q)).toBeVisible();
    }
  });
});

// ============================================================
// 9. MADHAB RULES
// ============================================================
test.describe('Madhab Rules', () => {
  test('TC-029: jewelry exemption display updates based on madhab selection', async ({ page }) => {
    // Merged: TC-049 + TC-052
    // Start as Hanafi (default) — no exemption
    await goToStep(page, 4);
    await expect(page.getByText(/jewelry.*exempt/i)).not.toBeVisible();
    // Switch to Shafi'i
    await clickBackTo(page, 4, 1);
    await page.getByText("Shafi'i").click();
    await clickNextTo(page, 1, 4);
    await expect(page.getByText(/jewelry.*exempt/i)).toBeVisible();
  });

  test('TC-030: Hanafi includes gold jewelry in Zakat', async ({ page }) => {
    await goToStep(page, 4);
    const jewelryInput = page.locator('input[type="number"]').first();
    await jewelryInput.fill('100');
    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
  });

  test('TC-031: Shafi\'i and Maliki exempt jewelry from Zakat', async ({ page }) => {
    // Merged: TC-051 + TC-053
    // Shafi'i: 100g jewelry → exempt → Below Nisab
    await goToStep(page, 1);
    await page.getByText("Shafi'i").click();
    await clickNextTo(page, 1, 4);
    const jewelryInput = page.locator('input[type="number"]').first();
    await jewelryInput.fill('100');
    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    // Maliki: same behavior
    await page.getByRole('button', { name: /Recalculate/ }).click();
    await page.getByText('Maliki').click();
    await clickNextTo(page, 1, 4);
    const jewelryInput2 = page.locator('input[type="number"]').first();
    await jewelryInput2.fill('100');
    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    await expect(page.getByText('Worn exempt')).toBeVisible();
  });
});

// ============================================================
// 10. CURRENCY & FX
// ============================================================
test.describe('Currency & FX', () => {
  test('TC-032: non-USD currencies display correct symbols throughout steps', async ({ page }) => {
    // Merged: TC-054 + TC-055 + TC-056
    await goToStep(page, 1);
    const currSelect = page.locator('select').filter({ hasText: 'USD' });
    // PKR: tola gold shows ₨
    await currSelect.selectOption('PKR');
    await clickNextTo(page, 1, 4);
    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    await unitSelect.selectOption('tola');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('1');
    const calcText = page.getByText(/based on/).first();
    await expect(calcText).toBeVisible();
    await expect(calcText).toContainText('₨');
    // Switch to AED — symbol updates on cash and gold steps
    await clickBackTo(page, 4, 1);
    const currSelect2 = page.locator('select').filter({ hasText: 'PKR' });
    await currSelect2.selectOption('AED');
    await clickNextTo(page, 1, 3);
    await expect(page.getByText('د.إ').first()).toBeVisible();
    await clickNextTo(page, 3, 4);
    await page.getByText('Enter by Value').click();
    await expect(page.getByText('د.إ').first()).toBeVisible();
    // Switch mid-calculation updates results
    await clickBackTo(page, 4, 1);
    const currSelect3 = page.locator('select').filter({ hasText: 'AED' });
    await currSelect3.selectOption('PKR');
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('₨').first()).toBeVisible();
    await expect(page.getByText('₨ PKR')).toBeVisible();
  });

  test('TC-033: disclaimer reflects live prices and FX for non-USD', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').filter({ hasText: 'USD' });
    await currSelect.selectOption('PKR');
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('5000000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText(/fetched live/)).toBeVisible();
    await expect(page.getByText(/Exchange rates for PKR/)).toBeVisible();
  });
});

// ============================================================
// 11. NISAB & THRESHOLDS
// ============================================================
test.describe('Nisab & Thresholds', () => {
  test('TC-034: Nisab boundaries: below and at threshold behavior', async ({ page }) => {
    // Merged: TC-058 + TC-061
    // Below: Gold Nisab with $5k → Below Nisab
    await goToStep(page, 1);
    const nisabSelect = page.locator('select').filter({ hasText: /Silver/ });
    await nisabSelect.selectOption('gold');
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('5000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    // At: Exact Silver Nisab ($642.98) → Zakat due
    await page.getByRole('button', { name: /Recalculate/ }).click();
    const nisabSelect2 = page.locator('select').filter({ hasText: /Gold/ });
    await nisabSelect2.selectOption('silver');
    await clickNextTo(page, 1, 3);
    const cashField = page.locator('input[type="number"]').first();
    await cashField.fill('642.98');
    const bankField2 = page.locator('input[type="number"]').nth(1);
    await bankField2.fill('');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('$16.07').first()).toBeVisible();
  });

  test('TC-035: switching Nisab basis changes calculation results', async ({ page }) => {
    // Merged: TC-059 + TC-060
    // Gold Nisab: $5k → Below Nisab; switch to Silver → Zakat Due
    await goToStep(page, 1);
    const nisabSelect = page.locator('select').filter({ hasText: /Silver/ });
    await nisabSelect.selectOption('gold');
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('5000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Recalculate/ }).click();
    const nisabSelect2 = page.locator('select').filter({ hasText: /Gold/ });
    await nisabSelect2.selectOption('silver');
    await clickNextTo(page, 1, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    // Custom Nisab: $100k → $50k Below Nisab
    await page.getByRole('button', { name: /Recalculate/ }).click();
    await page.getByText('Override manually').click();
    const nisabInput = page.locator('input[type="number"]').first();
    await nisabInput.fill('100000');
    await clickNextTo(page, 1, 3);
    const bankField2 = page.locator('input[type="number"]').nth(1);
    await bankField2.fill('50000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    await expect(page.getByText('Custom override')).toBeVisible();
  });

  test('TC-036: deductions exceed assets — Below Nisab', async ({ page }) => {
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('5000');
    await clickNextTo(page, 3, 8);
    const debtField = page.locator('input[type="number"]').first();
    await debtField.fill('20000');
    await page.getByRole('button', { name: /Calculate Zakat/ }).click();
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
  });
});

// ============================================================
// 12. ZAKAT CALCULATION
// ============================================================
test.describe('Zakat Calculation', () => {
  test('TC-037: gold weight above and below Nisab threshold', async ({ page }) => {
    // Merged: TC-063 + TC-064
    // 87.48g gold → Zakat due
    await goToStep(page, 4);
    const weightInputs = page.locator('input[type="number"]');
    await weightInputs.nth(1).fill('87.48');
    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    // 1g gold → Below Nisab
    await page.getByRole('button', { name: /Recalculate/ }).click();
    await clickNextTo(page, 1, 4);
    const weightInputs2 = page.locator('input[type="number"]');
    await weightInputs2.nth(1).fill('1');
    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
  });

  test('TC-038: weight unit conversions calculate correct values', async ({ page }) => {
    // Merged: TC-065 + TC-066 + TC-067
    await goToStep(page, 4);
    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    // 1 tola → ~11.664 grams
    await unitSelect.selectOption('tola');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('1');
    await unitSelect.selectOption('g');
    const gramVal = parseFloat(await weightInput.inputValue());
    expect(gramVal).toBeCloseTo(11.664, 2);
    // 1 troy oz ≈ $2,954.83
    await unitSelect.selectOption('oz');
    await weightInput.fill('1');
    const calcText = page.getByText(/based on/).first();
    await expect(calcText).toBeVisible();
    const text = await calcText.textContent();
    expect(text).toMatch(/2,954/);
    // 100g silver uses silver price ($105) — switch back to grams first
    await unitSelect.selectOption('g');
    const silverInput = page.locator('input[type="number"]').nth(2);
    await silverInput.fill('100');
    // Find the silver "based on" text (second one)
    const allCalcTexts = page.getByText(/based on/);
    const count = await allCalcTexts.count();
    let silverCalcText = '';
    for (let i = 0; i < count; i++) {
      const t = await allCalcTexts.nth(i).textContent();
      if (t.match(/105/)) { silverCalcText = t; break; }
    }
    expect(silverCalcText).toMatch(/105/);
  });

  test('TC-039: 12 months manual balances shows chart', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const inputs = page.locator('input[type="number"]');
    const values = [5000, 4500, 4800, 5200, 4900, 5100, 4700, 5300, 4600, 5500, 4400, 5000];
    for (let i = 0; i < 12; i++) {
      await inputs.nth(i).fill(values[i].toString());
    }
    await expect(page.locator('.recharts-wrapper')).toBeVisible();
    await expect(page.getByText(/Lowest/i).first()).toBeVisible();
  });

  test('TC-040: one month below Nisab triggers Hawl Not Complete', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    const balances = [5000, 5000, 5000, 5000, 5000, 100, 5000, 5000, 5000, 5000, 5000, 5000];
    for (let i = 0; i < 12; i++) {
      await balInputs.nth(i).fill(balances[i].toString());
    }
    await page.getByRole('button', { name: /Next/ }).click();
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Hawl Not Complete')).toBeVisible();
  });

  test('TC-041: $50k cash → $1,250.00 Zakat', async ({ page }) => {
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('$1,250.00').first()).toBeVisible();
    await expect(page.getByText(/2\.5% on \$50,000\.00/)).toBeVisible();
  });

  test('TC-042: agricultural Zakat: irrigated/rain-fed rates and adjustment display', async ({ page }) => {
    // Merged: TC-071 + TC-072 + TC-073
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 7);
    const cropField = page.locator('input[type="number"]').first();
    await cropField.fill('10000');
    // Irrigated (default, 5%) → $1,750
    await clickNextTo(page, 7, 9);
    await expect(page.getByText('$1,750.00').first()).toBeVisible();
    await expect(page.getByText(/agricultural Zakat/)).toBeVisible();
    await expect(page.getByText(/Adjusted calculation basis/)).toBeVisible();
    await expect(page.getByText(/Crops.*5%.*not 2\.5%/)).toBeVisible();
    // Switch to rain-fed (10%) → $2,250
    await page.getByRole('button', { name: /Recalculate/ }).click();
    await clickNextTo(page, 1, 7);
    const cropField2 = page.locator('input[type="number"]').first();
    await cropField2.fill('10000');
    await page.locator('select').filter({ hasText: /Irrigated/ }).selectOption('r');
    await clickNextTo(page, 7, 9);
    await expect(page.getByText('$2,250.00').first()).toBeVisible();
  });

  test('TC-043: min balance adjustment — $2k minimum → $50.00 Zakat', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    const balances = [8000, 9000, 7000, 8500, 9500, 2000, 8000, 9000, 7500, 8000, 9000, 8500];
    for (let i = 0; i < 12; i++) {
      await balInputs.nth(i).fill(balances[i].toString());
    }
    await page.getByRole('button', { name: /Next/ }).click();
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('10000');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('$50.00').first()).toBeVisible();
    await expect(page.getByText(/Cash adjusted to 12-month minimum/)).toBeVisible();
  });
});

// ============================================================
// 13. EDGE CASES & SCENARIOS
// ============================================================
test.describe('Edge Cases & Scenarios', () => {
  test('TC-044: numeric edge cases: zero values and very large numbers', async ({ page }) => {
    // Merged: TC-075 + TC-076
    // All zeros → Below Nisab
    await goToStep(page, 9);
    await expect(page.getByText('Below Nisab', { exact: true })).toBeVisible();
    await expect(page.getByText('$0.00').first()).toBeVisible();
    // Very large number → no overflow
    await page.getByRole('button', { name: /Recalculate/ }).click();
    await clickNextTo(page, 1, 3);
    const cashField = page.locator('input[type="number"]').first();
    await cashField.fill('999999999');
    await clickNextTo(page, 3, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText(/999,999,999/).first()).toBeVisible();
  });

  test('TC-045: decimal weight (1.5 tola) calculates correctly', async ({ page }) => {
    await goToStep(page, 4);
    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    await unitSelect.selectOption('tola');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('1.5');
    const calcText = page.getByText(/based on/).first();
    await expect(calcText).toBeVisible();
    const text = await calcText.textContent();
    expect(text).toMatch(/1,662/);
  });

  test('TC-046: forward/backward navigation preserves data', async ({ page }) => {
    await goToStep(page, 3);
    const cashField = page.locator('input[type="number"]').first();
    await cashField.fill('12345');
    await clickNextTo(page, 3, 5);
    await clickBackTo(page, 5, 3);
    await expect(page.locator('input[type="number"]').first()).toHaveValue('12345');
  });

  test('TC-047: Start New resets data but preserves currency', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').filter({ hasText: 'USD' });
    await currSelect.selectOption('PKR');
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    await page.getByRole('button', { name: /Start New Calculation/ }).click();
    await expect(page.locator('h1')).toContainText('ZakatBuddy');
    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
    const currencySelect = page.locator('select').filter({ hasText: 'PKR' });
    await expect(currencySelect).toBeVisible();
    await expect(currencySelect).toHaveValue('PKR');
    await clickNextTo(page, 1, 3);
    const cashInput = page.locator('input[type="number"]').nth(1);
    await expect(cashInput).toHaveValue('');
  });

  test('TC-048: real-world PKR + Hanafi + 10 tola gold + ₨500k', async ({ page }) => {
    await goToStep(page, 1);
    const currSelect = page.locator('select').filter({ hasText: 'USD' });
    await currSelect.selectOption('PKR');
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('500000');
    await page.getByRole('button', { name: /Next/ }).click();
    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    await unitSelect.selectOption('tola');
    const jewelryWeight = page.locator('input[type="number"]').first();
    await jewelryWeight.fill('10');
    await clickNextTo(page, 4, 9);
    await expect(page.getByText('Your Zakat Due')).toBeVisible();
    await expect(page.getByText('₨').first()).toBeVisible();
    await expect(page.getByText('₨ PKR')).toBeVisible();
    await expect(page.getByText('Hanafi')).toBeVisible();
    await expect(page.getByText('All zakatable')).toBeVisible();
  });
});

// ============================================================
// 14. LOCAL STORAGE PERSISTENCE
// ============================================================
test.describe('localStorage Persistence', () => {

  test('TC-049: settings persisted to localStorage and restored on reload', async ({ page }) => {
    // Merged: TC-081 + TC-082
    await goToStep(page, 1);
    // Verify written
    const raw = await page.evaluate(() => localStorage.getItem('zakatbuddy-state'));
    expect(raw).not.toBeNull();
    const saved = JSON.parse(raw);
    expect(saved.step).toBe(1);
    expect(saved.madhab).toBe('hanafi');
    expect(saved.currency).toBe('USD');
    // Change settings and navigate
    await page.getByText("Shafi'i").click();
    const currSelect = page.locator('select').filter({ hasText: 'USD' });
    await currSelect.selectOption('PKR');
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.getByText('12-Month Balance Tracker')).toBeVisible();
    // Reload and verify restored
    await page.reload();
    await expect(page.getByText('12-Month Balance Tracker')).toBeVisible();
    await page.getByRole('button', { name: /Back/ }).click();
    const pSelect = page.locator('select').filter({ hasText: 'PKR' });
    await expect(pSelect).toHaveValue('PKR');
  });

  test('TC-050: asset values and balances persisted across reloads', async ({ page }) => {
    // Merged: TC-083 + TC-084 + TC-085
    // Cash values on step 3
    await goToStep(page, 3);
    const inputs = page.locator('input[type="number"]');
    await inputs.nth(0).fill('12345');
    await inputs.nth(1).fill('67890');
    await page.reload();
    await expect(page.getByText('Cash & Savings')).toBeVisible();
    const restoredInputs = page.locator('input[type="number"]');
    await expect(restoredInputs.nth(0)).toHaveValue('12345');
    await expect(restoredInputs.nth(1)).toHaveValue('67890');
    // Gold weight and unit on step 4
    await page.getByRole('button', { name: /Next/ }).click();
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('22');
    const unitSelect = page.locator('select').filter({ hasText: 'Grams' }).first();
    await unitSelect.selectOption('tola');
    const jewelryWeight = page.locator('input[type="number"]').first();
    await jewelryWeight.fill('5');
    await page.reload();
    await expect(page.getByText('🪙 Gold & Silver')).toBeVisible();
    const raw = await page.evaluate(() => localStorage.getItem('zakatbuddy-state'));
    const saved = JSON.parse(raw);
    expect(saved.weightUnit).toBe('tola');
    expect(saved.goldJewelryWeight).toBe(5);
    expect(saved.goldKarat).toBe(22);
    // Monthly balances on step 2
    await clickBackTo(page, 4, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    await balInputs.nth(0).fill('1000');
    await balInputs.nth(1).fill('2000');
    await balInputs.nth(2).fill('3000');
    await page.reload();
    const restoredBal = page.locator('input[type="number"]');
    await expect(restoredBal.nth(0)).toHaveValue('1000');
    await expect(restoredBal.nth(1)).toHaveValue('2000');
    await expect(restoredBal.nth(2)).toHaveValue('3000');
  });

  test('TC-067: gold entry mode (value) persists after reload', async ({ page }) => {
    await goToStep(page, 4);

    // Default is weight mode
    await expect(page.getByText('⚖️ Enter by Weight')).toBeVisible();
    await expect(page.locator('select').filter({ hasText: 'Grams' }).first()).toBeVisible();

    // Switch to value mode
    await page.getByText('💰 Enter by Value').click();
    const goldInputs = page.locator('input[type="number"]');
    await goldInputs.nth(0).fill('5000');   // Gold Jewelry
    await goldInputs.nth(1).fill('3000');   // Gold Bars

    // Verify weight selectors gone
    await expect(page.locator('select').filter({ hasText: 'Grams' })).toHaveCount(0);

    // Reload
    await page.reload();
    await expect(page.getByText('🪙 Gold & Silver')).toBeVisible();

    // Value mode restored — no weight unit dropdown
    await expect(page.locator('select').filter({ hasText: 'Grams' })).toHaveCount(0);

    // Values preserved
    const restoredInputs = page.locator('input[type="number"]');
    await expect(restoredInputs.nth(0)).toHaveValue('5000');
    await expect(restoredInputs.nth(1)).toHaveValue('3000');

    // localStorage confirms mode
    const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('zakatbuddy-state')));
    expect(saved.goldInputMode).toBe('value');
  });

  test('TC-051: resetAll clears user data and karat from localStorage', async ({ page }) => {
    await goToStep(page, 4);
    // Set non-default karat before proceeding
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('22');
    await clickBackTo(page, 4, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    const before = JSON.parse(await page.evaluate(() => localStorage.getItem('zakatbuddy-state')));
    expect(before.a.bankAccounts).toBe(50000);
    expect(before.goldKarat).toBe(22);
    await clickNextTo(page, 3, 9);
    await page.getByRole('button', { name: /Start New Calculation/ }).click();
    await expect(page.getByRole('button', { name: /Begin Zakat Calculation/ })).toBeVisible();
    const after = JSON.parse(await page.evaluate(() => localStorage.getItem('zakatbuddy-state')));
    expect(after.step).toBe(0);
    expect(after.a.bankAccounts).toBe(0);
    expect(after.goldKarat).toBe(24);
  });

  test('TC-052: corrupt localStorage is handled gracefully', async ({ page }) => {
    await mockAPIs(page);
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('zakatbuddy-state', 'not-valid-json{{{'));
    await page.reload();
    await expect(page.locator('h1')).toContainText('ZakatBuddy');
    await expect(page.getByRole('button', { name: /Begin Zakat Calculation/ })).toBeVisible();
  });
});

// ============================================================
// 15. HOME BUTTON
// ============================================================
test.describe('Home Button', () => {

  test('TC-053: home button hidden on step 0, visible on step 1+', async ({ page }) => {
    // Merged: TC-088 + TC-089
    await goToStep(page, 0);
    await expect(page.locator('button[title="Return to Home"]')).toHaveCount(0);
    await page.getByRole('button', { name: /Begin Zakat Calculation/ }).click();
    await expect(page.locator('button[title="Return to Home"]')).toBeVisible();
  });

  test('TC-054: home modal: warning appears, Stay Here dismisses it', async ({ page }) => {
    // Merged: TC-090 + TC-091
    await goToStep(page, 3);
    await page.locator('button[title="Return to Home"]').click();
    await expect(page.getByText('Return to Home?')).toBeVisible();
    await expect(page.getByText('All your entered data will be lost')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stay Here' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yes, Go Home' })).toBeVisible();
    // Stay Here dismisses modal
    await page.getByRole('button', { name: 'Stay Here' }).click();
    await expect(page.getByText('Return to Home?')).not.toBeVisible();
    // Still on step 3
    await expect(page.getByText('Cash & Savings')).toBeVisible();
  });

  test('TC-055: Yes Go Home resets to step 0 and clears data', async ({ page }) => {
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('99999');
    await page.locator('button[title="Return to Home"]').click();
    await page.getByRole('button', { name: 'Yes, Go Home' }).click();
    await expect(page.getByRole('button', { name: /Begin Zakat Calculation/ })).toBeVisible();
    const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('zakatbuddy-state')));
    expect(stored.step).toBe(0);
    expect(stored.a.bankAccounts).toBe(0);
  });

  test('TC-056: home button on step 9 resets directly without modal', async ({ page }) => {
    await goToStep(page, 9);
    await expect(page.getByText('Calculation Details')).toBeVisible();
    await page.locator('button[title="Return to Home"]').click();
    await expect(page.getByText('Return to Home?')).not.toBeVisible();
    await expect(page.getByRole('button', { name: /Begin Zakat Calculation/ })).toBeVisible();
  });

  test('TC-057: clicking overlay backdrop dismisses modal', async ({ page }) => {
    await goToStep(page, 4);
    await page.locator('button[title="Return to Home"]').click();
    await expect(page.getByText('Return to Home?')).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(page.getByText('Return to Home?')).not.toBeVisible();
    await expect(page.getByText('🪙 Gold & Silver')).toBeVisible();
  });
});

// ============================================================
// 16. AUTO-SCROLL
// ============================================================
test.describe('Auto-Scroll', () => {

  test('TC-058: navigation scrolls to top (forward and backward)', async ({ page }) => {
    // Merged: TC-095 + TC-096
    // Forward
    await goToStep(page, 1);
    await page.evaluate(() => window.scrollTo(0, 500));
    const scrolledY = await page.evaluate(() => window.scrollY);
    expect(scrolledY).toBeGreaterThan(0);
    await page.getByRole('button', { name: /Next/ }).click();
    await page.waitForTimeout(100);
    let afterY = await page.evaluate(() => window.scrollY);
    expect(afterY).toBe(0);
    // Backward
    await page.getByRole('button', { name: /Next/ }).click(); // step 3
    await page.evaluate(() => window.scrollTo(0, 300));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.getByRole('button', { name: /Back/ }).click();
    await page.waitForTimeout(100);
    afterY = await page.evaluate(() => window.scrollY);
    expect(afterY).toBe(0);
  });
});

// ============================================================
// 17. PDF CONTENT VALIDATION
// ============================================================
test.describe('PDF Content', () => {
  // Helper: click PDF button, capture the popup window, return its HTML
  async function getPdfHtml(page) {
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: /Download PDF Report/ }).click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded');
    const html = await popup.content();
    await popup.close();
    return html;
  }

  test('TC-059: PDF contains correct Zakat amount and asset breakdown', async ({ page }) => {
    // Merged: TC-099 + TC-100
    await goToStep(page, 3);
    const inputs = page.locator('input[type="number"]');
    await inputs.nth(0).fill('5000');
    await inputs.nth(1).fill('3000');
    await clickNextTo(page, 3, 5);
    const stocksField = page.locator('input[type="number"]').first();
    await stocksField.fill('2000');
    await clickNextTo(page, 5, 9);
    // Capture Zakat amount from UI
    const zakatText = await page.getByTestId('zakat-amount').innerText();
    const html = await getPdfHtml(page);
    // Zakat amount matches
    expect(html).toContain('Your Zakat Due');
    expect(html).toContain(zakatText);
    // Asset breakdown values
    expect(html).toContain('Cash &amp; Savings');
    expect(html).toContain('$8,000.00');
    expect(html).toContain('Investments');
    expect(html).toContain('$2,000.00');
  });

  test('TC-060: PDF calculation settings match selections', async ({ page }) => {
    await goToStep(page, 1);
    await page.getByText("Shafi'i").click();
    await clickNextTo(page, 1, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    const html = await getPdfHtml(page);
    expect(html).toContain("Shafi'i");
    expect(html).toContain('worn jewelry exempt');
    expect(html).toContain('USD');
  });

  test('TC-061: PDF wealth summary shows correct gross, deductions, net', async ({ page }) => {
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('10000');
    await clickNextTo(page, 3, 8);
    const debtField = page.locator('input[type="number"]').first();
    await debtField.fill('2000');
    await page.getByRole('button', { name: /Calculate Zakat/ }).click();
    const html = await getPdfHtml(page);
    expect(html).toContain('Gross Wealth');
    expect(html).toContain('$10,000.00');
    expect(html).toContain('Deductions');
    expect(html).toContain('$2,000.00');
    expect(html).toContain('Net Zakatable');
    expect(html).toContain('$8,000.00');
  });

  test('TC-062: PDF includes 12-month balances when entered', async ({ page }) => {
    await goToStep(page, 2);
    await page.getByText('Manual Entry').click();
    const balInputs = page.locator('input[type="number"]');
    await balInputs.nth(0).fill('5000');
    await balInputs.nth(1).fill('3000');
    await balInputs.nth(2).fill('4000');
    await page.getByRole('button', { name: /Next/ }).click();
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    const html = await getPdfHtml(page);
    expect(html).toContain('12-Month Balance Tracker');
    expect(html).toContain('$5,000.00');
    expect(html).toContain('$3,000.00');
    expect(html).toContain('$4,000.00');
    expect(html).toContain('★ Lowest');
  });

  test('TC-063: PDF contains disclaimer and footer', async ({ page }) => {
    await goToStep(page, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('50000');
    await clickNextTo(page, 3, 9);
    const html = await getPdfHtml(page);
    expect(html).toContain('should not be considered a definitive Islamic ruling');
    expect(html).toContain('Built by Sharique Shaikh');
    expect(html).toContain('Made with ❤️');
    expect(html).toContain('zakatbuddy.com');
  });

  test('TC-064: PDF shows karat info for non-24K, omits for 24K', async ({ page }) => {
    // Set 22K and enter gold jewelry weight
    await goToStep(page, 4);
    const karatSelect = page.locator('select').filter({ hasText: '24K' }).first();
    await karatSelect.selectOption('22');
    const weightInput = page.locator('input[type="number"]').first();
    await weightInput.fill('50');
    await clickBackTo(page, 4, 3);
    const bankField = page.locator('input[type="number"]').nth(1);
    await bankField.fill('10000');
    await clickNextTo(page, 3, 9);
    const html22k = await getPdfHtml(page);
    // PDF should contain karat info
    expect(html22k).toContain('Jewelry Karat');
    expect(html22k).toContain('22K');
    expect(html22k).toContain('91.7% purity');
    expect(html22k).toContain('87.08');
    // Now test 24K — karat row should NOT appear
    await page.getByRole('button', { name: /Recalculate/ }).click();
    // Recalculate goes to step 1 — navigate forward to step 4
    await clickNextTo(page, 1, 4);
    const karatSelect2 = page.locator('select').filter({ hasText: '22K' }).first();
    await karatSelect2.selectOption('24');
    await clickNextTo(page, 4, 9);
    const html24k = await getPdfHtml(page);
    expect(html24k).not.toContain('Jewelry Karat');
  });
});
