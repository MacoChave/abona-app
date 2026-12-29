/**
 * Política de contenido. Solo corren scripts con el nonce de la petición y los que ellos cargan,
 * como Google Picker, que además abre sus ventanas en docs.google.com.
 */
export function buildCsp(nonce: string, isDevelopment: boolean): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // React lo usa en desarrollo para mostrar mejor los errores.
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
    ],
    // Los avisos (sonner), los menús y Google Picker insertan estilos sin nonce.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", "https://*.gstatic.com", "https://*.googleusercontent.com"],
    "frame-src": ["https://docs.google.com", "https://accounts.google.com", "https://content.googleapis.com"],
    "connect-src": ["'self'", "https://apis.google.com"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]: [string, string[]]): string => `${name} ${values.join(" ")}`)
    .join("; ");
}
