# Abona

PWA para llevar gastos compartidos y préstamos a cuotas sin interés. Next.js 16, TypeScript, MongoDB, Better Auth y shadcn/ui.

**Estado:** fase 1 de 5. Incluye registro, acceso con usuario y contraseña, roles, gestión de usuarios y bitácora.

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

Si los puertos están ocupados, define `APP_PORT` o `MONGO_PORT` en `.env`. Si cambias `APP_PORT`, cambia también `BETTER_AUTH_URL`.

Si un admin pierde su acceso, repite el paso 3 con el mismo usuario: genera otro enlace.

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

## Cuentas

Cada persona entra con **usuario y contraseña**. El correo y el teléfono son opcionales, y el usuario no se cambia. Si un admin se creó antes de que existieran los usuarios, repite el paso 3 con `--username`, `--name` y su `--email` para asignarle uno.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `app/` | Rutas |
| `features/` | Módulos: esquemas Zod, servicio, Server Actions y componentes |
| `lib/` | Autenticación, base de datos y utilidades |
| `models/` | Esquemas de Mongoose |
| `components/ui/` | Componentes de shadcn/ui |
| `tests/` | Pruebas unitarias y de integración |
