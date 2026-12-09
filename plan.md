# Christmas Tree Ratings — Plan

**Total time box: 60 min** (team decision). 0–10 deploy the empty app · 10–15 plan · 15–45 build · 45–55 ship & swap · 55–60 security + presentation.

## Status
| Track | Status |
|---|---|
| Build | All 4 phases coded; lint + typecheck + build pass. ⏳ Not yet tested against the real database (needs the SQL applied + env vars) |
| Deployment | ✅ Live at https://christmastree1234.vercel.app, loads in a private window without a Vercel login |
| External testing (other team) | ⏳ not started |

**Public URL to share:** https://christmastree1234.vercel.app (production domain; do NOT share the long per-deployment URL)
**Repo:** https://github.com/sintijamarkus/christmastree
**Supabase project ref:** `hikdmmbdfirzydtlzxwv` (https://hikdmmbdfirzydtlzxwv.supabase.co), confirmed by the Driver

## Scope (Product Owner: draft accepted by default because of the 1-hour limit; veto any line)
**Can do**
1. Continue with Google to sign up / sign in; session survives refresh; Sign out
2. Add a tree: one photo plus an optional title (many trees per user)
3. My Trees: list my posts and delete one after confirming (photo + ratings removed too)
4. Home: one random tree with 1–5 star voting
5. One vote per tree; no voting on your own tree
6. After voting: average, vote count, "Next tree"
7. A clear message when there are no trees left to rate

**Not today:** editing trees or votes · comments/likes/sharing/leaderboards · profiles/avatars · non-Google login · admin/moderation · multiple photos, cropping, filters · notifications/email

## Team decisions
- Stack: **Next.js 16 (App Router) + Supabase (Postgres, Auth, Storage) + Vercel**.
- Migrations: the AI writes versioned SQL in `supabase/migrations/`; the **Driver runs it in the Supabase SQL Editor** (no CLI, to save time). Confirm the project ref before running.
- Commits: the AI commits locally; the Driver pushes if git asks for GitHub credentials.
- Auth runs in the browser (supabase-js, PKCE flow, session in localStorage) → no server secrets are needed at all. Only the URL + publishable key go into env vars.
- Google OAuth consent screen: **External + Published** so the other team isn't blocked by the test-user list (only basic scopes, so no Google verification is needed).
- Photos: JPEG/PNG/WebP, max 5 MB (enforced by the Storage bucket = backend). Title max 100 chars (DB check constraint).

## Data model
```
auth.users (Supabase-managed; holds Google email — never exposed by our API)
   │ 1
   ├──< trees    id uuid PK · owner_id → auth.users · title text(≤100, optional) · image_path (unique) · created_at
   │               │ 1
   └──< ratings ───┘<  id · tree_id → trees ON DELETE CASCADE · voter_id → auth.users · stars smallint CHECK 1..5 · created_at
                      UNIQUE (tree_id, voter_id) · trigger rejects voter = tree owner
Storage bucket "trees": public read, files at "<owner_id>/<uuid>.<ext>"
```

## Permissions
| Action | Signed-out visitor | Signed-in user | Tree owner |
|---|---|---|---|
| See a random tree (photo + title) | ✅ | ✅ (only unrated, not own) | — |
| See who owns / who voted | ❌ | ❌ (only own votes) | ❌ |
| See average + vote count | ❌ | ✅ after voting | ✅ own trees |
| Upload a tree | ❌ | ✅ into own folder only | ✅ |
| Vote | ❌ (prompted to sign in) | ✅ once per tree, 1–5 | ❌ own tree |
| Change a vote | ❌ | ❌ | ❌ |
| Delete a tree / its photo | ❌ | ❌ others' | ✅ own (ratings cascade) |

## Docs used
- Supabase Google login: https://supabase.com/docs/guides/auth/social-login/auth-google
- Redirect URLs: https://supabase.com/docs/guides/auth/redirect-urls
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Storage access control: https://supabase.com/docs/guides/storage/security/access-control
- Storage bucket limits: https://supabase.com/docs/guides/storage/buckets/fundamentals
- Vercel env vars: https://vercel.com/docs/environment-variables
- Vercel Deployment Protection: https://vercel.com/docs/deployment-protection
- Google OAuth audience / publishing status: https://support.google.com/cloud/answer/15549945

## Phases
### Milestone 2: empty app deployed
- [x] Next.js shell, `.env.example`, git init
- [x] Push to GitHub
- [x] Import into Vercel, add env vars (type Config), redeploy
- [ ] Opened on a phone + in a private window without a Vercel login (Tester)

### Phase 1: database and permissions
- [x] Migration `supabase/migrations/20261209120000_trees_ratings.sql`
- [x] Both migrations applied to `hikdmmbdfirzydtlzxwv` (Driver, SQL Editor)
- [x] Verified via the REST API as a signed-out visitor: next_tree works; rate_tree, inserting a tree, reading ratings and reading trees.owner_id are all denied (42501)
- [ ] Backend checks: self-vote rejected, duplicate vote ignored, stars=6 rejected, other user can't delete

### Phase 2: Google accounts
- [x] Google OAuth consent screen: External, **In production** (Branding completed, authorized domains christmastree1234.vercel.app + hikdmmbdfirzydtlzxwv.supabase.co)
- [ ] Google OAuth client + Supabase Google provider (Driver)
- [ ] Supabase URL config: Site URL = Vercel URL; Redirect URLs = `http://localhost:3000/**`, `https://<vercel-domain>/**`
- [ ] Sign in, refresh keeps the session, Sign out

### Phase 3: upload and delete
- [x] (coded, untested) Add a tree (preview, validation, error states, rollback of the photo if the DB insert fails)
- [x] (coded, untested) My Trees with confirm-delete (row → ratings cascade → photo removed; retry if photo removal fails)

### Phase 4: rate and advance
- [x] (coded, untested) Random tree home, stars, results, Next tree, empty state
- [ ] Signed-out star → Google → back to the same tree
- [ ] Double-click / Back can't double-vote (idempotent `rate_tree` + UNIQUE)

### Milestone 5: ship and swap (acceptance test in the brief)
### Milestone 6: security review
- [ ] Supabase Security Advisor reviewed
- [ ] Cleanup owner after the exercise: _TBD_
