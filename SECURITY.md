# Security

This repository is public. Nothing secret belongs in it, and the design assumes attackers have read every line.

## How it is protected

- **Readers never touch the database.** The public site is plain files with a strict content policy and two small scripts, for the moving parts and for search. Weather is fetched by the site builder, so readers’ phones contact no other company.
- **Two steps to sign in.** A password of 12 or more characters, checked against known leaks, and a code from an authenticator app. The database itself refuses anyone without the second step.
- **No sign-up.** A trigger on the accounts table rejects every new account without an unused invite for that exact email. This does not depend on a dashboard setting.
- **Permissions live in the database.** No web role can read or write any table. The only way in is a short list of functions, and each one checks the session, the second step, the staff record and the role.
- **Sessions.** The browser holds a random number in an HttpOnly, Secure, SameSite=Strict cookie. Database keys stay on the server. Sessions end after an hour unused or 12 hours in all, and at once when someone is switched off.
- **Guessing.** 5 wrong tries for one email on one network, 20 for one network, or 30 for one email from everywhere cause a wait. Five wrong codes end the sign-in, and each code works once. A browser that has signed in before has its own count, so strangers cannot lock the owner out.
- **Dangerous steps** (staff, site details, backups) need a code typed in the last 10 minutes.
- **Story text is never HTML.** It is parsed into a fixed set of blocks and escaped. Pictures must be plain JPEGs, are redrawn on the phone to drop location data, and are checked again on upload and at build.
- **Records.** Every admin action is logged. The log can only be added to, and each entry is chained to the one before, so a change shows.
- **The site builder** proves itself with a pass that GitHub signs for each run, so there is no shared password. Outside actions are pinned to exact versions.

## What this cannot protect against

- **Someone who gets into the owner’s GitHub, Cloudflare, Supabase, domain or email account.** Any one of them can change or take down the site. Turn on two-step verification on all five.
- **A phone with malware**, or an owner who types a code into a fake page. Always open the panel from your own bookmark.
- **Floods.** GitHub shields the public site, but someone can use up the panel’s free daily allowance (100,000 requests). The panel then stops until the next day, 5:30 AM India time. The public site stays up.
- **Free-plan limits.** The database has no automatic backups, and pauses after about a week without use. The regular checks from GitHub should prevent that, but GitHub switches those off after 60 days without activity in this repository.
- **A block by an internet provider.** Some Indian providers blocked supabase.co from 24 February to 3 March 2026. Staff browsers do not contact it directly, so the panel should keep working through that.

## Reporting a problem

Use this repository’s Security tab, **Report a vulnerability**. Please do not open a public issue.
