// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { CoverageReport } from 'monocart-coverage-reports';
import { coverageOptions } from './coverage-options';

/** Borra la cobertura de una ejecución anterior antes de empezar. */
export default async function globalSetup(): Promise<void> {
  new CoverageReport(coverageOptions).cleanCache();
}
