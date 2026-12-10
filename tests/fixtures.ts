// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { test as base } from '@playwright/test';
import { CoverageReport } from 'monocart-coverage-reports';
import { coverageOptions } from './coverage-options';

export * from '@playwright/test';

/**
 * Igual que el `test` de Playwright, pero con npm run coverage:e2e (SISMO_E2E_COVERAGE=1) guarda la cobertura V8
 * de cada página de Chromium. En una ejecución normal no hace nada.
 */
export const test = base.extend({
  page: async ({ page, browserName }, provide) => {
    const on = process.env.SISMO_E2E_COVERAGE === '1' && browserName === 'chromium';
    if (on) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await provide(page);
    if (on) await new CoverageReport(coverageOptions).add(await page.coverage.stopJSCoverage());
  },
});
