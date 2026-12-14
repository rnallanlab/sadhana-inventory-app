// App configuration. None of these values are secrets: an OAuth Client ID is
// public by design, and access to the sheet is enforced by Google sharing.
// Any value can be overridden per browser in the in-app Settings dialog, or per
// link with URL query params, e.g. ?SPREADSHEET_ID=...&SHEET_NAME=Inventory
window.APP_CONFIG = {
  // OAuth 2.0 Web client ID from Google Cloud → Google Auth Platform → Clients
  CLIENT_ID: "537810623674-i4iv83vcsmmdniuvo3qs5mvg6dhbfi20.apps.googleusercontent.com",
  // The long ID in the sheet's URL: docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
  SPREADSHEET_ID: "1_OzVlPua-GAsTk7-zroYHUhY2P48pcFMXSLmATEAVbk",
  // Tab name to read. Leave empty to use the first tab.
  SHEET_NAME: "",
};
