// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Cobertura de las pruebas e2e (npm run coverage:e2e). Igual que playwright.config.ts, pero:
 *  - compila con mapas de fuentes (E2E_COVERAGE=1) y sirve en otro puerto, para no reutilizar el servidor normal;
 *  - el fixture de tests/fixtures.ts guarda la cobertura V8 de Chromium de cada página;
 *  - al terminar, tests/coverage-teardown.ts genera el reporte en coverage/e2e.
 */
const PORT = 4174;
// Lo leen los procesos de prueba (tests/fixtures.ts) al cargar esta configuración.
process.env.SISMO_E2E_COVERAGE = '1';

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  globalSetup: './tests/coverage-setup.ts',
  globalTeardown: './tests/coverage-teardown.ts',
  webServer: {
    ...(Array.isArray(base.webServer) ? base.webServer[0] : base.webServer!),
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: { VITE_DEMO: 'true', VITE_SISMO_API_URL: '', E2E_COVERAGE: '1' },
  },
});
