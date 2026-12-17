# Handing the app over to another account

Everything the app stores or runs as lives in **one Google account** (the "owner"): the Sheet, the bound Apps Script, the photos folder, and the Gmail address handover emails come from. This page explains how to move all of that to someone else so the original owner no longer has to maintain it.

> **Status:** these steps follow how Google Drive and Apps Script are documented to work. They have **not yet been rehearsed end to end** on this app. Read "The photos catch" before you start, and do a dry run with a copy if you can.

## What lives where today

| Piece | Owned by | Moves with the Sheet? |
|---|---|---|
| Google Sheet (items, **Access**, **Handovers**, **Events**) | Owner account | It is the thing you transfer |
| Apps Script (`Code.gs`, its saved settings such as the photo folder id) | Bound to the Sheet | Yes: a bound script follows its Sheet |
| Photos folder **Sadhana Inventory Photos** | Owner account (Drive) | **No.** Transfer it separately |
| Web app deployment (the `/exec` URL) | The account that deployed it | **No.** The new owner redeploys |
| Handover emails (`MailApp`) | Sent from the account running the script | Change to the new owner on redeploy |
| Google sign-in client ID (`CLIENT_ID`) | A Google Cloud project of the original owner | **No.** See "Sign-in client" |
| This GitHub repo and GitHub Pages site | GitHub account `rnallanlab` | **No.** See "The GitHub repo" |

## Plan A: personal Google accounts (simplest)

Do these in order. Keep the old owner's access until the end, so you can roll back.

1. **Add the new owner as an Editor** of the Sheet, and of the photos folder (Drive → right-click → Share). Use their Google account email.
2. **Transfer ownership of the Sheet.** Open the Sheet → **Share** → next to their name choose **Transfer ownership** (older UI: set them as Owner). They get an email and must **accept** it. Until they accept, nothing has moved.
3. **Transfer ownership of the photos folder** the same way (Drive → Share → Transfer ownership). Transferring the folder carries its photos.
4. **New owner checks the script came along:** open the Sheet → **Extensions → Apps Script**. They should see the same project and `Code.gs`.
5. **New owner redeploys** from their account: **Deploy → Manage deployments → pencil → New version → Deploy**, with **Execute as: Me** and **Who has access: Anyone**. They will be asked to authorize the script; Google shows "hasn't verified this app", so **Advanced → Go to … (unsafe)**. Then run the **`setup`** function once.
6. **Check the web app URL.** If it is the same `/exec` URL as before, nothing else is needed. If it changed, edit `API_URL` in `config.js`, then commit and push.
7. **Add the old owner to the Access tab** as `editor` if they should keep using the app. They are no longer special; the new owner controls access.
8. **Test** (checklist below), then the old owner can **remove their own access** to the Sheet and folder, and delete their old deployment.

## Plan B: Google Workspace shared drive

If both people are in the same Workspace, put the Sheet and the photos folder in a **shared drive** owned by the organisation, not a person. Then no individual owns the files, and anyone with Manager access can maintain them. The script still runs as whoever deploys it, so you still need steps 5 to 7 above.

## The photos catch (read this before you start)

The script is limited to the `drive.file` permission, which means it can only see files **it created, under the account that authorized it**. It remembers the photos folder by id. After you move everything to a new owner, the new owner's authorization may **not** be able to see the existing photos folder. If so, the script treats the folder as missing and creates a new, empty one, and existing photos stop loading (the file ids in the Sheet no longer resolve). Nothing is deleted, but the photos look gone.

You have two ways to deal with that:

- **Switch the permission before handing over (recommended).** In `appsscript.json`, change the Drive scope from `https://www.googleapis.com/auth/drive.file` to `https://www.googleapis.com/auth/drive`, redeploy, and re-authorize. The script can then open the existing folder by its id once the new owner owns it. The trade-off is that the script is allowed to see the whole Drive of the account it runs as, though it only touches the photos folder. This change has **not** been made in the repo.
- **Re-upload photos.** Keep `drive.file` and have editors add each photo again under the new owner. Fine for a handful of items, tedious for many.

Either way, **test with one existing photo** (below) before the old owner leaves.

## Sign-in client

`CLIENT_ID` (in `config.js` and `apps-script/Code.gs`) belongs to a Google Cloud project of the original owner. It is public, not a secret, but if that project is deleted **nobody can sign in**. Options:

- **Leave it.** The original owner just keeps that project alive. It costs nothing and needs no maintenance.
- **Hand it over.** The new owner creates their own: Google Cloud Console → Google Auth Platform → Clients → Web application, authorized JavaScript origin `https://rnallanlab.github.io` (and `http://localhost:8080` for local testing). They put the new id in **both** `config.js` and `Code.gs` (`CLIENT_ID`), redeploy the script, and push the page. The two ids must match or every sign-in is refused.

## The GitHub repo

Pages are served from the `rnallanlab/sadhana-inventory-app` repo. To let the new person maintain the page, add them as a **collaborator** (Settings → Collaborators). If you transfer the repo itself, the site address changes, so update the authorized origin on the sign-in client and the README links.

## After the handover: checklist

- [ ] The new owner is **Owner** of the Sheet and the photos folder
- [ ] They can open **Extensions → Apps Script** and see `Code.gs`
- [ ] The web app is deployed from their account (Execute as: Me, access: Anyone)
- [ ] `API_URL` in `config.js` matches the live `/exec` URL
- [ ] Signing in works, and the **User management → List** shows the right people
- [ ] An **existing photo** still loads, and **adding a new photo** works
- [ ] A test **handover** sends an email, from the new owner's address
- [ ] The old owner's access and old deployment are removed
