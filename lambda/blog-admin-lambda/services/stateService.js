const s3Service = require('./s3Service');

const STATE_FILE = 'conversationState';
const STALE_AFTER_MS = 30 * 60 * 1000; // 30 minutes of inactivity abandons a wizard

// Get the active wizard state for a chat, if any and not stale
async function getState(chatId) {
  const all = await s3Service.readJSON(STATE_FILE, {});
  const state = all[chatId];
  if (!state) return null;

  if (state.updatedAt && Date.now() - new Date(state.updatedAt).getTime() > STALE_AFTER_MS) {
    return null;
  }

  return state;
}

// Persist the wizard state for a chat
async function setState(chatId, state) {
  const all = await s3Service.readJSON(STATE_FILE, {});
  all[chatId] = { ...state, updatedAt: new Date().toISOString() };
  await s3Service.writeJSON(STATE_FILE, all);
}

// Clear the wizard state for a chat
async function clearState(chatId) {
  const all = await s3Service.readJSON(STATE_FILE, {});
  delete all[chatId];
  await s3Service.writeJSON(STATE_FILE, all);
}

module.exports = {
  getState,
  setState,
  clearState
};
