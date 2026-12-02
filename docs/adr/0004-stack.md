# Stack: Next.js on Vercel, Neon Postgres via Drizzle, Better Auth

Next.js (App Router, server actions) hosted on Vercel; Neon serverless Postgres accessed through Drizzle ORM with the Neon serverless driver; Better Auth for the two owner logins, with the staff PIN check written in-house; Recharts for report charts; any stored files (such as images) go to Neon Object Storage, the S3-compatible storage in the same Neon project, not Cloudflare R2. All dates are Asia/Manila and all amounts are PHP, stored as integer centavos.
