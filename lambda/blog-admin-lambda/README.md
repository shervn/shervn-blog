# Blog Admin Lambda - Telegram Bot

A serverless Lambda function that allows you to manage blog posts stored in S3 via a Telegram bot.

## Features

- ✅ Fully interactive: send `add`, `edit`, or `remove` and the bot walks you through it step by step, with buttons for picking a type and (for edit/remove) choosing from your latest entries
- ✅ Add, edit, or delete posts (blog, review, noises)
- ✅ Add, edit, or delete places (venues visited), with photo upload and map coordinates
- ✅ Edit site meta (name/subtitle)
- ✅ Add or delete postbox/train photos
- ✅ Add comments
- ✅ Long text (post body, place note, comment) can be sent as several separate messages instead of one big paste, sidestepping Telegram's practical limits on message length

## Setup Instructions

### 1. Create a Telegram Bot

1. Open Telegram and search for [@BotFather](https://t.me/botfather)
2. Send `/newbot` and follow the instructions
3. Copy the bot token (e.g., `123456789:ABCdefGHIjklMNOpqrsTUVwxyz`)

### 2. Get Your Telegram User ID

1. Search for [@userinfobot](https://t.me/userinfobot) on Telegram
2. Start a conversation - it will reply with your user ID
3. Copy your user ID (e.g., `123456789`)

### 3. Deploy Lambda Function

#### Option A: Using AWS Console

1. Go to AWS Lambda Console
2. Create a new function
3. Upload the code from `index.js`
4. Set the following environment variables:
   - `TELEGRAM_BOT_TOKEN`: Your bot token from BotFather
   - `ALLOWED_USER_ID`: Your Telegram user ID
5. Set up an API Gateway trigger (HTTP API or REST API)
6. Copy the webhook URL

#### Option B: Using Serverless Framework (Recommended)

Create a `serverless.yml`:

```yaml
service: blog-admin-lambda

provider:
  name: aws
  runtime: nodejs18.x
  region: us-east-1
  environment:
    TELEGRAM_BOT_TOKEN: ${env:TELEGRAM_BOT_TOKEN}
    ALLOWED_USER_ID: ${env:ALLOWED_USER_ID}

functions:
  telegramBot:
    handler: index.handler
    events:
      - http:
          path: telegram-webhook
          method: post

iamRoleStatements:
  - Effect: Allow
    Action:
      - s3:GetObject
      - s3:PutObject
    Resource: arn:aws:s3:::shervn-blog-media/data/*
```

Then deploy:
```bash
npm install -g serverless
npm install
serverless deploy
```

### 4. Set Telegram Webhook

Replace `YOUR_WEBHOOK_URL` with your Lambda function URL:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook?url=<YOUR_WEBHOOK_URL>"
```

Or use the Telegram API directly:
```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "<YOUR_WEBHOOK_URL>"}'
```

### 5. Configure IAM Permissions

Ensure your Lambda execution role has permissions to read/write to S3:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject"
      ],
      "Resource": "arn:aws:s3:::shervn-blog-media/data/*"
    }
  ]
}
```

## Usage

Start a conversation with your bot on Telegram. There's no command syntax to remember — three words start everything:

### add

Send `add` (no slash needed). The bot shows buttons for what to add (blog, review, noises, place, postbox, train, comment), then asks for each field one at a time — title, date, body, photo, etc.

### edit

Send `edit`. Pick a type, then pick which entry to change from a list of your latest ones (title/date or name/city shown, no UUID needed), then pick which field, then send the new value. Site meta (name/subtitle) skips the entry-list step since there's only one.

### remove

Send `remove`. Pick a type, then pick which entry from your latest ones, then confirm with Yes/No.

### Long text

For post body, a place note, or a comment, send the text as several separate messages — one paragraph per message — then tap **Done** (or send `/done`). This avoids Telegram's practical limits on how much text you can paste into a single message. Tap **Skip** (or send `/skip`) to leave an optional field empty, and send `/cancel` any time to back out of whatever you're doing.

### Re-authorize Spotify
```
/spotifyauth
```
Replies with a link to re-authorize the `spotify-lambda` service (needed roughly every 6 months, since Spotify expires refresh tokens 6 months after authorization). Requires `SPOTIFY_LAMBDA_URL` (the deployed spotify-lambda API base URL) and `SPOTIFY_AUTH_SECRET` (must match the value configured on spotify-lambda) as env vars here.

### Refresh Scholar publications
```
/scholarrefresh
```

### Toggle state
```
/toggle
```

### Help
```
/help
```

## Notes

- Posts are automatically sorted by `order` field (descending)
- New posts get the next available order number
- UUIDs are auto-generated (8 characters) and never need to be typed manually — the edit/remove flows pick entries via buttons
- Date defaults to current Persian date if not specified
- Only the authorized user (ALLOWED_USER_ID) can use the bot
- Wizard progress is stored per-chat in S3 (`data/conversationState.json`) and expires after 30 minutes of inactivity

## Troubleshooting

1. **Bot not responding**: Check webhook is set correctly
2. **Unauthorized error**: Verify ALLOWED_USER_ID matches your Telegram user ID
3. **S3 errors**: Check IAM permissions and bucket name
4. **Command not working**: Check command format matches examples above

