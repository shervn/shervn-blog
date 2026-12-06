const telegramService = require('../services/telegramService');
const stateService = require('../services/stateService');
const { getEntity, entitiesFor } = require('./wizardEntities');

// Telegram sends formatting as separate "entities" (offset/length in UTF-16
// units, same as JS strings) rather than inline markup. Turn strikethrough
// entities into "~~...~~" so the blog's markdown renderer can draw them.
// Inserts from the end backwards so earlier offsets stay valid, and pulls the
// markers in past any edge whitespace (markdown needs "~~" touching the word).
function applyStrikethrough(text, entities = []) {
  const strikes = entities
    .filter((e) => e.type === 'strikethrough')
    .sort((a, b) => b.offset - a.offset);
  let out = text;
  for (const { offset, length } of strikes) {
    let start = offset;
    let end = offset + length;
    while (start < end && /\s/.test(out[start])) start++;
    while (end > start && /\s/.test(out[end - 1])) end--;
    if (start === end) continue;
    out = `${out.slice(0, start)}~~${out.slice(start, end)}~~${out.slice(end)}`;
  }
  return out;
}

function isSkip(text) {
  return !!text && /^\/?skip$/i.test(text.trim());
}

function isDone(text) {
  return !!text && /^\/?done$/i.test(text.trim());
}

function parseBoolean(text) {
  const v = text.trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(v)) return true;
  if (['no', 'n', 'false', '0'].includes(v)) return false;
  return null;
}

function parseNumber(text) {
  const n = Number(text.trim());
  return Number.isFinite(n) ? n : null;
}

function button(text, data) {
  return { text, callback_data: data };
}

async function sendStepPrompt(chatId, field) {
  const row = [];
  if (field.type === 'multiline') row.push(button('✅ Done', 'wizard:done'));
  if (field.required === false) row.push(button('⏭ Skip', 'wizard:skip'));

  const rows = [];
  if (row.length) rows.push(row);
  rows.push([button('❌ Cancel', 'wizard:cancel')]);

  await telegramService.sendMessageWithKeyboard(chatId, field.prompt, rows);
}

async function sendEntityPicker(chatId, flow, entities) {
  const prefix = `wizard:${flow}_entity:`;
  const rows = entities.map((e) => [button(e.label, `${prefix}${e.key}`)]);
  rows.push([button('❌ Cancel', 'wizard:cancel')]);

  const verb = flow === 'add' ? 'add' : flow === 'edit' ? 'edit' : 'remove';
  await telegramService.sendMessageWithKeyboard(chatId, `What would you like to ${verb}?`, rows);
}

async function sendItemPicker(chatId, items, emptyLabel) {
  if (items.length === 0) {
    await telegramService.sendMessage(chatId, emptyLabel);
    return false;
  }

  const rows = items.map((item) => [button(item.label, `wizard:pick_item:${item.uuid}`)]);
  rows.push([button('❌ Cancel', 'wizard:cancel')]);

  await telegramService.sendMessageWithKeyboard(chatId, 'Pick one:', rows);
  return true;
}

async function sendFieldPicker(chatId, fields) {
  const rows = fields.map((f) => [button(f.label, `wizard:pick_field:${f.name}`)]);
  rows.push([button('❌ Cancel', 'wizard:cancel')]);

  await telegramService.sendMessageWithKeyboard(chatId, 'What would you like to change?', rows);
}

// ---------- Entry points ----------

async function startAdd(chatId) {
  await stateService.setState(chatId, { flow: 'add', step: 'choose_entity' });
  await sendEntityPicker(chatId, 'add', entitiesFor('canAdd'));
}

async function startEdit(chatId) {
  await stateService.setState(chatId, { flow: 'edit', step: 'choose_entity' });
  await sendEntityPicker(chatId, 'edit', entitiesFor('canEdit'));
}

async function startRemove(chatId) {
  await stateService.setState(chatId, { flow: 'remove', step: 'choose_entity' });
  await sendEntityPicker(chatId, 'remove', entitiesFor('canRemove'));
}

// ---------- Add-flow field collection ----------

async function advanceAddField(chatId, state, value) {
  const entity = getEntity(state.entity);
  const fields = entity.addFields();
  state.data[fields[state.fieldIndex].name] = value;
  state.fieldIndex += 1;
  state.multiline = [];

  if (state.fieldIndex >= fields.length) {
    await stateService.clearState(chatId);
    try {
      const result = await entity.add(state.data);
      await telegramService.sendMessage(chatId, result);
    } catch (err) {
      console.error('Error in add wizard:', err.message);
      await telegramService.sendMessage(chatId, `❌ Error: ${err.message}`);
    }
    return;
  }

  await stateService.setState(chatId, state);
  await sendStepPrompt(chatId, fields[state.fieldIndex]);
}

async function processAddInput(chatId, state, { text, photo, signal }) {
  const entity = getEntity(state.entity);
  const fields = entity.addFields();
  const field = fields[state.fieldIndex];

  if (field.type === 'photo') {
    if (photo && photo.length > 0) {
      await advanceAddField(chatId, state, photo[photo.length - 1].file_id);
      return;
    }
    if (signal === 'skip' && field.required === false) {
      await advanceAddField(chatId, state, null);
      return;
    }
    await telegramService.sendMessage(chatId, field.required ? '📷 Please send a photo.' : '📷 Please send a photo, or tap Skip.');
    return;
  }

  if (field.type === 'multiline') {
    if (signal === 'done') {
      if (state.multiline.length === 0 && field.required) {
        await telegramService.sendMessage(chatId, '✏️ Please send at least one message of text first.');
        return;
      }
      await advanceAddField(chatId, state, state.multiline.join('\n\n') || null);
      return;
    }
    if (signal === 'skip' && field.required === false && state.multiline.length === 0) {
      await advanceAddField(chatId, state, null);
      return;
    }
    if (text && text.trim().length > 0) {
      state.multiline.push(text.trim());
      await stateService.setState(chatId, state);
      await telegramService.sendMessage(chatId, '✅ Added. Send more, or tap Done when finished.');
      return;
    }
    await telegramService.sendMessage(chatId, '✏️ Send some text, or tap Done when finished.');
    return;
  }

  // text / number / boolean fields
  if (signal === 'skip' && field.required === false) {
    await advanceAddField(chatId, state, null);
    return;
  }

  if (!text || text.trim().length === 0) {
    await telegramService.sendMessage(chatId, field.required ? '✏️ This field is required — please send a value.' : '✏️ Please send a value, or tap Skip.');
    return;
  }

  const trimmed = text.trim();

  if (field.type === 'number') {
    const n = parseNumber(trimmed);
    if (n === null) {
      await telegramService.sendMessage(chatId, field.required ? '🔢 Please send a number.' : '🔢 Please send a number, or tap Skip.');
      return;
    }
    await advanceAddField(chatId, state, n);
    return;
  }

  if (field.type === 'boolean') {
    const b = parseBoolean(trimmed);
    if (b === null) {
      await telegramService.sendMessage(chatId, 'Please reply yes or no.');
      return;
    }
    await advanceAddField(chatId, state, b);
    return;
  }

  await advanceAddField(chatId, state, trimmed);
}

// ---------- Edit-flow value collection ----------

async function finalizeEditValue(chatId, state, value) {
  const entity = getEntity(state.entity);
  await stateService.clearState(chatId);
  try {
    const result = await entity.update(state.targetUuid, state.targetField, value);
    await telegramService.sendMessage(chatId, result);
  } catch (err) {
    console.error('Error in edit wizard:', err.message);
    await telegramService.sendMessage(chatId, `❌ Error: ${err.message}`);
  }
}

async function processEditInput(chatId, state, { text, photo, signal }) {
  const entity = getEntity(state.entity);
  const field = entity.editFields.find((f) => f.name === state.targetField);

  if (field.type === 'photo') {
    if (photo && photo.length > 0) {
      await finalizeEditValue(chatId, state, photo[photo.length - 1].file_id);
      return;
    }
    await telegramService.sendMessage(chatId, '📷 Please send a photo.');
    return;
  }

  if (field.type === 'multiline') {
    if (signal === 'done') {
      if (state.multiline.length === 0) {
        await telegramService.sendMessage(chatId, '✏️ Please send at least one message of text first.');
        return;
      }
      await finalizeEditValue(chatId, state, state.multiline.join('\n\n'));
      return;
    }
    if (text && text.trim().length > 0) {
      state.multiline.push(text.trim());
      await stateService.setState(chatId, state);
      await telegramService.sendMessage(chatId, '✅ Added. Send more, or tap Done when finished.');
      return;
    }
    await telegramService.sendMessage(chatId, '✏️ Send some text, or tap Done when finished.');
    return;
  }

  if (!text || text.trim().length === 0) {
    await telegramService.sendMessage(chatId, '✏️ Please send a value.');
    return;
  }

  const trimmed = text.trim();

  if (field.type === 'number') {
    const n = parseNumber(trimmed);
    if (n === null) {
      await telegramService.sendMessage(chatId, '🔢 Please send a number.');
      return;
    }
    await finalizeEditValue(chatId, state, n);
    return;
  }

  await finalizeEditValue(chatId, state, trimmed);
}

// ---------- Public: handle a plain text/photo message while a wizard is active ----------

async function handleMessage(chatId, message, state) {
  // Must run before any trim(), which would shift the entity offsets.
  const text = message.text ? applyStrikethrough(message.text, message.entities) : message.text;
  const photo = message.photo;
  const signal = isDone(text) ? 'done' : isSkip(text) ? 'skip' : null;

  if (state.flow === 'add' && state.step === 'collect_field') {
    await processAddInput(chatId, state, { text, photo, signal });
    return;
  }

  if (state.flow === 'edit' && state.step === 'collect_value') {
    await processEditInput(chatId, state, { text, photo, signal });
    return;
  }

  // Any other step (choose_entity / choose_item / choose_field / confirm_remove)
  // is driven by inline-keyboard buttons, not free text.
  await telegramService.sendMessage(chatId, '👆 Please tap one of the buttons above, or /cancel.');
}

// ---------- Public: handle an inline-keyboard button tap ----------

async function handleCallback(chatId, data, state) {
  if (data === 'wizard:cancel') {
    await stateService.clearState(chatId);
    await telegramService.sendMessage(chatId, '❌ Cancelled.');
    return;
  }

  if (data === 'wizard:skip' && state.flow === 'add' && state.step === 'collect_field') {
    await processAddInput(chatId, state, { text: null, photo: null, signal: 'skip' });
    return;
  }

  if (data === 'wizard:done' && state.flow === 'add' && state.step === 'collect_field') {
    await processAddInput(chatId, state, { text: null, photo: null, signal: 'done' });
    return;
  }

  if (data === 'wizard:done' && state.flow === 'edit' && state.step === 'collect_value') {
    await processEditInput(chatId, state, { text: null, photo: null, signal: 'done' });
    return;
  }

  if (data.startsWith('wizard:add_entity:') && state.flow === 'add' && state.step === 'choose_entity') {
    const key = data.slice('wizard:add_entity:'.length);
    const entity = getEntity(key);
    if (!entity) return;

    state.entity = key;
    state.step = 'collect_field';
    state.fieldIndex = 0;
    state.data = {};
    state.multiline = [];
    await stateService.setState(chatId, state);
    await sendStepPrompt(chatId, entity.addFields()[0]);
    return;
  }

  if (data.startsWith('wizard:edit_entity:') && state.flow === 'edit' && state.step === 'choose_entity') {
    const key = data.slice('wizard:edit_entity:'.length);
    const entity = getEntity(key);
    if (!entity) return;

    state.entity = key;

    // Singleton entities (e.g. site meta) have nothing to pick between —
    // skip straight to choosing which field to change.
    if (entity.singleton) {
      state.step = 'choose_field';
      await stateService.setState(chatId, state);
      await sendFieldPicker(chatId, entity.editFields);
      return;
    }

    const items = await entity.list();
    const hasItems = await sendItemPicker(chatId, items, `No ${entity.label.toLowerCase()} entries found.`);
    if (!hasItems) {
      await stateService.clearState(chatId);
      return;
    }
    state.step = 'choose_item';
    await stateService.setState(chatId, state);
    return;
  }

  if (data.startsWith('wizard:remove_entity:') && state.flow === 'remove' && state.step === 'choose_entity') {
    const key = data.slice('wizard:remove_entity:'.length);
    const entity = getEntity(key);
    if (!entity) return;

    state.entity = key;
    const items = await entity.list();
    const hasItems = await sendItemPicker(chatId, items, `No ${entity.label.toLowerCase()} entries found.`);
    if (!hasItems) {
      await stateService.clearState(chatId);
      return;
    }
    state.step = 'choose_item';
    await stateService.setState(chatId, state);
    return;
  }

  if (data.startsWith('wizard:pick_item:') && state.step === 'choose_item') {
    const uuid = data.slice('wizard:pick_item:'.length);
    const entity = getEntity(state.entity);
    state.targetUuid = uuid;

    if (state.flow === 'edit') {
      state.step = 'choose_field';
      await stateService.setState(chatId, state);
      await sendFieldPicker(chatId, entity.editFields);
      return;
    }

    if (state.flow === 'remove') {
      state.step = 'confirm_remove';
      await stateService.setState(chatId, state);
      const rows = [[button('✅ Yes, delete', 'wizard:confirm_remove:yes'), button('❌ No', 'wizard:confirm_remove:no')]];
      await telegramService.sendMessageWithKeyboard(chatId, 'Are you sure you want to delete this?', rows);
      return;
    }
  }

  if (data.startsWith('wizard:pick_field:') && state.flow === 'edit' && state.step === 'choose_field') {
    const fieldName = data.slice('wizard:pick_field:'.length);
    const entity = getEntity(state.entity);
    const field = entity.editFields.find((f) => f.name === fieldName);
    if (!field) return;

    state.targetField = fieldName;
    state.step = 'collect_value';
    state.multiline = [];
    await stateService.setState(chatId, state);
    await sendStepPrompt(chatId, field);
    return;
  }

  if (data === 'wizard:confirm_remove:yes' && state.flow === 'remove' && state.step === 'confirm_remove') {
    const entity = getEntity(state.entity);
    await stateService.clearState(chatId);
    try {
      const result = await entity.remove(state.targetUuid);
      await telegramService.sendMessage(chatId, result);
    } catch (err) {
      console.error('Error in remove wizard:', err.message);
      await telegramService.sendMessage(chatId, `❌ Error: ${err.message}`);
    }
    return;
  }

  if (data === 'wizard:confirm_remove:no' && state.flow === 'remove' && state.step === 'confirm_remove') {
    await stateService.clearState(chatId);
    await telegramService.sendMessage(chatId, '❌ Cancelled.');
  }
}

module.exports = {
  startAdd,
  startEdit,
  startRemove,
  handleMessage,
  handleCallback
};
