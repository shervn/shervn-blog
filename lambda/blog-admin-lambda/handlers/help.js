function getHelpMessage() {
  return `*Blog Admin Bot Commands:*\n\n` +
    `*add* - Add a blog post, review, noise, place, postbox/train photo, or comment. Tap a button to pick the type, then answer the prompts one at a time.\n\n` +
    `*edit* - Change a post, place, or site meta (name/subtitle). Tap a button to pick the type, then (except for site meta) pick which entry from your latest ones, then which field to change.\n\n` +
    `*remove* - Delete a post, place, or postbox/train photo. Tap a button to pick the type, then which entry from your latest ones, then confirm.\n\n` +
    `   For long text (post body, place note, comment), send it as several separate messages — one paragraph per message — then tap Done or send /done when finished.\n` +
    `   Tap Skip (or send /skip) to leave an optional field empty. Send /cancel any time to abort.\n\n` +
    `*/toggle* - Toggle state\n\n` +
    `*/spotifyauth* - Get link to re-authorize Spotify (needed every ~6 months when the refresh token expires)\n\n` +
    `*/scholarrefresh* - Re-scrape Google Scholar and update the publications list\n\n` +
    `*/help* - Show this help`;
}

module.exports = {
  getHelpMessage
};
