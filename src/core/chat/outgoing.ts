/**
 * Makes text safe to post as the streamer's bot. Viewer-controlled words can end up in a reply,
 * so nothing may start a platform command (/ban, .timeout) or ping everyone.
 */
export function sanitizeChat(text: string, max = 400): string {
  const clean = text
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[/.\\!]+/, '')
    .replace(/@(everyone|here)/gi, '$1');
  return clean.slice(0, max);
}

/** Discord messages: no mass mentions (the sender also sends allowed_mentions: none). */
export function sanitizeDiscord(text: string): string {
  return text
    .replace(/@(everyone|here)/gi, '@​$1')
    .replace(/<@[&!]?\d+>/g, '[mention]')
    .slice(0, 1900);
}
