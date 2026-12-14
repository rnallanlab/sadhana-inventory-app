# Sadhana Inventory

A static web page that shows and edits an equipment inventory kept in a **private Google Sheet**.
There is no server and no database: people sign in with Google in their browser, and Google's own
sharing settings decide who can see or change the data.

- **Can view:** anyone the sheet is shared with (Viewer or Commenter).
- **Can edit and add items:** anyone the sheet is shared with as **Editor**. Everyone else gets a read-only page.
- **Everyone else:** sees *"You do not have permission to view this inventory…"*, even with the page's link.

No inventory data is stored in this repo.

## Configuration (`config.js`)

| Key | What it is |
| --- | --- |
| `CLIENT_ID` | OAuth 2.0 **Web application** client ID from Google Cloud → Google Auth Platform → Clients. Public by design, not a secret. |
| `SPREADSHEET_ID` | The ID in the sheet URL: `docs.google.com/spreadsheets/d/<ID>/edit`. |
| `SHEET_NAME` | Tab to read. Empty = first tab. |

Each can also be set per browser in the in-app **Settings** dialog (saved to `localStorage`), or per link with
URL parameters, e.g. `?SPREADSHEET_ID=…&SHEET_NAME=Inventory`. Order of precedence: URL → Settings → `config.js`.

## Sheet layout

Row 1 holds the column names; every row below is one item. Columns are read dynamically, so you can add,
rename or reorder them in the sheet. These names (case and spacing ignored) get special treatment on the cards:

`ItemID` (required, unique; identifies the row when saving) · `Category` (use `Group / Subgroup`) · `BrandModel` ·
`SerialNumber` · `Location` · `Status` (`Operational` = green; `Missing`, `Broken`, `Retired`, `Lost` = red; anything else = amber) ·
`KeySpecificationsNotes`

Any other column still shows in the table, the item details, the edit form and search.

## Google Cloud setup (one time)

1. Enable the **Google Sheets API** and **Google Drive API** in the project.
2. **Google Auth Platform → Audience:** user type *External*, publishing status **Testing**. Add every person who should use
   the app under **Test users** (max 100). Only test users can sign in, and they must *also* be shared on the sheet.
   Users will see a "Google hasn't verified this app" notice the first time; that's expected for a Testing app.
3. **Google Auth Platform → Clients:** a *Web application* client with **Authorized JavaScript origins**:
   `https://rnallanlab.github.io` and `http://localhost:8080`.

Scopes requested:
- `spreadsheets`: read and write the sheet's values.
- `drive.metadata.readonly`: only to check whether the signed-in user can edit the sheet and to show who is signed in.
  It can't read file contents.

## Run locally

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080>. It must be port 8080 on `localhost`, because that is the origin registered on the OAuth client.

## How saving works

- **Edits** look up the item's row by `ItemID` just before writing, so sorting or inserting rows in the sheet can't misdirect a save.
  Only changed cells are written. If someone else changed the same field since the page loaded, the save is refused and you're asked to reload.
- **New items** are appended as a new row after checking the `ItemID` isn't already used.
- Values are written **as typed** (`RAW`), so serial numbers keep leading zeros and nothing is turned into a formula or date.
- Google sign-in sessions last about an hour. When one expires, a banner asks you to sign in again; your open edit form is kept, so you can press Save again.
