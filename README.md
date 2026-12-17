# Sadhana

A web page (GitHub Pages) that shows and edits an equipment inventory kept in a **private Google Sheet**.

**New to the app? Read the [User guide](docs/user-guide.md) or watch the [training videos](docs/videos/).** **What it can do: the [Feature guide](docs/features.md).** **How it all fits together: see [Architecture](#architecture).**

- Users click **Sign in with Google**. The page only learns their **name and email**; it never gets access to their Drive or Sheets.
- A small **Apps Script web app** attached to the sheet (in `apps-script/`) does the actual reading and writing. For every request it:
  1. verifies the Google sign-in, and
  2. looks the email up in the sheet's **Access** tab.

**Access tab** (a tab named `Access` in the same spreadsheet):

| Email | Role |
| --- | --- |
| you@gmail.com | editor |
| someone@gmail.com | viewer |

| Role | In the app |
| --- | --- |
| `editor` | View, edit items, add items |
| `viewer` | View only |
| not listed | *"You do not have permission to view this inventory…"* |

- **No sheet sharing needed:** app users don't need to be shared on the Google Sheet itself. Keep the sheet private (General access: **Restricted**) and its editors to yourself, because anyone who can edit the sheet can edit the Access tab.
- **When changes apply:** edits to the Access tab take effect within about a minute.
- **What the app can't touch:** the Access tab is never shown in the app or writable through it.

**Photos:** one per item. Editors add, replace or remove it in the edit form; on a phone, **Add photo** offers the camera or the photo library. The page shrinks the photo (about 1600px, plus a 400px thumbnail for the cards) before uploading. The script saves both in a private Drive folder named **Sadhana Inventory Photos**, owned by the sheet owner, and puts the photo's Drive link in the item's **Photos** column. The column is added automatically on the first upload. Viewers get photos through the script, so the files are never shared publicly. A replaced or removed photo goes to the Drive trash, where it can be recovered for 30 days.

No inventory data is stored in this repo.

```
index.html  styles.css  config.js  js/   ← the page (GitHub Pages)
apps-script/Code.gs  apps-script/appsscript.json   ← the backend (paste into the sheet's Apps Script)
.github/workflows/deploy-site.yml                  ← publishes the site on every push and stamps the ?v= number
```

The page's code is split into small ES modules in `js/`, with no build step:

| File | What it holds |
|---|---|
| `main.js` | Starts the app and connects buttons to the code below |
| `state.js` | Shared constants and one `state` object for everything that changes |
| `util.js`, `msg.js` | DOM helpers, the banner |
| `auth.js`, `api.js`, `load.js` | Google sign-in, calls to the Apps Script, loading the sheet |
| `data.js`, `icons.js` | Reading columns and item fields, category icons |
| `inventory.js`, `deck.js` | Filters, Grid and List views, item cards |
| `handover.js`, `cart.js`, `summary.js` | Hand over, accept, holders; Summary and History pages |
| `detail.js`, `photos.js`, `sets.js`, `swipe.js` | The item dialog, photos, items that belong together, swipe to close |
| `wiring.js`, `menu.js`, `settings.js` | Diagrams, menu and search, the setup dialog |

## Architecture

![Architecture diagram](docs/architecture.svg)

There is no server of your own. A static page in the browser talks to one Apps Script web app, which reads and writes the Google Sheet and a Drive folder, and sends email.

| Component | What runs there | Code |
|---|---|---|
| **GitHub Pages** | Only serves the page files. Runs nothing. Updated by `git push`. | `index.html`, `styles.css`, `config.js`, `js/*.js` |
| **The user's browser** | The whole interface: items, handovers, cart, events, theme. Buttons are shown or hidden by role, which is cosmetic only. | `js/*.js` |
| **Google sign-in** | Gives the browser a signed ID token (about an hour). | Google's code; the OAuth client is made in Cloud Console |
| **Apps Script web app** | The only backend. It runs as the account that deployed it. | `apps-script/Code.gs` |
| **Google Sheet** | The database: the inventory tab, **Access** (email, role, name), **Handovers** (log), optional **Events**. | Data only |
| **Drive folder** | Item photos. | Data only |
| **Gmail** (`MailApp`) | Handover emails, sent from the deploying account. | Called by `Code.gs` |
| **Browser `localStorage`** | The hand-over cart (per person, per device), the last tab, settings. | `js/cart.js`, `js/state.js` |

**Every request** is a POST of `{idToken, action, ...}` from the page to the Apps Script URL in `config.js`. The script (1) checks the token with Google, (2) looks up the email's role on the Access tab, (3) enforces the rules (viewer or editor, who may hand over what), (4) takes a lock, reads or writes the Sheet or Drive, and replies with JSON. Roles are decided on the server every time, so a hidden button can't be bypassed by calling the API directly.

**Where changes go live**

- Page changes (`js/`, `styles.css`, `index.html`): commit and push; live within a minute or two.
- Script changes (`Code.gs`): the repo copy is only a backup and is not synced. Paste it into the Apps Script editor, save, then **Deploy → Manage deployments → pencil → New version → Deploy**. Use the existing deployment, not New deployment, which creates a different URL than `config.js` points to.

Every moving part, who owns it and what breaks without it: **[Building blocks](docs/building-blocks.md)**. To move the Sheet, script, photos and sign-in to another account, see **[Handing the app over](docs/handing-over.md)**.

## Configuration (`config.js`)

| Key | What it is |
| --- | --- |
| `CLIENT_ID` | OAuth 2.0 **Web application** client ID (Google Cloud → Google Auth Platform → Clients). Public by design. Must match `CLIENT_ID` in `apps-script/Code.gs`. |
| `API_URL` | The Apps Script web app URL, ending in `/exec`. |

Both can be overridden per browser in the in-app **Settings** dialog, or per link with `?API_URL=…`. The Settings button is hidden unless the address includes `?settings` (or a value is missing from `config.js`).

## One-time setup

### 1. Google Cloud (OAuth client)
- **Clients:** a *Web application* client with Authorized JavaScript origins `https://rnallanlab.github.io` and `http://localhost:8080`.
- **Data Access:** no scopes are needed. Remove any Sheets/Drive scopes added earlier. Sign-in uses only the basic `openid`, `email` and `profile` scopes.
- **Audience:** while the app is in **Testing**, only listed **Test users** can sign in. With only basic scopes you can click **Publish app** (In production) without Google verification. Then anyone can sign in, and the sheet's Share list alone decides who sees data.
- **Branding (optional):** set App name to "Sadhana Inventory" so Google's screens show that instead of the domain.

### 2. Deploy the Apps Script backend (as the sheet's owner)
1. Open the sheet → **Extensions → Apps Script**.
2. Replace everything in `Code.gs` with `apps-script/Code.gs` from this repo. Save.
3. **Project Settings** (gear icon) → tick **Show "appsscript.json" manifest file in editor**. Back in the editor, open `appsscript.json` and replace it with `apps-script/appsscript.json`. Save.
4. Choose the **`setup`** function in the toolbar and click **Run**. Approve the three permissions: *this spreadsheet*, *connect to an external service* (used to verify sign-ins), and *only the specific Google Drive files you use with this app* (the photo folder; the script can't see anything else in your Drive). They're granted by *your* account to *your* script. Google shows "Google hasn't verified this app" for your own script: click **Advanced → Go to … (unsafe)**. `setup` creates the **Access** tab if it's missing, and the photo folder. Add yourself there as `editor`.
5. **Deploy → New deployment** → gear icon → **Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then **Deploy**.
6. Copy the **Web app URL** (ends in `/exec`) into `API_URL` in `config.js`.

"Who has access: Anyone" is required so the page can call the script. The script itself refuses every request that doesn't carry a valid Google sign-in from someone listed in the Access tab.

**After changing `Code.gs` or `appsscript.json`:** if the manifest asks for a new permission, run **`setup`** again first and approve it. Then use **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. This keeps the same URL. Creating a *new* deployment gives a new URL.

## Sheet layout

Row 1 holds column names; each row below is one item. Columns are read dynamically: add, rename or reorder them in the sheet freely. These names (case and spacing ignored) get special treatment on the cards:

`ItemID` (required, unique; identifies the row when saving) · `Category` (use `Group / Subgroup`) · `BrandModel` · `SerialNumber` · `Location` · `Status` (`Operational` = green; `Missing`, `Broken`, `Retired`, `Lost` = red; anything else = amber) · `KeySpecificationsNotes` · `Photos` (managed by the app: holds the photo's Drive link; edit photos from the app, not by typing in this column)

**Sets:** add a column named `Set` to group items that work together (for example a PA stand, its extensions, cover and bag). Give them the same name. Cards then show a set tag (tap it to see only that set), item details list the other parts, and the set is marked **Needs attention** if any part's status isn't OK. A set doesn't add items or change counts.

## How saving works

- **Edits:** the script finds the item's row by `ItemID` at save time, so sorting or inserting rows can't misdirect a save. Only changed cells are written. A field someone else changed since the page loaded is refused, and the user is asked to reload. The ID itself can't be changed from the app.
- **New items:** appended after checking the `ItemID` isn't already used.
- **Values are stored as typed:** serial numbers keep leading zeros, and text starting with `=`, `+`, `-` or `@` is stored as text, never run as a formula.
- **Concurrent saves** are serialised with a script lock.

## Sign-in sessions

Google sign-ins last about an hour. Returning users are usually signed back in automatically. Otherwise a banner with a sign-in button appears, and an open edit form is kept so you can press Save again. A page reload within the hour doesn't ask you to sign in again.

## Run locally

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>. It must be `localhost:8080`, the origin registered on the OAuth client.

## Handing items over

Whoever has items taps **Hand over**, picks a person and sends. That person signs in, unticks
anything that didn't arrive, and taps **Accept**. Returning items works the same way.

- Everyone taking part needs a row in the **Access** tab (`viewer` is enough). Add a `Name`
  column header in C1 and put each person's name under it.
- Items nobody holds yet can only be sent by an editor.
- The sheet gets `With` and `Sending to` columns and a `Handovers` tab on the first handover.
- Items left unticked stay with the sender and are marked `Not received`; items ticked
  `Damaged` are marked `Needs repair`.

This needs the current `apps-script/Code.gs`: paste it into the script editor, then
**Deploy → Manage deployments → Edit → New version**. No new permissions are asked for.

## Releasing changes

Just push to `main`. The `deploy-site` GitHub Action publishes the site and stamps the same new `?v=`
number onto `index.html` and every file in `js/` (1000 plus the number of commits), so a phone with an
old cached file never mixes it with a new page. There is nothing to run by hand. The `?v=` numbers you
see in the repo are only placeholders; the live site gets the real ones.

The Apps Script (`Code.gs`) is not part of this: changes to it still need pasting into the script
editor and a **New version** deploy.

Pages must be set to **GitHub Actions** as its source (Settings → Pages → Build and deployment). If a
deploy ever fails, the previous version of the site stays live, and the Actions tab shows why.

## Handover emails

When items are handed over, the receiver gets an email from the Google account that owns the
script, with the sender as the reply-to. This needs one extra permission (send email): after
pasting the new `Code.gs`, open the script editor, run any function once (for example `setup`),
click through Google's approval, then **Deploy → Manage deployments → Edit → New version**.
A normal Gmail account can send about 100 emails a day. Set `EMAIL_RECEIVER` to `false` in
`Code.gs` to turn the emails off.

## Events

The **Events** section (bottom bar) shows the chosen event's details, with a **Pick a date** button that opens a month calendar. Events live in a tab named **Events** in the Google Sheet. Columns, in any order (names are matched loosely): `Title`, `Date`, `Start`, `End`, `Host` (or `Host Details`), `Contact`, `Address`, `Parking`, `Details`, `Youtube`, `Drive`. `Youtube` and `Drive` hold web links (to the videos and the photo folder). Rows without a readable date are skipped.

Everyone on the Access list can see events. **Editors** also get a **+** button to add an event and an **Edit event** button on each event; changes are written to the Events tab (the script checks every field, only saves web links that start with https://, and refuses to save over an event that moved or changed in the sheet since the page loaded). You can still edit the tab by hand. Registration is not built yet. After pasting a new `Code.gs`, redeploy the web app (Manage deployments → pencil → New version).

## Updates

An open app checks for a newer version when it comes back to the foreground, and every 5 minutes while it is in use (`js/update.js`). If a newer version has been published since the page loaded, a small "A new version is ready. Update" bar appears. It never reloads on its own, so nobody loses a half-finished hand over.

## Training

The third section in the bottom bar, **Training**, lists short narrated videos, one per task, and links to the [user guide](docs/user-guide.md). The videos are in `docs/videos/` (getting started, handing over items, summary, handover history, events, adding and removing users). A video is only downloaded when someone presses play. To replace one, overwrite its mp4 and push. To add one, add the mp4 and a poster image, and one more `trainitem` block in `index.html`.
