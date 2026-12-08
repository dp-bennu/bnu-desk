# Temporary testing release

At the owner's request, TEST_MODE=true in public/app.js opens the editor without sign-in. Tournament requests use the isolated btc-browser-test-v1 browser storage, never the server. Online endpoints still require verified ownership. Existing online data and Supabase settings are retained. Restore TEST_MODE=false and the online UI wording to re-enable the account workflow. Export JSON before clearing browser storage.

# Online authentication and tournament workflow

The public Site uses Supabase Auth (email/password and Google) and Sites D1 for tournament records. Existing runtime variables SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are used. No service-role key is needed.

Production URL: https://dtr-tournament-desk.buzzycove17.chatgpt.site/

## Provider configuration still requiring owner verification
- Allow the production root redirect and /?recover=1 in Supabase Authentication URL Configuration.
- Enable the Google provider with a Google OAuth web client; callback is the Supabase /auth/v1/callback URL. The Google client secret belongs only in Supabase.
- Configure production SMTP for external email confirmations and password recovery.
- Real email confirmation and Google sign-in have not been tested by the agent with a user's credentials.

## Application behavior
- After sign-in, the home page lists only tournaments owned by the verified user. Empty accounts have no sample data.
- Create a tournament, add custom divisions, import teams, configure groups/seeds, schedule, record results, then confirm the knockout bracket.
- New tournaments default to private. Owners may enable spectator access in tournament settings. Spectator responses exclude captain, fees, tasks and other private settings.
- All writes require verified Supabase identity, ownership, same-origin request and a matching revision. Failed reads never fall back to local administrator access.
- JSON backups from version 1 and 2 can be restored by the owner. Browser-local tournaments are not silently uploaded or assigned to a different account.
- Local UI edits that previously introduced native D1 password login were never part of the published version; the current source retains the deployed Supabase identity system.

Validation: tests/access.cjs uses in-memory SQLite and mocked verified identities. tests/workflow.cjs runs frontend actions with a simulated API. Neither substitutes for a real provider sign-in test.
