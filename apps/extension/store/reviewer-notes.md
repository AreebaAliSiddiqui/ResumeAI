# Notes for the reviewer

> **Before submitting:** replace every `[PLACEHOLDER: …]`. Never commit the password of the account.

## Try it

1. Test account for `[PLACEHOLDER: https://<APP_DOMAIN>]`: `[PLACEHOLDER: email]`, password in the
   submission form. It has a resume, and no two-factor authentication.
2. Open any public job posting, click the Tailor icon and choose **Sign in and save this job**.
3. Sign in, then choose **Connect Firefox**. The job is saved and opens in Match Radar in that tab.
4. Open another posting and choose **Save this job**. This time no sign-in is needed.
5. To see it resume after a lost session, disconnect the browser on the website under **Settings >
   Active Sessions**, then save another posting.

## Permissions

- `activeTab`: reads the open tab with `tabs.executeScript` after a click in the popup.
- `storage`: keeps the sign-in token.
- `[PLACEHOLDER: https://<APP_DOMAIN>/*]`: calls our API, and lets `tabs.onUpdated` show the address
  of our own sign-in page, which holds a one-time code. We chose this over the `identity` permission.

## Data

- `websiteContent` and `browsingActivity`: the text and address of the page that the user saves.
- `authenticationInfo`: the extension sends a one-time code and its own token to our API to sign in.
  It never handles passwords.

All of this is needed to save a job and is sent only after a click. There is no other transmission.

## Source code

The add-on contains compiled TypeScript, so we attach the source. It is not bundled or minified, has
no third-party code and loads no remote code. Build it with Node.js 22 and pnpm 10.6.5, on any system:

```bash
corepack enable
pnpm install --frozen-lockfile --filter @resumeai/extension
EXTENSION_APP_ORIGIN=[PLACEHOLDER: https://<APP_DOMAIN>] pnpm --filter @resumeai/extension build:release
```

The result in `apps/extension/dist` is the same as the content of the submitted file.
