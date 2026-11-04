# Ticket Dashboard

Dokumentasi teknis enterprise untuk aplikasi internal monitoring dan operasional ticket berbasis Next.js, Prisma, Socket.IO, dan Discord integration.

## 1) Executive Summary

Ticket Dashboard adalah aplikasi operasional support desk yang menyediakan:

- pemantauan ticket real-time,
- assignment ticket ke agent (manual atau otomatis),
- integrasi Discord untuk ingest ticket dan transfer antar departemen,
- panel admin untuk settings, user management, dan reporting performa agent.

## 2) Current State (per branch saat ini)

Kondisi aktual repository saat dokumentasi ini ditulis:

- Framework: Next.js App Router (`next@16`).
- Runtime server: custom server `server.ts` (bukan `next dev` langsung).
- Database: MySQL/MariaDB via Prisma.
- Auth: signed session cookie (`td_session`) + endpoint `auth/me`.
- Guard admin: endpoint `/api/admin/*` sudah dilindungi `requireAdmin(request)`.
- CI/CD: menggunakan GitLab CI melalui `.gitlab-ci.yml`.

## 3) Technology Stack

### Application
- Next.js 16
- React 19
- TypeScript
- Tailwind CSS 4

### Data & Auth
- Prisma ORM
- MySQL/MariaDB
- bcryptjs untuk hash password
- HMAC-signed cookie session

### Realtime & Integrations
- Socket.IO (server + client)
- Discord.js (bot)
- Discord Webhook API

## 4) High-Level Architecture

```text
Discord Channel/Webhook
	|
	v
  Next.js API Routes  <--> Prisma <--> MySQL/MariaDB
	|
	v
 Custom Node Server (server.ts) + Socket.IO
	|
	v
   Dashboard UI (Agent/Admin)
```

### Runtime Flow Utama

1. `server.ts` menyalakan Next request handler + Socket.IO.
2. `startDiscordBot()` memuat konfigurasi Discord dari tabel `Settings`.
3. Pesan Discord dengan format ticket diparse, lalu disimpan sebagai `Ticket`.
4. Auto-assign berjalan sesuai algoritma aktif (`assign_algorithm`).
5. Event `tickets:updated` diemit agar UI sinkron real-time.

## 5) Repository Structure

```text
.
├── server.ts
├── prisma/
│   ├── schema.prisma
│   └── seed.ts
├── scripts/
│   └── load-webhook.ts
└── src/
    ├── app/
    │   ├── api/
    │   ├── dashboard/
    │   └── login/
    ├── components/
    └── lib/
```

Folder paling kritikal:

- `src/lib/discord.ts`: lifecycle bot Discord, parsing message, reaction, transfer.
- `src/lib/assign.ts`: implementasi auto-assignment.
- `src/lib/auth-session.ts` + `src/lib/auth.ts`: session handling dan admin guard.
- `src/app/api/*`: surface area API untuk frontend dan integrasi.

## 6) Configuration Matrix

### 6.1 Environment Variables

Wajib:

- `DATABASE_URL` -> koneksi MySQL/MariaDB untuk Prisma.

Direkomendasikan:

- `SESSION_SECRET` -> secret signing cookie session (wajib di production).
- `NODE_ENV` -> `development` / `production`.
- `PORT` -> default `3000`.

Untuk script load test:

- `LOAD_TEST_TARGET` (opsional)
- `LOAD_TEST_MODE` (opsional: `api` / `discord`)

### 6.2 Database Settings (`Settings` table)

Kunci yang digunakan aplikasi:

- `discord_bot_token`
- `discord_channel_id`
- `discord_webhook_url`
- `department_channels` (JSON map departemen -> channel id)
- `assign_algorithm` (`least_loaded`, `round_robin`, `random`, `manual`)
- `assign_algorithm_logs`
- `assign_algorithm_cooldown_until`
- `web_app_version`
- `whats_new_title`
- `whats_new_release_date`
- `whats_new_changes`

## 7) Security Model

### 7.1 Authentication

- Login melalui `POST /api/auth/login`.
- Server membuat signed cookie `td_session` (HTTP-only, `sameSite=lax`, max-age 7 hari).
- Verifikasi sesi via `GET /api/auth/me`.

### 7.2 Authorization

- Endpoint `/api/admin/*` mewajibkan user admin (`requireAdmin`).
- Non-admin akan mendapat `401 Unauthorized`.

### 7.3 Security Notes (Enterprise)

- Pastikan `SESSION_SECRET` di-set unik dan panjang di production.
- App masih menggunakan `localStorage` untuk sebagian state UI (bukan sumber otorisasi utama).
- Gunakan TLS/HTTPS end-to-end agar cookie aman in-transit.

## 8) Local Development Runbook

### Prerequisites

- Node.js 20+
- npm 10+
- MySQL/MariaDB aktif

### Bootstrap

```bash
npm install
npm run db:generate
npm run db:push
npm run db:seed
```

### Menjalankan aplikasi

```bash
npm run dev
```

Catatan penting:

- Server bind ke host `172.26.0.1` (`server.ts`).
- Log startup menampilkan `http://localhost:${PORT}`, namun binding aktual mengikuti host di atas.

### Akun seed default

- Username: `admin`
- Password: `admin`

Wajib diganti segera setelah first login.

## 9) Production Runbook

### Build & start

```bash
npm install
npm run db:generate
npm run build
npm run start
```

### Minimal production checklist

1. Set `DATABASE_URL` production.
2. Set `SESSION_SECRET` production.
3. Isi settings Discord di database (`discord_bot_token`, `discord_channel_id`, dll).
4. Pastikan reverse proxy mengarah ke host/port runtime aplikasi.
5. Validasi endpoint kritikal:
   - `GET /api/discord/status`
   - `GET /api/auth/me` (dengan sesi valid)
   - `GET /api/admin/settings` (akun admin)

## 10) NPM Scripts

- `npm run dev` -> jalankan development server via `tsx watch server.ts`
- `npm run build` -> build Next.js
- `npm run start` -> jalankan production server (`tsx server.ts`)
- `npm run lint` -> linting
- `npm run db:generate` -> generate Prisma client
- `npm run db:push` -> sinkronisasi schema ke DB
- `npm run db:seed` -> seed initial admin
- `npm run load:webhook` -> load test webhook/API

## 11) GitLab CI/CD Flow

Pipeline didefinisikan di `.gitlab-ci.yml` dengan 3 stage:

1. `test` -> job `lint`
2. `build` -> job `build`
3. `deploy` -> job `deploy_staging` atau `deploy_production`

### 11.1 Trigger Rules (workflow)

Pipeline hanya berjalan untuk branch:

- `master`
- `staging`

Branch lain akan di-skip oleh rule `when: never`.

### 11.2 Job Breakdown

#### `lint` (stage `test`)

- image: `node:20-alpine`
- langkah:
   - `npm ci`
   - `npm run lint`

#### `build` (stage `build`)

- image: `node:20-alpine`
- langkah:
   - `npm ci`
   - `npm run db:generate`
   - `npm run build`

#### `deploy_staging` (stage `deploy`)

- jalan hanya saat branch `staging`.
- image: `alpine:3.20`.
- install dependency deploy: `openssh-client`, `sshpass`.
- SSH ke server target, lalu eksekusi:
   1. siapkan folder `/var/www/ticket-dashboard/staging`
   2. backup `public/uploads`
   3. bersihkan release lama, lalu extract artifact baru
   4. restore `public/uploads`
   5. tulis `.env` (`DATABASE_URL`, `PORT=3112`)
   6. `npm ci`, `npm run db:generate`, `npm run db:push`, `npm run build`
   7. restart/start PM2 app `ticket-dashboard-staging`
   8. `pm2 save`

#### `deploy_production` (stage `deploy`)

- jalan hanya saat branch `master`.
- pola sama seperti staging, dengan parameter production:
   - folder `/var/www/ticket-dashboard/prod`
   - backup `public/uploads` sebelum cleanup release
   - restore `public/uploads` setelah extract release baru
   - `.env` menggunakan `DATABASE_URL_PROD`, `PORT=3111`
   - PM2 app `ticket-dashboard-prod`

### 11.3 Variables/Secrets yang Wajib di GitLab CI

Set minimal variable berikut di GitLab (CI/CD Variables):

- `SSH_HOST`
- `SSH_USERNAME`
- `SSH_PASSWORD`
- `DATABASE_URL_STAGING`
- `DATABASE_URL_PROD`

Rekomendasi:

- tandai sebagai **Masked** dan **Protected**.
- batasi scope variable production ke branch protected (`master`).
- gunakan deploy key/SSH key (lebih aman) sebagai pengganti `sshpass` jika memungkinkan.

## 12) API Catalog

### 12.1 Auth

- `POST /api/auth/login`
- `GET /api/auth/me`

### 12.2 User

- `PATCH /api/users/change-password`

### 12.3 Agents

- `GET /api/agents`
- `POST /api/agents`
- `PATCH /api/agents`

### 12.4 Tickets

- `GET /api/tickets`
- `PATCH /api/tickets/[id]`
- `POST /api/tickets/[id]/transfer`

### 12.5 Settings

- `GET /api/settings/public`
- `GET /api/settings/assignment`
- `PUT /api/settings/assignment`
- `POST /api/settings/assignment`

### 12.6 Admin (guarded)

- `GET /api/admin/reports/agents`
- `GET /api/admin/users`
- `POST /api/admin/users`
- `PATCH /api/admin/users/[id]`
- `DELETE /api/admin/users/[id]?id=...`
- `GET /api/admin/settings`
- `PUT /api/admin/settings`
- `DELETE /api/admin/tickets`
- `POST /api/admin/discord/reload`

### 12.7 Utility / Integration

- `GET /api/shift`
- `GET /api/discord/status`
- `POST /api/webhook/test`

## 13) Assignment Algorithm Governance

Mode algoritma:

- `least_loaded`
- `round_robin`
- `random`
- `manual`

Perubahan algoritma melalui `PUT /api/settings/assignment`:

- Jika tidak ada online agent -> langsung apply.
- Jika ada online agent -> sistem membuat approval request.
- Approval diproses via `POST /api/settings/assignment` (`agree`, `disagree`, `cancel`).
- Event socket dipakai untuk broadcast progres approval.

## 14) Discord Integration Operational Notes

### Input format ticket dari Discord

Pesan wajib memuat pola:

```text
[#<id> - <subject>](<https://link-ticket>)
```

Jika format valid:

1. Ticket dibuat di DB.
2. Auto-assignment dieksekusi (kecuali mode `manual`).
3. Reaction emoji dipasang sesuai `agent.reactionEmoji` (jika ada).

### Transfer department

Endpoint `POST /api/tickets/[id]/transfer` akan:

- kirim message transfer ke channel target,
- fallback ke `discord_channel_id` jika mapping departemen tidak ada,
- update ticket jadi `ANSWERED` dan unassign agent.

## 15) Database Model Summary

Model utama:

- `User` (akun login)
- `Agent` (profil operasional)
- `Ticket` (entitas tiket)
- `Assignment` (riwayat assignment)
- `Settings` (konfigurasi key-value)

Status ticket (`TicketStatus`):

- `NEW`
- `ASSIGNED`
- `INPROG`
- `CHECKING`
- `ANSWERED`

## 16) Observability & Troubleshooting

### Log points penting

- startup server (`server.ts`)
- status discord reload/connect (`src/lib/discord.ts`)
- error shift API (`/api/shift`)
- error auth me (`/api/auth/me`)

### Kasus umum

1. **Login berhasil tapi akses admin gagal**
   - cek field `isAdmin` di tabel `User`.
2. **Discord bot tidak connect**
   - cek `discord_bot_token` dan `discord_channel_id` di `Settings`.
3. **Ticket tidak real-time update**
   - pastikan app berjalan via `server.ts` (Socket.IO aktif).
4. **DB error saat startup**
   - validasi `DATABASE_URL` dan ketersediaan DB.

## 17) Load Test (Webhook & Discord)

Script: `scripts/load-webhook.ts`

Contoh:

```bash
# default target: http://localhost:3000/api/webhook/test
npm run load:webhook

# 1000 request, concurrency 50
npm run load:webhook -- --total 1000 --concurrency 50

# target custom API
npm run load:webhook -- --target https://your-domain.com/api/webhook/test --total 500 --concurrency 25

# mode Discord direct (dengan retry 429)
npm run load:webhook -- --mode discord --target "https://discord.com/api/webhooks/xxx/yyy" --total 500 --concurrency 25
```

Parameter:

- `--target` / `-t`
- `--mode` (`api` / `discord`)
- `--total` / `-n` (default `200`)
- `--concurrency` / `-c` (default `20`)
- `--delay` / `-d` (ms)
- `--timeout` / `-m` (ms)
- `--retries` / `-r` (default `5`, relevan untuk mode `discord`)

## 18) Enterprise Hardening Backlog (Recommended)

Prioritas implementasi lanjutan:

1. Tambahkan migration workflow terstruktur (`prisma migrate deploy`) untuk production change control.
2. Tambahkan audit log persist untuk aksi admin kritikal (delete tickets, edit users, ubah settings).
3. Tambahkan health endpoint internal (`/api/health`) untuk readiness/liveness probe.
4. Tambahkan rate-limit untuk endpoint auth dan webhook test.
5. Tambahkan strategi rollback otomatis ketika deploy gagal setelah `db:push` atau restart PM2.

---

## Appendix: Quick Command Reference

```bash
# install & setup
npm install && npm run db:generate && npm run db:push && npm run db:seed

# dev
npm run dev

# prod
npm run build && npm run start

# lint
npm run lint
```
