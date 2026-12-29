# Abona

PWA para llevar gastos compartidos y préstamos a cuotas sin interés. Next.js 16, TypeScript, MongoDB, Better Auth y shadcn/ui.

**Estado:** fase 3 de 5. Incluye registro, acceso con usuario y contraseña, roles, gestión de usuarios, bitácora, cuentas en común con sus cargos y cuotas, y depósitos con comprobante en Google Drive.

| Quién | Puede crear |
| --- | --- |
| Sin usuario | Su propia cuenta, siempre como acreedor (`/registro`) |
| Admin | Usuarios admin, acreedor y deudor (`/admin/usuarios`) |
| Acreedor | Deudores (`/acreedor/deudores`) |
| Deudor | Nada. Entra con la invitación de su acreedor |

## Empezar con Docker

1. Copia `.env.example` como `.env` y define `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).
2. Levanta la aplicación y MongoDB:

   ```bash
   docker compose up -d --build
   ```

3. Crea el primer admin. El comando imprime un enlace para definir su contraseña:

   ```bash
   docker compose run --rm --build cli npm run admin:create -- --username tu_usuario --name "Tu nombre"
   ```

4. Abre el enlace. La aplicación queda en http://localhost:3000.

También se puede abrir por un túnel, como el de VS Code: `compose.yaml` agrega `localhost:3000` a los orígenes que aceptan las Server Actions. Los enlaces de invitación usan siempre `BETTER_AUTH_URL`.

Si los puertos están ocupados, define `APP_PORT` o `MONGO_PORT` en `.env`. Si cambias `APP_PORT`, cambia también `BETTER_AUTH_URL`.

Si un admin pierde su acceso, repite el paso 3 con el mismo usuario: genera otro enlace.

## Cargos mensuales

En Vercel, `vercel.json` llama a `GET /api/cron/charges` cada día a la 1:00 de Guatemala. Define `CRON_SECRET` en el proyecto de Vercel; sin él la ruta responde 401. En local no hay cron, así que la tarea se corre a mano:

```bash
docker compose run --rm --build cli npm run charges:generate
```

Se puede repetir sin duplicar cargos, y recupera los meses que se hayan saltado.

## Enlace del deudor

En el detalle de cada cuenta, el botón **Enlace** de cada deudor da una dirección `/r/[token]` para copiar o compartir. Quien la abre ve el saldo, los cargos o cuotas y los depósitos de ese deudor en esa cuenta, y puede enviar depósitos sin contraseña. Desde ahí el acreedor puede cambiarla por otra o desactivarla, y la anterior deja de servir de inmediato. También deja de servir si un admin desactiva al deudor.

Requiere `LINK_SIGNING_SECRET`. Los enlaces usan siempre `BETTER_AUTH_URL`.

## Resumen y CSV

`/acreedor` suma las cuentas activas: por cobrar, cobrado en el mes, vencido y préstamos por recuperar. El CSV (`/api/reports/accounts.csv`) trae una fila por deudor y cuenta, con las archivadas.

## Google Drive

Cada acreedor conecta su Drive en `/acreedor/drive` y sus comprobantes se guardan ahí, en una carpeta por cuenta. En cada cuenta, el acreedor pega el enlace de su carpeta; la carpeta debe ser de su propio Google Drive y distinta en cada cuenta. La aplicación usa el permiso `drive.file`, así que la primera vez Google le pide elegir esa carpeta para darle acceso.

1. En Google Cloud, activa **Google Drive API** y **Google Picker API**.
2. Publica la pantalla de consentimiento en producción con el permiso `drive.file`. En modo de prueba la conexión vence a los 7 días.
3. Crea un cliente de OAuth de tipo aplicación web con la URI de redirección `{BETTER_AUTH_URL}/api/drive/callback`.
4. Crea una clave de API para Google Picker, la ventana donde se autoriza la carpeta. Si la limitas por sitio web, incluye `https://docs.google.com/*`.
5. Completa en `.env` los valores de Google, `TOKEN_ENCRYPTION_KEY` y `LINK_SIGNING_SECRET`.

Google regresa siempre a `BETTER_AUTH_URL`, así que en local la conexión se hace desde http://localhost:3000 y no desde un túnel. Después de conectar, los depósitos funcionan también por el túnel.

Sin estos valores la aplicación funciona igual, pero los depósitos se registran sin comprobante.

## Pruebas

```bash
docker compose run --rm --build test
```

Corre lint, tipos y Vitest contra `mongo-test`, un MongoDB aparte con los datos en memoria. No usa la base de la aplicación. Al terminar, `docker compose stop mongo-test` lo detiene.

El flujo de depósitos, enlaces y resúmenes se prueba en un navegador contra la aplicación compilada, con un Google simulado:

```bash
docker compose run --rm --build e2e
```

## Desarrollo sin contenedor para la aplicación

```bash
docker compose up -d mongo
npm install
npm run dev
```

## Usuarios

Cada persona entra con **usuario y contraseña**. El correo y el teléfono son opcionales, y el usuario no se cambia. Si un admin se creó antes de que existieran los usuarios, repite el paso 3 con `--username`, `--name` y su `--email` para asignarle uno.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `app/` | Rutas |
| `features/` | Módulos: esquemas Zod, servicio, Server Actions y componentes |
| `lib/` | Autenticación, base de datos y utilidades |
| `models/` | Esquemas de Mongoose |
| `components/ui/` | Componentes de shadcn/ui |
| `tests/` | Pruebas unitarias, de integración y de navegador (`e2e/`) |
