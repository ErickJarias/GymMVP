# MulitaGym — Mensualidades y Reservas de Clases

MVP web para la administración de mensualidades (30 días) y reservas de clases de un gimnasio.

## Tecnologías

- **Frontend:** React, TypeScript, Tailwind CSS, Lucide Icons, Vite
- **Backend:** Cloudflare Workers + Hono
- **Base de datos:** Cloudflare D1 + Drizzle ORM
- **Zona horaria de negocio:** `America/Bogota` (UTC-5)

## Desarrollo local

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Aplicar migraciones a la base de datos D1 local:
   ```bash
   npm run db:migrate:local
   ```
3. Configurar variables locales en `.dev.vars` (ya incluido para desarrollo local):
   - `JWT_SECRET`
   - `ADMIN_SEED_EMAIL` (por defecto `admin@mulitagym.com`)
   - `ADMIN_SEED_PASSWORD` (por defecto `Admin1234!`)
4. Compilar y ejecutar localmente con Wrangler:
   ```bash
   npm run build
   npx wrangler dev
   ```
   O en modo desarrollo Vite:
   ```bash
   npm run dev
   ```

## Despliegue en Cloudflare

1. Crear la base de datos D1 en Cloudflare:
   ```bash
   npx wrangler d1 create mulita-gym-db
   ```
2. Actualizar `database_id` en `wrangler.toml` con el ID generado.
3. Aplicar migraciones remotas:
   ```bash
   npm run db:migrate:remote
   ```
4. Configurar el secreto JWT en producción:
   ```bash
   npx wrangler secret put JWT_SECRET
   ```
5. Compilar y desplegar:
   ```bash
   npm run build
   npx wrangler deploy
   ```
