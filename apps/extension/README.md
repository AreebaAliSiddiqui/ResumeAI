# Tailor Job Saver (Firefox extension)

Saves the job posting in the open tab to the user's Tailor library and opens it in Match Radar. It is
a Manifest V2 extension for Firefox 142 and later on desktop, written in plain TypeScript.

## Build

Needs Node.js 22 or later and pnpm 10.6.5 (`corepack enable`). Run from the root of the repository, or
of the unpacked source package:

```bash
pnpm install --frozen-lockfile --filter @resumeai/extension

# For development, against http://localhost:3000 (web) and http://localhost:8000 (API)
pnpm --filter @resumeai/extension build

# For release. Fails when the address is missing, not https, or local.
EXTENSION_APP_ORIGIN=https://<APP_DOMAIN> pnpm --filter @resumeai/extension build:release
```

`<APP_DOMAIN>` is the domain of the web app. Set `EXTENSION_API_ORIGIN` too if the API has a domain of
its own. The result is in `apps/extension/dist`. TypeScript compiles each file to one JavaScript file
with the same name. Nothing is bundled or minified, and there are no runtime dependencies.

To try it, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick
`dist/manifest.json`.

## Check and package

```bash
pnpm --filter @resumeai/extension typecheck
pnpm --filter @resumeai/extension test
pnpm --filter @resumeai/extension lint:addon       # web-ext lint, after a build
pnpm --filter @resumeai/extension package          # artifacts/tailor-job-saver.zip
pnpm --filter @resumeai/extension package:source   # source of the last commit
```

CI does the same for every pull request and keeps both files. It makes a release package once the
repository variable `EXTENSION_APP_ORIGIN` is set, and a development package until then.

## How it works

- `read-page.ts` runs in the open page after a click, and returns its text, heading and address.
- `background.ts` keeps that in memory, signs in if needed, saves it and opens Match Radar. The popup
  only shows the state, because it closes as soon as a tab opens.
- **Sign-in:** the extension opens `/extension/connect` with a random `state` and a PKCE challenge.
  After the user approves, the page puts a one-time code into the fragment of its own address. The
  extension reads it there and exchanges it for the token. The code works once, for 60 seconds.

## Permissions

| Permission        | Why                                                                            |
| ----------------- | ------------------------------------------------------------------------------ |
| `activeTab`       | Read the page in the open tab when the user clicks, and no other page.         |
| `storage`         | Keep the sign-in token.                                                        |
| Address of Tailor | Call the API, and read the one-time code from the address of the sign-in page. |

## Limits

- Postings that a site shows in a frame from another address cannot be read. Open them on their own.
- Text over 80,000 characters is cut, which is the limit of the API. The popup says so.

The files for addons.mozilla.org are in [store/](store/). **Never change the extension ID** in
`static/manifest.json`: Firefox would treat it as another extension.
