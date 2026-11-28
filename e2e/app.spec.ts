import { expect, test, type Page } from '@playwright/test';

/**
 * Aucun appel réseau externe (IA, cartes, horaires, météo) : les tests restent rapides et fiables.
 * L'app doit fonctionner en mode dégradé (estimations) sans ces services.
 */
async function offline(page: Page) {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
}

async function openSample(page: Page) {
  await offline(page);
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Bienvenue' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await page.getByRole('button', { name: /Voir un exemple/ }).click();
  await expect(page.getByRole('heading', { name: 'Castelo de São Jorge' })).toBeVisible();
}

test('premier lancement : le guide puis la planification', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Bienvenue' })).toBeVisible();
  await page.getByRole('button', { name: 'Passer' }).click();
  await expect(page.getByRole('heading', { name: 'Nouveau voyage' })).toBeVisible();
  // Le guide ne revient pas au rechargement.
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Bienvenue' })).toHaveCount(0);
});

test('voyage d’exemple : jours, étapes et budget', async ({ page }) => {
  await openSample(page);
  await expect(page.getByText(/Budget estimé/)).toBeVisible();
  await page.getByRole('tab', { name: /Jour 2/ }).click();
  await expect(page.getByRole('heading', { name: 'Mosteiro dos Jerónimos' })).toBeVisible();
});

test('menu ⋯ d’une étape entièrement visible', async ({ page }) => {
  await openSample(page);
  const more = page.getByRole('button', { name: 'Plus d’actions' }).nth(1);
  await more.scrollIntoViewIfNeeded();
  await more.click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await expect(page.getByRole('menuitem', { name: 'Ajouter une étape après' })).toBeVisible();
});

test('gérer les jours : ajouter un jour', async ({ page }) => {
  await openSample(page);
  await page.getByRole('button', { name: 'Plus d’actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Gérer les jours' }).click();
  await page.getByRole('button', { name: 'Ajouter un jour' }).click();
  await page.getByRole('dialog', { name: 'Gérer les jours' }).getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('tab', { name: /Jour 3/ })).toBeVisible();
});

test('réordonner une étape à la poignée', async ({ page }) => {
  await openSample(page);
  const first = page.getByRole('button', { name: 'Déplacer « Castelo de São Jorge »' });
  const target = page.getByRole('heading', { name: 'Miradouro de Santa Luzia' });
  await first.scrollIntoViewIfNeeded();
  const a = (await first.boundingBox())!;
  const b = (await target.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  const names = await page.locator('[data-stop-id] h3').allTextContents();
  expect(names.indexOf('Castelo de São Jorge')).toBeGreaterThan(0);
});

test('partage par lien : ouverture sur un autre appareil', async ({ page, browser }) => {
  await openSample(page);
  await page.getByRole('button', { name: 'Plus d’actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Partager / exporter' }).click();
  const link = page.getByRole('textbox', { name: 'Lien du voyage' });
  await expect(link).toHaveValue(/#share=/);
  const url = await link.inputValue();

  const other = await browser.newPage();
  await offline(other);
  await other.addInitScript(() => localStorage.setItem('atp.welcome.v1', '1'));
  await other.goto(url);
  await expect(other.getByRole('dialog', { name: 'Voyage partagé' })).toBeVisible();
  await other.getByRole('button', { name: 'Ajouter à mes voyages' }).click();
  await expect(other.getByRole('heading', { name: 'Castelo de São Jorge' })).toBeVisible();
  await other.close();
});
