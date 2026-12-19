// The step budget from the spec, checked on the tablet. Rules are covered by the seam-1 tests; these check wiring.
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** Counts the taps that move the person forward; each test asserts its budget. */
function steps(page: Page) {
  let n = 0;
  return {
    async tap(name: string | RegExp, scope: Page | Locator = page) {
      n += 1;
      await scope.getByRole('button', { name }).click();
    },
    get count() {
      return n;
    },
  };
}

test.beforeEach(async ({ page }) => {
  // The receipt opens the print dialog; there is no printer here.
  await page.addInitScript(() => {
    window.print = () => {};
  });
});

// Each test's browser starts with an empty tablet copy, and work reaches the shop only when the tablet syncs: a test
// that changes something waits for that, so the next test downloads it.
test.afterEach(async ({ page }) => {
  await expect(page.locator('[data-waiting="0"]')).toBeAttached({ timeout: 15_000 });
});

async function keypad(page: Page, digits: string) {
  for (const d of digits) await page.getByRole('button', { name: d, exact: true }).click();
}

/** Weighs one bag: the kilos, then the service it belongs to. */
async function weigh(page: Page, kilos: string) {
  await keypad(page, kilos);
  await page.getByRole('button', { name: /^Regular/ }).click();
}

test('a new order takes 3 steps: load → customer → payment', async ({ page }) => {
  const s = steps(page);
  await page.goto('/counter?v=new');
  await weigh(page, '10');
  await s.tap('Next: customer');
  await page.getByLabel('Name or phone').fill('arthur');
  await page.getByRole('button', { name: /^Add “arthur”/ }).click();
  await s.tap('Next: payment');
  await page.getByRole('radio', { name: 'Cash', exact: true }).click();
  await keypad(page, '500');
  await expect(page.getByText('Give ₱178.00 change')).toBeVisible();
  await s.tap(/Save order · ₱322\.00/);
  await expect(page).toHaveURL(/\/counter\?v=saved/);
  await expect(page.getByRole('heading', { name: 'Give change' })).toBeVisible();
  await expect(page.getByText('₱178.00', { exact: true })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('TOTAL')).toBeVisible();
  expect(s.count).toBeLessThanOrEqual(3);
});

test('a returning customer is picked, not duplicated, and pays only by a method someone tapped', async ({ page }) => {
  const s = steps(page);
  await page.goto('/counter?v=new');
  await weigh(page, '4');
  await s.tap('Next: customer');
  await page.getByLabel('Name or phone').fill('pheng');
  await expect(page.getByText('A different person with the same name')).toBeVisible();
  await s.tap(/^pheng/);
  await page.getByRole('button', { name: /^Save order/ }).click();
  await expect(page.getByText('Choose Cash, GCash, Split or Pay on pickup.')).toBeVisible();
  await page.getByRole('radio', { name: 'Pay on pickup' }).click();
  await page.getByRole('button', { name: /^Save unpaid/ }).dblclick();
  expect(s.count).toBeLessThanOrEqual(2); // Save is the third.
  await expect(page.getByRole('heading', { name: 'Collect at pickup' })).toBeVisible();

  await page.getByRole('link', { name: 'Next customer' }).click();
  await weigh(page, '1');
  await page.getByRole('button', { name: 'Next: customer' }).click();
  await expect(page.getByRole('button', { name: /^pheng/ })).toHaveCount(1);
  // The double tap saved one order: ₱131.00 is 4 kg Regular with its fee.
  await page.goto('/counter');
  await expect(page.getByText('Unpaid · ₱131.00', { exact: true })).toHaveCount(1);
});

test('“Take ₱X and release” takes 2 steps from the open order', async ({ page }) => {
  const { readyOrderId } = JSON.parse(readFileSync('e2e/.auth/seed.json', 'utf8'));
  const s = steps(page);
  await page.goto(`/counter?order=${readyOrderId}`);
  await s.tap('Take ₱265.00 and release');
  // The sheet's button ignores the second half of a double tap, so this is a second, deliberate one.
  await expect(page.getByRole('radio', { name: 'Cash', exact: true })).toBeChecked();
  await s.tap('Take ₱265.00 and release');
  await expect(page.getByText(/released to pheng/)).toBeVisible();
  expect(s.count).toBeLessThanOrEqual(2);
});

test('a rejected voucher shows its reason under the field and blocks saving', async ({ page }) => {
  await page.goto('/counter?v=new');
  await weigh(page, '8');
  await page.getByRole('button', { name: 'Next: customer' }).click();
  await page.getByLabel('Name or phone').fill('miko');
  await page.getByRole('button', { name: /^Add “miko”/ }).click();
  await page.getByRole('button', { name: 'Next: payment' }).click();
  await page.getByRole('radio', { name: 'Cash', exact: true }).click();
  await page.getByRole('button', { name: /^Extras/ }).click();
  const extras = page.getByRole('dialog', { name: 'Extras' });
  await extras.getByLabel('Voucher code').fill('TEN10');
  const reason = page.locator('#voucher-msg');
  await expect(reason).toContainText('TEN10 ended Oct 31');
  await expect(reason).toContainText('Clear the code to continue without it.');
  await expect(extras.getByRole('button', { name: 'Done' })).toBeDisabled();
  // Escaping the dialog doesn't get round it: Save brings the reason back.
  await page.keyboard.press('Escape');
  await expect(extras).toBeHidden();
  await page.getByRole('button', { name: /Save order/ }).click();
  await expect(reason).toContainText('TEN10 ended Oct 31');
  await expect(page).toHaveURL(/\/counter\?v=new$/);
  await extras.getByLabel('Voucher code').fill('');
  await extras.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: /Save order/ })).toBeEnabled();
});

test('a card moves one step even on a double tap, and Undo puts it back', async ({ page }) => {
  await page.goto('/counter');
  const received = page.getByRole('region', { name: 'Received', exact: true });
  const washing = page.getByRole('region', { name: 'Washing', exact: true });
  const start = received.getByRole('button', { name: 'Start washing' });
  // The two orders the tests above took.
  await expect(start).toHaveCount(2);
  await expect(start.first()).toBeEnabled();
  await start.first().dblclick();
  await expect(washing.getByRole('article')).toHaveCount(1);
  await expect(received.getByRole('article')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(received.getByRole('article')).toHaveCount(2);
  await expect(washing.getByRole('article')).toHaveCount(0);
});

test('searching replaces the lanes with the results, and emptying it brings them back', async ({ page }) => {
  await page.goto('/counter');
  const search = page.getByLabel('Search orders');
  await search.fill('arthur');
  // Enter searches even before the page's script has loaded (the form posts ?q=); typing alone needs it loaded.
  await search.press('Enter');
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByRole('article')).toHaveCount(1);
  await search.fill('');
  await expect(page.getByRole('region', { name: 'Ready', exact: true })).toBeVisible();
});

test('the cash count shows the expected drawer cash up front, and over or short after confirming, in 2 steps', async ({ page }) => {
  await page.goto('/counter');
  await page.getByRole('button', { name: 'Close cash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Close cash' });
  await expect(dialog.getByRole('status')).toContainText(/Should be in the drawer\s*₱[\d,.]+/);
  await keypad(page, '1000');
  const s = steps(page);
  await s.tap('Close cash', dialog);
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('Close cash with ₱1,000.00 counted?');
  await expect(confirm).toContainText(/The drawer (matches|should have ₱[\d,.]+)/);
  await s.tap('Confirm count');
  await expect(dialog).toContainText(/(Short|Over) ₱[\d,.]+|Drawer matches/i);
  await expect(dialog).toContainText('Expected');
  expect(s.count).toBeLessThanOrEqual(2);
});
