/** Error previsto de una regla del negocio: su mensaje se muestra a la persona. */
export abstract class DomainError extends Error {
  abstract readonly code: string;
  /** Campo del formulario al que corresponde, si lo hay. */
  readonly field?: string;
}
