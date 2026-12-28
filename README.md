# Abona

PWA para llevar gastos compartidos y préstamos a cuotas sin interés. Next.js 16, TypeScript, MongoDB, Better Auth y shadcn/ui.

**Estado:** fase 1 de 5. Incluye registro, acceso con correo y Google, roles, gestión de usuarios y bitácora.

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
   docker compose run --rm --build cli npm run admin:create -- --email tu@correo.com --name "Tu nombre"
   ```

4. Abre el enlace. La aplicación queda en http://localhost:3000.

Si los puertos están ocupados, define `APP_PORT` o `MONGO_PORT` en `.env`. Si cambias `APP_PORT`, cambia también `BETTER_AUTH_URL`.

Si un admin pierde su acceso, repite el paso 3 con el mismo correo: genera otro enlace.

## Pruebas

```bash
docker compose run --rm --build test
```

Corre lint, tipos y Vitest contra `mongo-test`, un MongoDB aparte con los datos en memoria. No usa la base de la aplicación. Al terminar, `docker compose stop mongo-test` lo detiene.

## Desarrollo sin contenedor para la aplicación

```bash
docker compose up -d mongo
npm install
npm run dev
```

## Acceso con Google

Define `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, y registra `{BETTER_AUTH_URL}/api/auth/callback/google` como URI de redirección. En `/login` solo entra quien ya tiene usuario; en `/registro` se crea la cuenta como acreedor.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `app/` | Rutas |
| `features/` | Módulos: esquemas Zod, servicio, Server Actions y componentes |
| `lib/` | Autenticación, base de datos y utilidades |
| `models/` | Esquemas de Mongoose |
| `components/ui/` | Componentes de shadcn/ui |
| `tests/` | Pruebas unitarias y de integración |
