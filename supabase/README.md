# supabase/

Database migrations (`migrations/`), Edge Functions (`functions/`) and SQL tests (`tests/`) for
project `onrsnvfdrmdabdfpbmfv`.

## Account deletion

When someone deletes their ROAR account in Clerk, Clerk sends a `user.deleted` webhook to the
`clerk-webhook` Edge Function. The function checks the Svix signature, then calls
`private.delete_user_data(<clerk user id>)`, which removes that person's data in one transaction.

```
Clerk (user.deleted) ──Svix-signed POST──▶ functions/v1/clerk-webhook ──rpc──▶ private.delete_user_data(uid)
```

### What gets deleted

| Table | What | Action |
| --- | --- | --- |
| `reactions` | their reactions | deleted |
| `replies` | their replies | deleted |
| `takes` | their takes, plus other people's replies and reactions on those takes | deleted |
| `notifications` | their notifications | deleted |
| `favorites` | their favorites | deleted |
| `saves` | their ♥ saves (bets, moments, games) | deleted |
| `push_subscriptions` | their devices for push notifications | deleted |
| `feedback` | the notes they sent from the Feedback sheet | deleted |
| `follows` | what they follow, and everyone's follows of them | deleted |
| `profile_settings`, `profile_private` | settings, birthday, PIN hash | deleted |
| `admins` | their admin row | deleted |
| `review_log` | review actions they took | **kept**, `actor_id` set to `deleted_user` |
| `profiles` | their profile (frees the handle) | deleted last |

`review_log` is the audit trail for public bet content. Its snapshots hold no personal data, and
other rows point at it (`undoes`), so its rows stay and only the actor id is removed.

The counters stay correct: `bet_ideas.tails/fades/comments` and `handicappers.followers` are
updated by the triggers in schema `private` as the rows go. Two triggers added with this feature
cover every take deletion: a take's replies are deleted *before* the take, so `comments` goes
down for them too, and reactions on a deleted take or reply are removed with it.

The function returns row counts per table, for example `{"takes": 1, "replies": 3, ...}`.
Calling it again for the same id returns all zeros, so a webhook delivered twice is harmless.

### Adding a new per-user table

1. In a new migration, `create or replace function private.delete_user_data(uid text)`. Copy
   the current body from the latest migration that defines it, and add your table **above** the
   `ADD NEW PER-USER TABLES ABOVE THIS LINE` comment:
   ```sql
   delete from public.saves where user_id = uid;
   get diagnostics n = row_count; counts := counts || jsonb_build_object('saves', n);
   ```
   Delete rows that a counter trigger depends on before the rows the trigger looks up (replies
   before takes, takes before profiles). If the table is an audit or shared record, anonymize
   it instead of deleting, and say why in the migration.
2. Give the new table's user column a foreign key to `profiles (id) on delete cascade` as well,
   as a safety net.
3. Run `tests/delete_user_data_test.sql`. It checks every `user_id` / `author_id` / `actor_id` /
   `owner_id` / `created_by` column, and every column with a foreign key to `profiles`, so a
   table you forgot shows up as a failure. Add your table to the scenario so the test shows its
   rows are deleted.

### Tests

```bash
deno test supabase/functions/clerk-webhook   # signature verification + handler (12 tests)
```

`tests/delete_user_data_test.sql` is one `DO` block that always ends by raising an exception, so
everything it writes is rolled back. Expect `ERROR: delete_user_data test PASSED (rolled back): ...`.

### Deploying

```bash
supabase functions deploy clerk-webhook --no-verify-jwt --project-ref onrsnvfdrmdabdfpbmfv
```

`verify_jwt` must be off: Clerk can't send a Supabase JWT, so the Svix signature is the only
authentication. Until `CLERK_WEBHOOK_SIGNING_SECRET` is set, the function answers every request
with 503 and deletes nothing.

### Connecting Clerk (owner, one time per Clerk instance)

1. Clerk Dashboard → the ROAR app (`app_3JxQGmw3syY7ytZ45GXLsGEC3Yv`) → **Development** instance →
   **Configure → Webhooks** → **Add Endpoint**.
2. Endpoint URL: `https://onrsnvfdrmdabdfpbmfv.supabase.co/functions/v1/clerk-webhook`
3. Subscribe to events: tick **`user.deleted`** only. Click **Create**.
4. On the endpoint page, copy the **Signing Secret** (it starts with `whsec_`).
5. Set it as the Edge Function secret `CLERK_WEBHOOK_SIGNING_SECRET`. Either use the Supabase
   MCP `create_edge_function_secret`, which opens a prompt so the value never passes through the
   AI client, or go to Supabase Dashboard → Edge Functions → Secrets → add
   `CLERK_WEBHOOK_SIGNING_SECRET`. No redeploy needed.
6. Back in Clerk, open the endpoint's **Testing** tab and send a `user.deleted` example. Expect a
   `200` response with `{"ok":true,"deleted":{...all zeros...}}`, because the example user has no
   data here.

Do the same again for the production instance when it exists. It has its own signing secret, so
either point it at a separate function or store that secret too.
