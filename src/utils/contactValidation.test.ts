// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { describe, expect, it } from 'vitest';
import type { ContactInput } from '../types';
import { validateContact } from './contactValidation';

const valid: ContactInput = { name: 'Ana', relationship: 'Familiar', phone: '300 000 0004', email: 'ana@example.com', consent: true };

describe('validateContact: consentimiento del contacto', () => {
  it('un contacto completo y confirmado no tiene errores', () => {
    expect(validateContact(valid)).toEqual({});
  });
  it('sin la casilla de consentimiento no se puede guardar', () => {
    expect(validateContact({ ...valid, consent: false })).toHaveProperty('consent');
    expect(validateContact({ ...valid, consent: undefined })).toHaveProperty('consent');
  });
  it('el error de consentimiento se suma a los demás', () => {
    const errors = validateContact({ ...valid, email: '', consent: false });
    expect(Object.keys(errors).sort()).toEqual(['consent', 'email']);
  });
});
