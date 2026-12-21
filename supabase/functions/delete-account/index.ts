// Setup type definitions for built-in Supabase Runtime APIs
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";

// Edge Function `delete-account`: deletes the authenticated caller's account.
// Every syncable table references auth.users(id) ON DELETE CASCADE, so deleting the
// auth user removes all of their cloud data in the same operation.
//
// Deploy: paste this file in Dashboard > Edge Functions > delete-account, or run
// supabase functions deploy delete-account --project-ref sfocymntasgrsayjzdra

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") {
      return Response.json({ error: "method_not_allowed" }, { status: 405 });
    }

    const userId = ctx.userClaims?.id;
    if (!userId) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }

    const { error } = await ctx.supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) {
      return Response.json({ error: "delete_failed" }, { status: 500 });
    }

    return Response.json({ deleted: true });
  }),
};
