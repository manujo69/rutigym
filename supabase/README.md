# Supabase (rutigym)

Project: `sfocymntasgrsayjzdra` (region EU).

## Apply the schema

1. Open the project dashboard → **SQL Editor** → new query.
2. Paste the whole file `supabase/migrations/20261221180000_cloud_sync.sql` and click **Run**.
   It creates the 9 syncable tables (with `user_id`, `updated_at`, `deleted_at` and RLS per user),
   plus the public-read `app_config` table. It is safe to paste more than once.
3. Verify in **Authentication → Policies** or **Table Editor** that every sync table shows RLS enabled.

## Deploy the account deletion function

Dashboard → **Edge Functions** → **Create a new function** named `delete-account`, paste
`supabase/functions/delete-account/index.ts`, and deploy. Its URL is
`https://sfocymntasgrsayjzdra.supabase.co/functions/v1/delete-account`.

Or with the CLI (needs `supabase login` and `supabase link --project-ref sfocymntasgrsayjzdra`):

```
supabase functions deploy delete-account --project-ref sfocymntasgrsayjzdra
```

## Auth settings

- **Authentication → Providers → Email**: enabled; confirm email is not needed because the app
  uses the 6-digit OTP (`signInWithOtp` + `verifyOtp`).
- **Authentication → SMTP Settings**: configure a custom SMTP (Resend, Brevo, …) before opening
  registration to other people; Supabase's default sender only delivers to organization members.
- **Authentication → URL Configuration**: no redirect URLs are needed (no magic links / deep links).

## Client keys

- **Project Settings → API**: `Project URL` and `anon public key` go into the app's environment.
- Never ship the `service_role` key in the app; only the `delete-account` Edge Function uses it
  from its server-side environment.
