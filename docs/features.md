# Sadhana: feature guide

What the app can do, who can use each feature, and how it works behind the scenes. For step-by-step instructions and screenshots, see the [User guide](user-guide.md). For the technical picture, see the [Architecture](../README.md#architecture) section of the README and [Building blocks](building-blocks.md).

## At a glance

| Feature | Viewer | Editor |
|---|---|---|
| Sign in with Google | Yes | Yes |
| Browse items (Swipe, Grid, List), filter, search | Yes | Yes |
| Item details and photos | View | View, edit, add |
| Needs attention view | Yes | Yes |
| Audio Setup diagrams | Yes | Yes |
| Hand over items | Items you hold | Items you hold and items nobody holds yet |
| Accept items handed to you | Yes | Yes |
| Hand-over cart | No | Yes |
| Summary and Handover history | Yes | Yes |
| Events and calendar | View | View, add, edit |
| User management | No | Yes |
| Training videos | Yes | Yes |
| Light and dark mode, update prompt | Yes | Yes |

## Signing in

- **Sign in with Google.** The app only learns your name and email. It never gets access to your Gmail, Drive or Sheets.
- **Roles.** Each person is listed as an **editor** or a **viewer**. Anyone not listed gets a "no permission" message and sees no data.
- **Sessions.** A sign-in lasts about an hour. When it expires the app asks you to sign in again, and an edit form you had open is kept so you can press Save again.
- **Enforced by the server.** The buttons shown or hidden by role are only for convenience. The Apps Script checks the sign-in and the role on every request, so a viewer cannot make an edit by any route.

## Finding items

- **Three views.** **Swipe** shows one item at a time (swipe, or tap Previous and Next). **Grid** shows many cards. **List** is a compact table.
- **Filter.** One Filter button narrows the items by category. Categories have their own two-tone icons, for light and dark mode.
- **Search.** The magnifier searches every column of the sheet, not only the ones shown on the cards.
- **Needs attention.** Shows items whose status is not Operational. A badge counts them.
- **Sets.** Items that work together (a PA, its stands, cover and bag) can share a `Set` value in the sheet. Cards show a set tag, tapping it shows only that set, item details list the other parts, and the whole set is flagged if any part needs attention.
- **Columns are flexible.** The sheet's first row holds the column names. Add, rename or reorder columns freely: every column is searchable and shown in the details. Known names (`ItemID`, `Category`, `BrandModel`, `Status`, `Location`, `SerialNumber` and so on) get special layout.
- **Status colours.** Operational is green. Missing, Broken, Retired and Lost are red. Anything else is amber.

## Item details and photos

- **Details.** Tapping a card opens everything known about the item, including who holds it and the other parts of its set.
- **Photos.** One per item. Editors add, replace or remove it in the edit form. On a phone, Add photo offers the camera or the photo library. The app shrinks the photo (about 1600 px, plus a small thumbnail for the cards) before uploading it. Photos are stored in a private Drive folder and served through the script, so they are never public.
- **Editing (editors).** Only the fields you changed are written. If someone else changed the same field since you opened the item, the save is refused and you are asked to reload, so nobody's work is silently overwritten. The item ID cannot be changed from the app.
- **Adding (editors).** New items are checked so the ID is not already used.
- **Safe values.** Text such as `=SUM(...)` or `+1` is stored as plain text and never runs as a formula. Serial numbers keep their leading zeros.

## Audio Setup

Two diagrams of the sound system: a **wiring map** and a **full diagram**. On the map, tapping a part (for example Vocal 1) shows the photos of the matching inventory items, or a drawing if there are none yet.

## Handing items over

- **Cart (editors).** Open an item and tap Add to cart. A red cart button shows how many you have picked, and items in the cart carry a small red mark. Remove takes out one item, and Remove all empties the cart. The cart is kept on your own device, separately for each person.
- **Hand over.** Choose who it goes to, add a note (for example the event), and tick the items. Only the ticked items are sent, and unticked cart items stay in your cart.
- **Who can hand over what.** Anyone can hand over items they hold. Only editors can send items that nobody holds yet.
- **Notifying the receiver.** The app emails them (from the account that owns the script, with you as the reply-to), and offers **Tell them on WhatsApp** with a ready-made message.
- **Accepting.** The receiver sees a message at the top of the app and taps Check and accept. They tick what arrived, untick what did not, and mark anything Damaged. Anything unticked stays waiting. A single item can also be accepted with I received this on its card.
- **What the sheet records.** Items that were not received stay with the sender, marked Not received. Items marked Damaged become Needs repair. The sender can Cancel a handover until it is accepted.
- **Returning items** works the same way: the person holding them hands them back.

## Summary and Handover history

- **Summary.** The total number of items, a table of each person's items in possession, sending and receiving (plus a count needing attention), a list of what is in flight (sent but not yet accepted), and exactly which items each person holds. A person's name is shown if one is filled in on the Access tab, otherwise their email.
- **Handover history.** The latest five handovers: when, from, to, how many items, status (pending or accepted) and the notes, including anything that did not arrive. The Handovers tab in the Google Sheet keeps every record.

## Events and calendar

- **Next event first.** With its date, time, host, address, parking and notes, and links to videos or photos if the sheet has them.
- **Previous and Next** move between events, and a count such as 2 / 4 shows where you are.
- **Calendar.** Pick a date to open a month calendar. Days with events carry a dot.
- **Editors** can add events with the plus button and change them with Edit event. Events are stored on an Events tab in the same Google Sheet.

## User management (editors)

- **List.** Everyone with access, grouped as Editors and Viewers, with a "(you)" marker.
- **Add.** Enter a Google email, an optional name and a role. Adding someone who is already listed changes their role.
- **Remove.** Takes someone off the list so they can no longer sign in. The app warns how many items they still hold or are receiving. You cannot remove yourself, so there is always at least one editor.
- Changes take up to about a minute to apply.

## Training

The Training tab in the bottom bar has six short narrated videos (getting started, hand over items, summary, handover history, events, and adding and removing users). A list of titles at the top jumps to each one. A video is only downloaded when someone presses play, and only one plays at a time. There is also a link to the user guide.

## Look and feel

- **Phone first.** It works on a phone and on a computer. The bottom bar switches between Inventory, Events and Training, and the menu (three lines, top right) holds the rest.
- **Home-screen app.** On a phone, **Add to Home Screen** gives it its own icon and opens it full-screen without the browser bars. There is no app store involved. (It still needs a connection, and signing in may be needed each time it is opened.)
- **Light and dark mode.** It follows the device setting.
- **Reduced motion.** If the device asks for less motion, animations are turned off.
- **No accidental zoom.** Double-tap zoom is turned off so a missed tap does not zoom the page. Pinch zoom still works.

## Staying up to date

- **Update prompt.** An open app checks for a newer version when it comes back to the foreground, and every 5 minutes while in use. If a new version is live, a bar says "A new version is ready" with an Update button. It never reloads on its own, so nobody loses a half-finished handover.
- **Automatic releases.** Every push to the `main` branch is published by a GitHub Action, which also stamps a new version number so phones never mix old and new files.
- **Menu → Reload** fetches the latest data from the sheet.

## Privacy and security

- The inventory lives only in a **private Google Sheet**. No inventory data is stored in this repository.
- Every request carries a Google sign-in token, which the script verifies with Google and checks was issued for this app. The token proves who you are. It does not give the app or anyone else access to your Gmail or Drive.
- Roles are looked up on the Access tab, which is never shown in the app or writable through it, and enforced on the server.
- Photos are kept in a private Drive folder and served only to signed-in people who are on the list.

## Limits to know about

- It needs an internet connection. There is no offline mode.
- One photo per item.
- Handover history shows the latest five; the sheet has the full log.
- Changes to who has access can take about a minute to apply.
- Changes to the Apps Script (`Code.gs`) are not published by GitHub. They need pasting into the script editor and a **New version** deploy.
- Registering for events is not built yet.
