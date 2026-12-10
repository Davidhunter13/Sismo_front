// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { expect, test, type Page } from './fixtures';
import { goTo, onboard, readStorage, view } from './helpers';

/** Agrega un contacto real desde Contactos; `principal` marca «Contacto principal del correo». */
async function addContact(page: Page, name: string, email: string, principal = false) {
  await view(page).getByRole('button', { name: 'Agregar', exact: true }).click();
  const modal = page.locator('ion-modal');
  await modal.locator('ion-input[label="Nombre"] input').fill(name);
  await modal.locator('ion-input[label="Teléfono"] input').fill('320 349 8531');
  await modal.locator('ion-input[label="Correo electrónico"] input').fill(email);
  await modal.getByRole('radio', { name: 'Familiar' }).click();
  if (principal) await modal.locator('ion-toggle[aria-label="Contacto principal del correo"]').click();
  await page.waitForTimeout(300);
  await modal.getByText('Le informé y aceptó ser mi contacto de emergencia').click();
  await modal.getByRole('button', { name: 'Agregar contacto' }).click();
}

test('correo: el primer contacto es el principal y los demás van en copia oculta; se pueden marcar varios principales', async ({ page }) => {
  await onboard(page, false);
  await goTo(page, '/contactos', 'Contactos de confianza');
  const v = view(page);

  // Sin marcar ninguno, el primero queda como principal («Para»).
  await addContact(page, 'Luisa', 'luisa@example.com');
  await expect(v.locator('.contact-card', { hasText: 'Luisa' })).toContainText('Correo: principal');

  // El segundo, sin marcar, va en copia oculta.
  await addContact(page, 'Pedro', 'pedro@example.com');
  await expect(v.locator('.contact-card', { hasText: 'Pedro' })).toContainText('Correo: copia oculta');

  // Un tercero marcado como principal: hay dos principales.
  await addContact(page, 'Marta', 'marta@example.com', true);
  await expect(v.locator('.contact-card', { hasText: 'Marta' })).toContainText('Correo: principal');
  const contacts = (await readStorage(page)).contacts as { name: string; emailPrimary?: boolean }[];
  expect(contacts.filter((c) => c.emailPrimary).map((c) => c.name).sort()).toEqual(['Luisa', 'Marta']);
});

test('consentimiento: sin la casilla no se guarda; los contactos antiguos quedan con confirmación pendiente', async ({ page }) => {
  await onboard(page, false);
  // Contacto guardado antes de existir la casilla (sin consentAt).
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('sismo:v1:data') ?? '{}');
    d.contacts = [{ id: 'antiguo', name: 'Rosa', relationship: 'Familiar', phone: '3001112233', email: 'rosa@example.com', isSeed: false, createdAt: new Date().toISOString() }];
    localStorage.setItem('sismo:v1:data', JSON.stringify(d));
  });
  await page.reload();
  await goTo(page, '/contactos', 'Contactos de confianza');
  const v = view(page);
  const rosa = v.locator('.contact-card', { hasText: 'Rosa' });
  await expect(rosa).toContainText('Confirmación pendiente');

  // Nuevo contacto sin marcar la casilla: aparece el error y no se guarda.
  await v.getByRole('button', { name: 'Agregar', exact: true }).click();
  const modal = page.locator('ion-modal');
  await modal.locator('ion-input[label="Nombre"] input').fill('Tomás');
  await modal.locator('ion-input[label="Teléfono"] input').fill('320 349 8531');
  await modal.locator('ion-input[label="Correo electrónico"] input').fill('tomas@example.com');
  await modal.getByRole('radio', { name: 'Familiar' }).click();
  await modal.getByRole('button', { name: 'Agregar contacto' }).click();
  await expect(modal.getByText('Confirme que le informó y que aceptó ser su contacto de emergencia.')).toBeVisible();
  expect(((await readStorage(page)).contacts as { name: string }[]).map((c) => c.name)).toEqual(['Rosa']);

  // Con la casilla se guarda con la fecha de confirmación.
  await modal.getByText('Le informé y aceptó ser mi contacto de emergencia').click();
  await modal.getByRole('button', { name: 'Agregar contacto' }).click();
  await expect(v.locator('.contact-card', { hasText: 'Tomás' })).not.toContainText('Confirmación pendiente');
  const saved = ((await readStorage(page)).contacts as { name: string; consentAt?: string }[]).find((c) => c.name === 'Tomás');
  expect(saved?.consentAt).toBeTruthy();

  // Al editar el antiguo y confirmar, deja de estar pendiente.
  await rosa.getByRole('button', { name: 'Editar Rosa' }).click();
  await modal.getByText('Le informé y aceptó ser mi contacto de emergencia').click();
  await modal.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(rosa).not.toContainText('Confirmación pendiente');
});
