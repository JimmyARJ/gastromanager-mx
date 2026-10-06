# GastroManager MX

SaaS Multi-Tenant para administración de restaurantes y punto de venta.

## Requisitos
- Node.js 20+
- pnpm (Corepack)
- PostgreSQL 16 (vía Docker)

## Inicio Rápido (Desarrollo)
1. Inicia la Base de Datos: docker-compose up -d db
2. Instala dependencias: pnpm install
3. Prepara la BD: pnpm run db:setup
4. Inicia todo: pnpm run dev

Consulta la carpeta /docs para entender la arquitectura RLS y la Matriz RBAC.
