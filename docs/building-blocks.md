# Building blocks: the whole picture

A high-level map of every moving part of Sadhana: what each one is, who owns it, what it costs, and what stops working if it disappears. For the data flow see [Architecture](../README.md#architecture); for moving it to someone else see [Handing the app over](handing-over.md).

## The blocks at a glance

| # | Block | What it is | Owned by today | Where it is |
|---|---|---|---|---|
| 1 | **GitHub repository** | All the source: the page, the script (as a backup copy), docs | GitHub account `rnallanlab` (public repo) | github.com/rnallanlab/sadhana-inventory-app |
| 2 | **GitHub Pages** | Serves the page files to browsers. Runs no code | Same repo (Settings → Pages) | rnallanlab.github.io/sadhana-inventory-app |
| 3 | **Google Cloud project** | Holds one thing: the **OAuth client ID** for Google sign-in. No servers, no billing | The original owner's Google account | console.cloud.google.com → Google Auth Platform |
| 4 | **Google Apps Script project** | The backend: `Code.gs`. Bound to the Sheet | The Sheet's owner | Sheet → Extensions → Apps Script |
| 5 | **Web app deployment** | The live `/exec` URL the page calls. Runs the script as the deploying account | The account that clicked Deploy | Apps Script → Deploy → Manage deployments |
| 6 | **Google Sheet** | The database: items, **Access** (who may sign in), **Handovers** (log), **Events** | The original owner's Drive | The spreadsheet |
| 7 | **Drive photos folder** | Item photos (full size and thumbnails), folder **Sadhana Inventory Photos** | The account that runs the script | Drive of the deploying account |
| 8 | **Gmail sending** | Handover emails, via `MailApp`, from the deploying account | The deploying account | Nothing to see; counts against its daily email limit |
| 9 | **Browser storage** | The hand-over cart, last tab, settings (`localStorage`) | Each user's own device | Not shared or backed up |
| 10 | **Script settings and cache** | The photo folder's id and thumbnail ids (script properties), short-lived caches for sign-in checks, access list and images | The Apps Script project | Inside block 4; moves with it |

Not part of the app but linked from it: the **YouTube** and **Drive** links on events are just web addresses typed into the Events tab. Nothing owns or checks them.

## What breaks if a block goes away

| If this goes away | What happens |
|---|---|
| GitHub repo or Pages | The page disappears. The data and script are safe in Google |
| Google Cloud project (or its client ID) | **Nobody can sign in.** Data is safe |
| Apps Script project | The page loads but can't load or save anything |
| Web app deployment, or its URL changes | Same: the page can't reach the backend until `API_URL` in `config.js` is updated |
| Google Sheet | All items, users, events and handover history are lost (Drive keeps deleted files in the trash for 30 days) |
| Photos folder or its files | The app works, but photos show as missing. Nothing else breaks |
| The deploying account is closed or loses access | The web app stops working (it runs as that account) and emails stop |

## Costs and limits

- **Money:** none. Everything is within free tiers.
- **Storage:** photos count against the Drive storage of whoever owns the files.
- **Email:** `MailApp` has a daily limit (roughly 100 recipients a day on a free Google account). Past it, handovers still work but the email isn't sent, and the page offers WhatsApp instead.
- **Apps Script:** has daily quotas and a short per-request time limit. A small team doesn't come near them.

## Who maintains what

| Task | How | Who needs what |
|---|---|---|
| Add, remove or change users | The app: menu → **User management** | An editor; no technical access |
| Edit items | The app (editors) | An editor |
| Add or edit events | The app (editors), or the Events tab | An editor |
| Change how the page looks or behaves | Edit files in the repo, commit and push. Live in about a minute | Write access to the GitHub repo |
| Change the backend | Paste `Code.gs` into the Apps Script editor, save, then **Deploy → Manage deployments → pencil → New version → Deploy** | Editor access to the Sheet's script. **Not** automated |
| Change the sign-in client or its allowed origins | Google Cloud Console | Access to the Cloud project |

## Three ways to hand it over

1. **Transfer everything** to one new owner (Sheet, photos, deployment, Cloud project, repo). Cleanest, but the new owner must be comfortable with Google Cloud and Apps Script. Steps are in [Handing the app over](handing-over.md).
2. **Transfer the data, keep the sign-in client.** The new owner takes the Sheet, photos and deployment. The original owner leaves the Cloud project untouched (it needs no upkeep), or adds the new person as a second owner there.
3. **Drive it all from GitHub (not built yet).** A GitHub Action using Google's `clasp` tool could upload `Code.gs` and deploy it on every push, so the maintainer only ever works in GitHub. The Sheet, photos and client ID still sit in a Google account, set up once. Caveats: `clasp` needs a Google login token stored as a GitHub secret, which grants access to that Google account, and this repo is **public**, so it would need careful locking down (or a private repo).

## Decisions still open

- Who becomes the owner, and whether they take the Cloud project too.
- Whether to widen the script's Drive permission before a handover, so existing photos survive an owner change. See "The photos catch" in [Handing the app over](handing-over.md). Not changed in the code.
- Whether to automate script deploys from GitHub (option 3).
