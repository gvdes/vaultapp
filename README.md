# Plataforma DGA · Inventarios (Sistemas y Mantenimiento) — versión Quasar

**Vue 3 + Quasar (app-vite) + JavaScript.** Habla con la API Laravel + MySQL (`/api`). Reemplaza a la primera versión en React (archivada, no se entrega), operada por dos personas, cada una en su dominio (TI y Mantenimiento).

* **Fase 1 «solo inventario»:** el módulo de Compras Indirectas está construido pero **apagado** (variable `DGA_MODULO_COMPRAS=false` en el servidor; la app lee `GET /api/salud` al arrancar y oculta Compras: menús «Compras» y «Proveedores», tarjetas, KPIs y ligas públicas). Se suman el **árbol de ubicaciones** (menú «Ubicaciones»), el **responsable ligado al Directorio** y la **baja de personal** con devolución de equipos, cargos por pérdida y panel «Bajas con adeudo». Resumen y decisiones: `../LEEME_PRIMERO.md`; accesos por perfil: `../ACCESOS_POR_PERFIL.md`.
* Despliegue en el dominio de la empresa → **[DEPLOY.md](DEPLOY.md)**.
* Roles: `capturista` (Uriel, Líder de TI: opera **Sistemas**), `mantenimiento` (Gerencia de Mantenimiento: opera **Mantenimiento**), `admin` (Dirección: todo), `adquisiciones` (Analista de Adquisiciones: cotiza/compra, carga stock en ambos dominios y **administra a los solicitantes —líderes de área— en el Directorio, solo a ellos**), `finanzas` (aprueba compras y ve la bitácora; inventario solo lectura), `tesoreria` (entrega el efectivo de caja chica de las compras de efectivo; inventario solo lectura), `cuentas_por_pagar` (paga las compras por transferencia o tarjeta y mantiene el catálogo de proveedores; sin inventario), `talento` (solo lectura en inventario: responsivas, equipos por responsable, cargos por pérdida; gestiona el estado de cobro de los cargos y confirma las bajas de personal; administra el directorio, menos los roles críticos y el tope). `mantenimiento` además administra en el Directorio **solo a los colaboradores** (personas sin roles de proceso, o solo `solicitante`) y `solicitante` (solo lectura + solicitudes). **Dos clases de «usuarios»:** las **personas del Directorio** (solicitantes y líderes de área; sin contraseña) se administran en la app (`admin`, `talento`, `capturista` y, solo sobre solicitantes, `adquisiciones`); las **cuentas con acceso** solo con `php artisan dga:usuario` en el servidor (`../LEEME_PRIMERO.md`, «Dos clases de usuarios»). **Nada se borra:** todo se da de baja, se cancela o se desactiva, y cada cambio queda en una bitácora inmutable (ver DEPLOY.md). Cada operador da de alta su propio stock; los datos de compra de lo ya registrado solo los cambia Dirección/Adquisiciones.

## Arranque en desarrollo
```bash
npm install
npm run dev        # http://localhost:9000  (modo demo, sin backend)
npm run build      # genera dist/spa (para producción, en PowerShell: $env:VITE_API_URL='/api'; npm run build; NO en Git Bash)
npm run build:demo             # demo/demo.html (app completa, datos falsos)
npm run build:demo:inventario  # demo/demo_solo_inventario.html (sin Compras)
npm run test:compras     # reglas de Compras en modo local (351 comprobaciones)
npm run test:api         # cliente de la API (182 comprobaciones)
npm run test:inventario  # inventario Fase 1: responsables, baja de personal y cargos (205 comprobaciones)
npm run test:ubicaciones # árbol de ubicaciones (190 comprobaciones)
```
En modo demo/local el interruptor de Compras es `VITE_MODULO_COMPRAS` (por omisión `true`; `false` = modo «solo inventario»).
Usuarios demo (solo en `npm run dev`): `admin`, `soporte` (Uriel, TI), `mantenimiento`, `adquisiciones`, `finanzas`, `tesoreria`, `cuentas` (Cuentas por pagar), `talento`, `solicitante` — contraseña visible en la pantalla de login.
# vaultapp
