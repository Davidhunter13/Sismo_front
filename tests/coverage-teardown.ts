// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { CoverageReport } from 'monocart-coverage-reports';
import { coverageOptions } from './coverage-options';

/** Une la cobertura de todas las páginas y genera el reporte en coverage/e2e. */
export default async function globalTeardown(): Promise<void> {
  await new CoverageReport(coverageOptions).generate();
}
