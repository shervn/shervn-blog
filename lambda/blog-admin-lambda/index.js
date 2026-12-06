const telegramService = require('./services/telegramService');
const stateService = require('./services/stateService');
const toggleHandler = require('./handlers/toggle');
const spotifyHandler = require('./handlers/spotify');
const scholarHandler = require('./handlers/scholar');
const helpHandler = require('./handlers/help');
const wizard = require('./handlers/wizard');

// Detect a bare trigger word ("add", "edit", "remove" — with or without a
// leading slash, and no extra arguments) that starts an interactive wizard.
function detectWizardTrigger(commandText) {
  const match = commandText.trim().match(/^\/?(\w+)$/);
  if (!match) return null;

  const word = match[1].toLowerCase();
  if (word === 'add') return 'add';
  if (word === 'edit' || word === 'update') return 'edit';
  if (word === 'remove' || word === 'delete') return 'remove';
  return null;
}

// Match one of the small set of standalone, no-argument slash commands
function isCommand(commandText, name) {
  return new RegExp(`^\\/${name}(?:\\s|$)`, 'i').test(commandText.trim());
}

// Handle a Telegram inline-keyboard button tap (routes into the active wizard)
async function handleCallbackQuery(callbackQuery) {
  const chatId = callbackQuery.message.chat.id;
  const userId = callbackQuery.from.id;

  if (!telegramService.isAuthorized(userId)) {
    await telegramService.answerCallbackQuery(callbackQuery.id, 'Unauthorized');
    return;
  }

  await telegramService.answerCallbackQuery(callbackQuery.id);

  const state = await stateService.getState(chatId);
  if (!state) {
    return; // Stale button press from an expired/completed wizard
  }

  await wizard.handleCallback(chatId, callbackQuery.data, state);
}

// Lambda handler function (extracted for reuse)
async function handleTelegramWebhook(body) {
  if (body?.callback_query) {
    return await handleCallbackQuery(body.callback_query);
  }

  const message = body?.message;

  if (!message) {
    return;
  }

  const chatId = message.chat.id;
  const userId = message.from.id;
  const text = message.text;
  const photo = message.photo;
  const caption = message.caption;
  const commandText = caption || text;

  // Check authorization
  if (!telegramService.isAuthorized(userId)) {
    try {
      await telegramService.sendMessage(chatId, '❌ Unauthorized. You are not allowed to use this bot.');
    } catch (err) {
      console.error('Failed to send unauthorized message:', err.message);
    }
    return;
  }

  // If a wizard is in progress for this chat, route all input to it instead
  // of the command parser below. /cancel always escapes back out.
  const activeState = await stateService.getState(chatId);
  if (activeState) {
    const trimmed = (commandText || '').trim().toLowerCase();
    if (trimmed === '/cancel' || trimmed === 'cancel') {
      await stateService.clearState(chatId);
      await telegramService.sendMessage(chatId, '❌ Cancelled.');
      return;
    }

    await wizard.handleMessage(chatId, { text, photo, caption, entities: message.entities }, activeState);
    return;
  }

  if (!commandText) {
    return;
  }

  // Bare "add"/"edit"/"remove" (no slash required, no extra args) starts an
  // interactive step-by-step wizard.
  const trigger = detectWizardTrigger(commandText);
  if (trigger === 'add') {
    await wizard.startAdd(chatId);
    return;
  }
  if (trigger === 'edit') {
    await wizard.startEdit(chatId);
    return;
  }
  if (trigger === 'remove') {
    await wizard.startRemove(chatId);
    return;
  }

  let response;
  if (isCommand(commandText, 'help')) {
    response = helpHandler.getHelpMessage();
  } else if (isCommand(commandText, 'toggle')) {
    response = await toggleHandler.toggleState();
  } else if (isCommand(commandText, 'spotifyauth')) {
    response = spotifyHandler.getReauthLink();
  } else if (isCommand(commandText, 'scholarrefresh')) {
    response = await scholarHandler.refreshPapers();
  } else {
    response = '❌ Unknown command. Send add, edit, or remove to get started, or /help for other commands.';
  }

  if (response) {
    try {
      await telegramService.sendMessage(chatId, response);
    } catch (err) {
      console.error('Failed to send response:', err.message);
      throw err; // Let the outer handler deal with it
    }
  }
}

// Lambda handler (for AWS deployment)
exports.handler = async (event) => {
  // Handle CORS preflight
  if (event.requestContext?.http?.method === 'OPTIONS' || event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      },
      body: JSON.stringify({ ok: true })
    };
  }

  try {
    // Parse body (API Gateway wraps it as a string)
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;

    // Wrap in Promise.race with timeout to ensure we don't hang
    await Promise.race([
      handleTelegramWebhook(body),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Operation timeout')), 15000)
      )
    ]);

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ ok: true })
    };
  } catch (err) {
    console.error('Error:', err.message);
    // Return 200 to Telegram so it doesn't retry
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ ok: true, error: err.message })
    };
  }
};
