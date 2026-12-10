// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import type { CoverageReportOptions } from 'monocart-coverage-reports';

/** Opciones del reporte de cobertura e2e (V8 de Chromium llevado a src/ con los mapas de fuentes). */
export const coverageOptions: CoverageReportOptions = {
  name: 'SISMO: cobertura de las pruebas e2e',
  outputDir: './coverage/e2e',
  reports: ['console-summary', 'json-summary', 'v8'],
  // Solo el código de la app servido por vite preview (no los scripts de Playwright ni extensiones).
  entryFilter: (entry) => /\/assets\/.+\.js(\?|$)/.test(entry.url),
  // Solo los archivos propios; se descartan las dependencias que vienen en los mismos paquetes.
  sourceFilter: (sourcePath) => sourcePath.includes('src/') && !sourcePath.includes('node_modules'),
  // Los archivos .ts y .tsx de src/ que ninguna prueba cargó cuentan con 0 % (sin estilos CSS).
  all: { dir: ['./src'], filter: (filePath) => /\.tsx?$/.test(filePath) && !/\.test\.ts$|\.d\.ts$/.test(filePath) },
};
