# FLOW Journal

A trading journal that installs from a link. Each person makes an account with their email and starts with an empty journal.

Think of it as a shop. `app/` is the building, **Supabase** is the locked store room where every customer has their own locker, and **Vercel** is the street address people visit.

**Live at https://flow-journal-gamma.vercel.app**

## What is already done

- **The store room:** a free Supabase project called **flow-journal**. The tables, the locks on them, the private screenshot folder and both server functions are in place, and `app/js/config.js` already points to them.
- **The address:** Vercel puts every change on `main` online by itself. To set it up again somewhere else, open https://vercel.com/new, press **Import** next to `flow-journal`, then **Deploy**. The settings are in `vercel.json`. If the repository is not in the list, press **Adjust GitHub App Permissions**.
- **Password emails:** switched on, sent from a Gmail address.

## If the password emails ever stop

People who forget their password get a code by email and type it in the app. The email goes out from a Gmail address you choose.

1. On that Google account, turn on 2-Step Verification if it is off.
2. Open https://myaccount.google.com/apppasswords, type a name like `Flow Journal` and press **Create**. Google shows 16 letters once.
3. Open https://supabase.com/dashboard/project/ellbqigougjilupabhfj/functions/secrets and add:
   - Key: `GMAIL_LOGIN`
   - Value: your Gmail address, a space, then the 16 letters
4. Test it: sign out of the app, press **Forgot your password?** and use your own email.

Google cancels app passwords when you change the main password of that account. If the emails stop, make a new one.

## Optional: Claude's read inside the app

Without this, **Read my journal** still works: the app writes the read from the numbers on the phone. With it, Claude also goes through the notes.

1. At https://platform.claude.com/settings/billing buy credit. The smallest amount is $5, and it lasts a year. A Claude Pro plan does not cover it. Max, Ultra and Team plans include some API credit each month that you can claim instead.
2. At https://platform.claude.com/settings/keys press **Create key** and copy it.
3. On the same Supabase secrets page add:
   - Key: `ANTHROPIC_API_KEY`
   - Value: the key

One read costs about 1 to 2 cents. Each person gets 3 a day and the whole app stops at 60 a day, so even the busiest day stays under $3. Both numbers are at the top of `supabase/functions/read/index.ts`. Leave auto-reload off on the billing page and it can never spend more than you put in.

Never put the Gmail letters or the Claude key in this folder, on GitHub or in a chat. They belong on the Supabase secrets page only.

## Check it like a customer

- Sign up with two different emails. The second one must start empty.
- Log a trade with a screenshot on your phone, then open the same account on a laptop. Both must be there.
- Turn on flight mode, log a trade, turn it off. It must save by itself.
- Bring old trades in: **Settings > Import trades or a backup**.

## Good to know

- **Free plan limits:** Supabase gives 500 MB of database, 1 GB of files and 2 active projects. A screenshot takes about 150 to 400 KB, so 1 GB is a few thousand of them.
- **A quiet week pauses it.** Supabase pauses a free project after a week with no activity. Nothing is lost, but the app cannot save online until you press **Restore** in the Supabase dashboard. Trades logged in that time wait on each phone.
- **There are no automatic backups on the free plan.** Tell people to press **Save a backup** now and then.
- **Vercel's free Hobby plan is for personal, non-commercial use.** If you ever charge for the app or run ads, move to Pro or another host.
- **This repository can be public.** The passwords and keys are not in it, and the address and key in `config.js` are meant to be seen: every visitor's browser gets them. If you make the repository private, Vercel's free plan only puts a commit online when you signed it yourself, so changes made by anyone else have to be merged by you.
- **You run it, so you can reach the database.** The privacy page says so. Do not read other people's journals.
- Set `support` in `app/js/config.js` to an email people can write to. It shows on the privacy page.

## Changing things later

- **Name:** `app/js/config.js`, `app/manifest.webmanifest`, the title and app name lines in `app/index.html`, and `NAME` in `supabase/functions/account/index.ts`. `app/og.png` is the picture shown when the link is shared.
- **Colours:** the first lines of `app/app.css`.
- **Logo:** the originals are in `logo/`. In the app it sits in `app/index.html` (the symbol called `logo`), `app/icons/` and `MARK` in `app/js/pdf.js`. `icon-dark.svg` is a dark version of the app icon.
- **Anything in `app/`** goes live when you push to GitHub. Installed apps update themselves the next time they are opened.
- **Anything in `supabase/functions/`** has to be deployed to Supabase again. If you changed `logic.js` or `read.js`, run `node build.mjs` first.
- If you use a host that does not run `node build.mjs`, run it yourself before uploading. It tells installed apps there is a new version.

## Starting again on another Supabase project

1. **SQL Editor > New query**: paste `supabase/schema.sql` and press **Run**. It is safe to run twice.
2. Deploy the two functions: `supabase functions deploy account --no-verify-jwt` and `supabase functions deploy read`.
3. Put the new project URL and the **publishable** key in `app/js/config.js`, and the new URL in the `connect-src` line of `app/index.html`.
4. Add the two secrets again.

## What is in the folder

| Part | What it is |
| --- | --- |
| `app/` | The whole app. Plain files, nothing to install |
| `app/js/config.js` | Where the accounts live, the name and the contact email |
| `app/js/logic.js` | Limits, rules, patterns and spreadsheet reading |
| `app/js/read.js` | What Claude is asked, and the read the app writes by itself |
| `app/js/shots.js` | Screenshots: shrinking, keeping and loading them |
| `app/js/pdf.js` | Turns the journal into a PDF |
| `app/js/store.js` | Accounts, saving and working offline |
| `app/js/app.js` | The pages and buttons |
| `logo/` | The logo and app icon, as files that stay sharp at any size |
| `supabase/schema.sql` | The database and the locks on it |
| `supabase/functions/account` | Makes accounts and emails the codes |
| `supabase/functions/read` | Asks Claude for the read |
| `tests/logic.test.mjs` | Checks for the sums: `npm test` |

The font is Archivo, under the Open Font License (`app/fonts/LICENSE.txt`). Accounts use the supabase-js library, under the MIT licence (`app/js/LICENSE-supabase.txt`).
