// App configuration. None of these values are secrets: an OAuth Client ID is public
// by design, and the API checks every request's Google sign-in against the sheet's
// Access tab. Either value can be overridden per browser in the in-app Settings
// dialog, or per link with URL query params, e.g. ?API_URL=...
window.APP_CONFIG = {
  // OAuth 2.0 Web client ID from Google Cloud → Google Auth Platform → Clients
  CLIENT_ID: "537810623674-i4iv83vcsmmdniuvo3qs5mvg6dhbfi20.apps.googleusercontent.com",
  // The Apps Script web app URL (Deploy → Manage deployments), ending in /exec
  API_URL: "https://script.google.com/macros/s/AKfycbyjbyJb7lFOlmb4iLMQK85jqEYN4Cw20H_J-CD1XPEAXeMK2RS5rJaaazZPh3PA1hffpg/exec",
};
