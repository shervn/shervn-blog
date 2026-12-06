# shervn-blog

[![Deploy blog](https://github.com/shervn/shervn-blog/actions/workflows/main.yml/badge.svg)](https://github.com/shervn/shervn-blog/actions/workflows/main.yml)
[![Deploy Lambdas](https://github.com/shervn/shervn-blog/actions/workflows/lambda.yml/badge.svg)](https://github.com/shervn/shervn-blog/actions/workflows/lambda.yml)

Source for [shervn.com](https://shervn.com): a React frontend plus three small AWS Lambda services. Content (posts, places, photos, comments) lives as JSON and images in the S3 bucket `shervn-blog-media` and is edited through a Telegram bot.

```
blog/                     React app (Create React App) → S3 + CloudFront
lambda/blog-admin-lambda  Telegram bot for editing site content in S3
lambda/spotify-lambda     Spotify API proxy (recent/top tracks, now playing, player)
lambda/scholar-lambda     Google Scholar publications list (scraped, cached in S3)
media/                    Local copy of bucket data/images, served by the dev server
```

All AWS resources are in `us-east-1`, Serverless stage `dev`.

## Deployment

Both deploys run from GitHub Actions on push to `master`; nothing needs to be deployed from a local machine.

| Workflow | Trigger | What it does |
|---|---|---|
| [`main.yml`](.github/workflows/main.yml) | changes in `blog/src/**` or `blog/public/**` | `npm run build`, sync `blog/build` to S3, invalidate CloudFront |
| [`lambda.yml`](.github/workflows/lambda.yml) | changes in `lambda/**` | `serverless deploy` for each Lambda whose folder changed |

`lambda.yml` can also be run manually (Actions tab, or `gh workflow run lambda.yml`) to redeploy all three Lambdas.

### Secrets

Configured under repo Settings → Secrets → Actions.

| Secret | Used by |
|---|---|
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | both workflows |
| `S3_BUCKET`, `S3_BUCKET_REGION` | blog deploy |
| `TELEGRAM_BOT_TOKEN`, `ALLOWED_USER_ID`, `CLOUDFRONT_DISTRIBUTION_ID`, `SPOTIFY_LAMBDA_URL` | blog-admin-lambda |
| `SCHOLAR_USER_ID` | scholar-lambda |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN`, `SPOTIFY_PLAYLIST_ID`, `SPOTIFY_REDIRECT_URI` | spotify-lambda |
| `SPOTIFY_AUTH_SECRET` | spotify-lambda and blog-admin-lambda (must match) |

Each Lambda's `serverless.yml` reads these via `${env:VAR}`. Locally they live in each Lambda's gitignored `.env`; after changing one, push it to GitHub too:

```bash
gh secret set -f lambda/<name>/.env
```

### Manual deploy (fallback)

```bash
cd lambda/<name>
set -a; source .env; set +a
npx serverless deploy --aws-profile private
```

## Frontend (`blog/`)

```bash
cd blog
npm install
npm start        # dev server; /data and /images are served from ../media
npm run build    # also regenerates the sitemap (scripts/generate-sitemap.js)
```

In production, data and images are loaded from `https://shervn-blog-media.s3.amazonaws.com`. The Spotify and Scholar API base URLs are set in `blog/src`.

## blog-admin-lambda — Telegram bot

Manages site content in `s3://shervn-blog-media/data/*.json` through a Telegram bot. Only the user in `ALLOWED_USER_ID` can use it.

### Usage

No command syntax to remember; three words start everything:

- **`add`**: pick a type (blog, review, noises, place, postbox, train, comment) from buttons, then answer prompts one field at a time.
- **`edit`**: pick a type, pick an entry from your latest ones, pick a field, send the new value. Site meta (name/subtitle) skips the entry list.
- **`remove`**: pick a type, pick an entry, confirm.

Long text (post body, place note, comment) can be sent as several messages, one paragraph each; finish with **Done** or `/done`. **Skip** / `/skip` leaves an optional field empty, `/cancel` aborts.

Other commands:

| Command | Does |
|---|---|
| `/toggle` | Flip the toggle state shown on the site |
| `/spotifyauth` | Reply with a link to re-authorize spotify-lambda (see below) |
| `/scholarrefresh` | Invoke scholar-lambda's `refresh` function to re-scrape publications |
| `/help` | List commands |

Notes:
- New posts get the next `order` number; lists are sorted by `order` descending.
- UUIDs (8 chars) are generated automatically and never typed; edit/remove pick entries via buttons.
- Date defaults to the current Persian date.
- Wizard progress is kept per chat in `data/conversationState.json` and expires after 30 minutes.
- Content changes invalidate CloudFront (`CLOUDFRONT_DISTRIBUTION_ID`).

### Setting up a new bot

1. Create a bot with [@BotFather](https://t.me/botfather) (`/newbot`) and copy the token.
2. Get your user ID from [@userinfobot](https://t.me/userinfobot).
3. Set `TELEGRAM_BOT_TOKEN` and `ALLOWED_USER_ID` (in `.env` and GitHub secrets) and deploy.
4. Point Telegram at the deployed endpoint (`…/dev/telegram-webhook`):
   ```bash
   curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<ENDPOINT_URL>"
   ```

### Troubleshooting

- **Bot not responding:** check `curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"` and CloudWatch logs (`npm run logs`).
- **Unauthorized:** `ALLOWED_USER_ID` must match your Telegram user ID exactly.
- **S3 errors:** check the IAM statements in `serverless.yml` and that the bucket is `shervn-blog-media`.

## spotify-lambda — Spotify API

Express app behind API Gateway (`/{proxy+}`). All endpoints are `GET` with CORS enabled.

| Endpoint | Returns |
|---|---|
| `/recent-tracks?limit=1..10` | Recently played tracks (default 1) |
| `/top-artists?limit=&time_range=` | Top artists (`short_term` / `medium_term` / `long_term`, default `long_term`) |
| `/top-songs?limit=&time_range=` | Top tracks (default `short_term`) |
| `/currently-playing` | Current track |
| `/player?action=play\|pause\|next\|previous` | Player control |
| `/playlist` | The playlist in `SPOTIFY_PLAYLIST_ID` |
| `/playlists` | Your playlists whose name starts with `shervn-` |
| `/get-song?id=` | Single track by Spotify ID |
| `/toggle-state` | Toggle state from `data/toggleState.json` |
| `/auth/login?secret=…`, `/auth/callback` | Re-authorization flow |

### Refresh token expiry

Since Spotify's [2026-06-18 policy change](https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration), refresh tokens expire **6 months after authorization** (refreshing doesn't reset that), and Spotify may rotate the token on any refresh. So:

- The current refresh token is persisted in `s3://shervn-blog-media/data/spotifyAuth.json`; the `SPOTIFY_REFRESH_TOKEN` env var is only the initial fallback.
- When it expires (Spotify returns `invalid_grant`), re-authorize without redeploying: send `/spotifyauth` to the Telegram bot, or open `GET /auth/login?secret=<SPOTIFY_AUTH_SECRET>` and approve. `/auth/callback` saves the new token to S3.

One-time setup: in the Spotify Developer Dashboard, add `<API base URL>/auth/callback` as a Redirect URI and set the same value as `SPOTIFY_REDIRECT_URI`.

## scholar-lambda — publications

- `api` function: `GET /papers` returns the cached publication list from S3.
- `refresh` function (no HTTP trigger, 5 min timeout): scrapes the Google Scholar profile `SCHOLAR_USER_ID` and each paper's detail page, then updates the cache. Invoked asynchronously by the bot's `/scholarrefresh`.

## Local development of the Lambdas

spotify-lambda and scholar-lambda run as plain Express servers outside Lambda and load `.env` automatically:

```bash
cd lambda/spotify-lambda && npm install && npm start   # http://localhost:3001
cd lambda/scholar-lambda && npm install && npm start   # http://localhost:3002
```

Logs from the deployed functions: `npm run logs` in each Lambda folder.
