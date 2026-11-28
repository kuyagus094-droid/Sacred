# SACRED APK STORE
1. **Aiven**: rotate your DB password. Copy the service CA certificate. Set `DATABASE_URL` and `DATABASE_CA` (use `\n` for newlines) in Vercel env vars.
2. **Cloudflare R2**: create a bucket; enable public access (r2.dev or custom domain) for images; create an API token (Object Read & Write). Add bucket CORS: AllowedMethods PUT, AllowedOrigins your site, AllowedHeaders `*`. APKs live under `apk/` and are only served via 5-minute signed URLs (you can restrict public access to `img/` with a custom-domain rule).
3. **Vercel**: push to GitHub, import the repo, add all variables from `.env.example` (ADMIN_EMAIL / ADMIN_PASSWORD create the first admin on first request; remove the password variable afterwards). Deploy. Visit `/admin`.
4. **Domain**: Vercel > Settings > Domains > add; set the DNS records it shows.
Local: `npm i && npx vercel dev`.
