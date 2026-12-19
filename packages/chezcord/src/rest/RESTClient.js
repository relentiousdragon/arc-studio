import { API_BASE } from '../constants.js';
import { RateLimiter } from './RateLimiter.js';
import { getDiscordErrorGuidance } from './DiscordErrors.js';
import { createHash } from 'node:crypto';

const COMMAND_CREATE_LIMIT = 200;
const COMMAND_CREATE_WINDOW_MS = 24 * 60 * 60 * 1000;
const COMMAND_DEPLOY_COOLDOWN_MS = 30 * 1000;
const MAX_ATTACHMENT_COUNT = 10;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const MAX_ATTACHMENT_REQUEST_BYTES = 24 * 1024 * 1024;
const INTERACTION_RESPONSE_RETENTION_MS = 15 * 60 * 1000;
const commandDeployments = new Map();
const sharedRateLimiters = new Map();
const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);
const TRANSIENT_SERVER_STATUSES = new Set([500, 502, 503, 504]);
//
function formatDiscordErrorMessage(status, code, rawError) {
  const discordMessage = typeof rawError === 'string' ? rawError : rawError?.message;
  const guidance = getDiscordErrorGuidance(code);
  if (!guidance) return discordMessage || (status === 429 ? 'Discord API rate limit exceeded.' : `Discord API Error: HTTP ${status}`);
  return `${guidance}${discordMessage ? ` Discord’s response: ${discordMessage}` : ''} (code ${code}, HTTP ${status})`;
}

function parseAttachmentData(file) {
  const raw = String(file?.data ?? file?.dataUrl ?? file?.file_data ?? '');
  const dataUrl = /^data:([^;,\s]+)?;base64,([A-Za-z0-9+/]+={0,2})$/i.exec(raw);
  const base64 = dataUrl ? dataUrl[2] : raw;
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new TypeError(`Attachment “${file?.filename || file?.name || 'file'}” must contain valid base64 data or a base64 data URL.`);
  }
  const bytes = Buffer.from(base64, 'base64');
  if (!bytes.length) throw new TypeError('Attachments cannot be empty.');
  if (bytes.length > MAX_ATTACHMENT_BYTES) throw new RangeError(`Each Discord attachment must be 20 MiB or smaller (received ${file?.filename || file?.name || 'file'}).`);
  const filename = String(file?.filename || file?.name || 'attachment.bin').replace(/[\\/\0-\x1f]/g, '_').slice(0, 100) || 'attachment.bin';
  const contentType = String(file?.contentType || file?.content_type || dataUrl?.[1] || 'application/octet-stream').slice(0, 127);
  return { bytes, filename, contentType, description: file?.description, isSpoiler: Boolean(file?.is_spoiler ?? file?.isSpoiler) };
}

function buildMultipartBody(payload, legacyFileData, legacyFileName) {
  if (!payload || typeof payload !== 'object') return payload;
  let files = payload.files;
  if (typeof files === 'string' && files.trim()) {
    try { files = JSON.parse(files); } catch { throw new TypeError('Files must be a JSON array of file objects.'); }
  }
  if (files != null && !Array.isArray(files)) throw new TypeError('Files must be an array of file objects.');
  files = [...(files || [])];
  const componentAttachmentReferences = [];
  const visitComponent = (component) => {
    if (!component || typeof component !== 'object') return;
    for (const url of [component.file?.url, component.media?.url]) {
      const match = /^attachment:\/\/(.+)$/i.exec(String(url || ''));
      if (match) componentAttachmentReferences.push(match[1]);
    }
    if (component.accessory) visitComponent(component.accessory);
    for (const child of component.components || []) visitComponent(child);
    for (const item of component.items || []) visitComponent(item);
  };
  for (const component of payload.components || []) visitComponent(component);
  const oldData = legacyFileData ?? payload.file_data;
  if (oldData) files.unshift({ data: oldData, filename: legacyFileName ?? payload.file_name ?? 'attachment.bin' });
  if (!files.length) {
    if (componentAttachmentReferences.length) throw new TypeError(`Component attachment “${componentAttachmentReferences[0]}” must match one of the attached filenames.`);
    for (const embed of payload.embeds || []) {
      for (const url of [embed?.image?.url, embed?.thumbnail?.url]) {
        const reference = /^attachment:\/\/(.+)$/.exec(String(url || ''));
        if (reference) throw new TypeError(`Embed image “${reference[1]}” must match one of the attached filenames.`);
      }
    }
    const clean = { ...payload };
    delete clean.files;
    delete clean.file_data;
    delete clean.file_name;
    return clean;
  }
  if (files.length > MAX_ATTACHMENT_COUNT) throw new RangeError(`A message can include at most ${MAX_ATTACHMENT_COUNT} files.`);
  const normalized = files.map(parseAttachmentData);
  const totalBytes = normalized.reduce((total, file) => total + file.bytes.length, 0);
  if (totalBytes > MAX_ATTACHMENT_REQUEST_BYTES) throw new RangeError('Attachments must total 24 MiB or less so the complete Discord request stays under its 25 MiB limit.');
  const usedNames = new Set();
  for (const file of normalized) {
    const key = file.filename.toLowerCase();
    if (usedNames.has(key)) throw new TypeError(`Attachment filenames must be unique: ${file.filename}`);
    usedNames.add(key);
  }
  for (const embed of payload.embeds || []) {
    for (const url of [embed?.image?.url, embed?.thumbnail?.url]) {
      const reference = /^attachment:\/\/(.+)$/.exec(String(url || ''));
      if (reference && !usedNames.has(reference[1].toLowerCase())) throw new TypeError(`Embed image “${reference[1]}” must match one of the attached filenames.`);
    }
  }
  for (const reference of componentAttachmentReferences) {
    if (!usedNames.has(reference.toLowerCase())) throw new TypeError(`Component attachment “${reference}” must match one of the attached filenames.`);
  }
  const clean = { ...payload };
  delete clean.files;
  delete clean.file_data;
  delete clean.file_name;
  clean.attachments = normalized.map((file, id) => ({
    id,
    filename: file.filename,
    ...(file.description ? { description: String(file.description).slice(0, 1024) } : {}),
    ...(file.isSpoiler ? { is_spoiler: true } : {})
  }));
  const form = new FormData();
  form.append('payload_json', JSON.stringify(clean));
  normalized.forEach((file, id) => form.append(`files[${id}]`, new Blob([file.bytes], { type: file.contentType }), file.filename));
  return form;
}

/**
 * reuse rate limit state for clients using the same bot token
 * @param {string|null} token
 * @param {string} apiBase
 * @returns {RateLimiter}
 */
function getRateLimiter(token, apiBase) {
  if (!token) return new RateLimiter();
  const normalizedToken = String(token).replace(/^Bot\s+/i, '');
  // share cooldowns between clients without keeping the token in the map key
  const key = `${apiBase}\u0000${createHash('sha256').update(normalizedToken).digest('hex')}`;
  if (!sharedRateLimiters.has(key)) sharedRateLimiters.set(key, new RateLimiter());
  return sharedRateLimiters.get(key);
}

function retryDelay(attempt, response = null) {
  const retryAfter = Number(response?.headers?.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(30_000, retryAfter * 1000);
  const backoff = Math.min(5000, 250 * (2 ** Math.max(0, attempt - 1)));
  return backoff + Math.floor(Math.random() * 150);
}

function combineRequestSignals(signal, timeoutMs) {
  const timeoutController = timeoutMs == null ? null : new AbortController();
  const timeout = timeoutController ? setTimeout(() => {
    timeoutController.abort(new DOMException(`Discord request timed out after ${timeoutMs} ms.`, 'TimeoutError'));
  }, timeoutMs) : null;
  const signals = [signal, timeoutController?.signal].filter(Boolean);
  return {
    signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0],
    cleanup: () => { if (timeout) clearTimeout(timeout); }
  };
}

function waitForRetry(milliseconds, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, milliseconds);
    function done() { signal?.removeEventListener('abort', abort); resolve(); }
    function abort() { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError')); }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function applicationCommandKey(command) {
  return `${Number(command?.type || 1)}:${String(command?.name || '').toLowerCase()}`;
}

function normalizeReactionEmoji(value) {
  const emoji = String(value ?? '').trim();
  const custom = /^<a?:([A-Za-z0-9_]{2,32}):(\d{17,20})>$/.exec(emoji);
  const normalized = custom ? `${custom[1]}:${custom[2]}` : emoji;
  if (!normalized) throw new TypeError('An emoji is required for this reaction action.');
  return normalized;
}

export class DiscordAPIError extends Error {
  constructor(message, status, code, rawError) {
    super(message);
    this.name = 'DiscordAPIError';
    this.status = status;
    this.code = code;
    this.discordMessage = typeof rawError === 'string' ? rawError : rawError?.message || null;
    this.rawError = rawError;
    this.raw = rawError;
  }
}

export class InteractionAlreadyAcknowledgedError extends Error {
  constructor(interactionId) {
    super('A response has already been sent or attempted for this interaction.');
    this.name = 'InteractionAlreadyAcknowledgedError';
    this.code = 'INTERACTION_ALREADY_ACKNOWLEDGED';
    this.interactionId = String(interactionId);
  }
}
//
export class RESTClient {
  /**
   * @param {object} [options]
   * @param {string} [options.token]
   * @param {string} [options.apiBase]
   */
  constructor(options = {}) {
    this.token = options.token || null;
    this.apiBase = options.apiBase || API_BASE;
    this.rateLimiter = getRateLimiter(this.token, this.apiBase);
    this.userAgent = 'DiscordBot (https://github.com/arc-studio, 2026.1.0)';
    this.interactionResponseAttempts = new Map();
    this.interactionResponseAttemptQueue = [];
    this.interactionResponseAttemptQueueHead = 0;
  }

  pruneInteractionResponseAttempts(now = Date.now()) {
    const queue = this.interactionResponseAttemptQueue;
    while (this.interactionResponseAttemptQueueHead < queue.length) {
      const attempt = queue[this.interactionResponseAttemptQueueHead];
      if (attempt.expiresAt > now) break;
      this.interactionResponseAttemptQueueHead += 1;
      if (this.interactionResponseAttempts.get(attempt.interactionId) === attempt.expiresAt) {
        this.interactionResponseAttempts.delete(attempt.interactionId);
      }
    }
    if (this.interactionResponseAttemptQueueHead > 1024 && this.interactionResponseAttemptQueueHead * 2 > queue.length) {
      queue.splice(0, this.interactionResponseAttemptQueueHead);
      this.interactionResponseAttemptQueueHead = 0;
    }
  }

  setToken(token) {
    this.token = token;
    this.rateLimiter = getRateLimiter(this.token, this.apiBase);
    return this;
  }

  /**
   * send one discord api request with shared limits and bounded retries
   * @param {string} method
   * @param {string} endpoint
   * @param {object} [options]
   * @param {object} [options.body]
   * @param {object} [options.query]
   * @param {object} [options.headers]
   * @param {boolean} [options.auth=true]
   * @param {number} [options.maxRetries=3]
   * @param {AbortSignal} [options.signal]
   * @param {number|null} [options.timeoutMs=15000]
   * @param {boolean} [options.retry]
   * @returns {Promise<any>}
   */
  async request(method, endpoint, options = {}) {
    const {
      body,
      query,
      headers = {},
      auth = true,
      maxRetries: requestedMaxRetries,
      signal,
      timeoutMs = 15000,
      retry
    } = options;

    const normalizedMethod = String(method).toUpperCase();
    const retrySafe = retry ?? SAFE_RETRY_METHODS.has(normalizedMethod);
    const retryCount = Number(requestedMaxRetries ?? 3);
    const maxRetries = Number.isFinite(retryCount) ? Math.min(10, Math.max(1, Math.floor(retryCount))) : 3;
    const timeoutNumber = Number(timeoutMs);
    const normalizedTimeout = timeoutMs == null ? null : Number.isFinite(timeoutNumber) ? Math.min(2_147_000_000, Math.max(1, timeoutNumber)) : 15000;

    const routeKey = this.rateLimiter.getRouteKey(endpoint, method);
    let url = endpoint.startsWith('http') ? endpoint : `${this.apiBase}${endpoint}`;

    if (query && Object.keys(query).length > 0) {
      const searchParams = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) {
          searchParams.append(k, String(v));
        }
      }
      url += (url.includes('?') ? '&' : '?') + searchParams.toString();
    }

    let attempts = 0;

    while (attempts < maxRetries) {
      attempts++;
      // wait for shared route limits before starting the request timeout
      await this.rateLimiter.acquire(routeKey, { signal });
      const requestSignals = combineRequestSignals(signal, normalizedTimeout);

      const requestHeaders = {
        'User-Agent': this.userAgent,
        ...headers
      };

      if (auth && this.token) {
        requestHeaders['Authorization'] = this.token.startsWith('Bot ')
          ? this.token
          : `Bot ${this.token}`;
      }

      let requestBody = undefined;
      if (body !== undefined && body !== null) {
        if (body instanceof FormData) {
          requestBody = body;
        } else {
          requestHeaders['Content-Type'] = 'application/json';
          requestBody = JSON.stringify(body);
        }
      }

      let response;
      try {
        response = await globalThis.fetch(url, {
          method,
          headers: requestHeaders,
          body: requestBody,
          signal: requestSignals.signal
        });
      } catch (err) {
        requestSignals.cleanup();
        // only retry methods that are safe to repeat unless the caller opts in
        if (signal?.aborted) throw signal.reason || err;
        if (!retrySafe || attempts >= maxRetries) throw err;
        await waitForRetry(retryDelay(attempts), signal);
        continue;
      }

      let parsedData = null;
      try {
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          try {
            parsedData = await response.json();
          } catch (error) {
            if (requestSignals.signal?.aborted) throw requestSignals.signal.reason || error;
            parsedData = null;
          }
        } else if (response.status !== 204) {
          parsedData = await response.text();
        }
      } catch (error) {
        requestSignals.cleanup();
        throw error;
      }
      requestSignals.cleanup();

      this.rateLimiter.handleHeaders(routeKey, response.headers, response.status, parsedData);

      if (response.status === 429) {
        // the limiter owns the retry delay so every client observes the same cooldown
        if (attempts >= maxRetries) {
          const errorCode = parsedData?.code || 0;
          const errorMsg = formatDiscordErrorMessage(429, errorCode, parsedData) || 'Discord API rate limit exceeded.';
          throw new DiscordAPIError(errorMsg, 429, errorCode, parsedData);
        }
        continue;
      }

      if (retrySafe && TRANSIENT_SERVER_STATUSES.has(response.status) && attempts < maxRetries) {
        await waitForRetry(retryDelay(attempts, response), signal);
        continue;
      }

      if (!response.ok) {
        const errorCode = parsedData?.code || 0;
        const errorPayload = parsedData ?? `HTTP ${response.status} ${response.statusText}`;
        throw new DiscordAPIError(formatDiscordErrorMessage(response.status, errorCode, errorPayload), response.status, errorCode, errorPayload);
      }

      return parsedData;
    }

    throw new Error(`Max retries exceeded for ${method} ${endpoint}`);
  }
//
  getCurrentUser() {
    return this.request('GET', '/users/@me');
  }

  getCurrentApplication() {
    return this.request('GET', '/oauth2/applications/@me');
  }

  getGlobalApplicationCommands(applicationId) {
    if (!applicationId) throw new TypeError('An application ID is required.');
    return this.request('GET', `/applications/${applicationId}/commands`);
  }

  getGuildApplicationCommands(applicationId, guildId) {
    if (!applicationId) throw new TypeError('An application ID is required.');
    if (!/^\d{17,20}$/.test(String(guildId || ''))) throw new TypeError('A valid guild ID is required.');
    return this.request('GET', `/applications/${applicationId}/guilds/${guildId}/commands`);
  }

  /**
   * @param {string} applicationId
   * @param {Array<object>} commands
   * @returns {Promise<Array<object>>}
   */
  async bulkOverwriteGlobalApplicationCommands(applicationId, commands, currentCommands = null) {
    return this.bulkOverwriteApplicationCommands(applicationId, '', commands, currentCommands);
  }

  async bulkOverwriteGuildApplicationCommands(applicationId, guildId, commands, currentCommands = null) {
    if (!/^\d{17,20}$/.test(String(guildId || ''))) throw new TypeError('A valid guild ID is required.');
    return this.bulkOverwriteApplicationCommands(applicationId, String(guildId), commands, currentCommands);
  }

  async bulkOverwriteApplicationCommands(applicationId, guildId, commands, knownCurrentCommands = null) {
    if (!applicationId) throw new TypeError('An application ID is required.');
    if (!Array.isArray(commands)) throw new TypeError('Commands must be an array.');
    const seen = new Set();
    const counts = new Map([[1, 0], [2, 0], [3, 0], [4, 0]]);
    for (const command of commands) {
      if (!command || typeof command.name !== 'string' || !command.name.trim()) throw new TypeError('Every application command needs a name.');
      const type = Number(command.type || 1);
      if (!counts.has(type)) throw new TypeError(`Unsupported application command type: ${command.type}`);
      counts.set(type, counts.get(type) + 1);
      if (type === 1) {
        const validName = /^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u.test(command.name)
          && command.name === command.name.toLowerCase();
        const descriptionLength = typeof command.description === 'string' ? Array.from(command.description.trim()).length : 0;
        if (!validName || descriptionLength < 1 || descriptionLength > 100) {
          throw new TypeError(`Slash command "${command.name}" must use a valid 1–32 character lowercase name and a description of 1–100 characters.`);
        }
      }
      const key = applicationCommandKey(command);
      if (seen.has(key)) throw new TypeError(`Duplicate application command: ${command.name}`);
      seen.add(key);
    }
    const typeLimits = new Map([[1, 100], [2, 15], [3, 15], [4, 1]]);
    for (const [type, count] of counts) {
      if (count > typeLimits.get(type)) throw new RangeError(`Discord allows at most ${typeLimits.get(type)} commands of type ${type} in each deployment scope.`);
    }

    const key = guildId ? `${applicationId}:guild:${guildId}` : String(applicationId);
    let state = commandDeployments.get(key);
    if (!state) {
      state = { lastAttemptAt: 0, created: [], inFlight: false };
      commandDeployments.set(key, state);
    }
    if (state.inFlight) {
      const error = new Error('A command deployment for this application is already in progress.');
      error.status = 429;
      error.retryAfterMs = COMMAND_DEPLOY_COOLDOWN_MS;
      throw error;
    }
    const now = Date.now();
    const retryAfterMs = state.lastAttemptAt + COMMAND_DEPLOY_COOLDOWN_MS - now;
    if (retryAfterMs > 0) {
      const error = new Error(`Command deployment is on cooldown. Try again in ${Math.ceil(retryAfterMs / 1000)} seconds.`);
      error.status = 429;
      error.retryAfterMs = retryAfterMs;
      throw error;
    }

    state.lastAttemptAt = now;
    state.inFlight = true;
    state.created = state.created.filter((entry) => now - entry.at < COMMAND_CREATE_WINDOW_MS);
    try {
      const existing = Array.isArray(knownCurrentCommands) ? knownCurrentCommands : guildId
        ? await this.getGuildApplicationCommands(applicationId, guildId)
        : await this.getGlobalApplicationCommands(applicationId);
      const existingKeys = new Set((Array.isArray(existing) ? existing : []).map(applicationCommandKey));
      const createCount = commands.filter((command) => !existingKeys.has(applicationCommandKey(command))).length;
      const usedToday = state.created.reduce((total, entry) => total + entry.count, 0);
      if (usedToday + createCount > COMMAND_CREATE_LIMIT) {
        const scopeLabel = guildId ? `guild ${guildId}` : 'global commands';
        const error = new Error(`This application has reached the safety limit of ${COMMAND_CREATE_LIMIT} new command creates per 24 hours for ${scopeLabel}.`);
        error.status = 429;
        error.retryAfterMs = Math.max(1000, COMMAND_CREATE_WINDOW_MS - (now - (state.created[0]?.at || now)));
        throw error;
      }

      const endpoint = guildId
        ? `/applications/${applicationId}/guilds/${guildId}/commands`
        : `/applications/${applicationId}/commands`;
      const result = await this.request('PUT', endpoint, { body: commands });
      if (createCount) state.created.push({ at: Date.now(), count: createCount });
      return result;
    } finally {
      state.inFlight = false;
    }
  }
//
  modifyCurrentUser(data) {
    return this.request('PATCH', '/users/@me', { body: data });
  }

  getCurrentUserGuilds(query) {
    return this.request('GET', '/users/@me/guilds', { query });
  }

  getUser(userId) {
    const id = String(userId || '').trim();
    if (!id) throw new TypeError('A user ID is required.');
    return this.request('GET', `/users/${encodeURIComponent(id)}`);
  }

  getGuild(guildId, options = {}) {
    const id = String(guildId || '').trim();
    if (!id) throw new TypeError('A server ID is required.');
    return this.request('GET', `/guilds/${encodeURIComponent(id)}`, {
      query: options.withCounts ? { with_counts: true } : undefined
    });
  }

  getGuildMember(guildId, userId) {
    const serverId = String(guildId || '').trim();
    const memberId = String(userId || '').trim();
    if (!serverId || !memberId) throw new TypeError('Server and user IDs are required.');
    return this.request('GET', `/guilds/${encodeURIComponent(serverId)}/members/${encodeURIComponent(memberId)}`);
  }

  getGuildMemberPermissions(guildId, userId) {
    const serverId = String(guildId || '').trim();
    const memberId = String(userId || '').trim();
    if (!serverId || !memberId) throw new TypeError('Server and user IDs are required.');
    return this.request('GET', `/guilds/${encodeURIComponent(serverId)}/permissions/member/${encodeURIComponent(memberId)}`);
  }

  getGuildRolePermissions(guildId, roleId) {
    const serverId = String(guildId || '').trim();
    const targetRoleId = String(roleId || '').trim();
    if (!serverId || !targetRoleId) throw new TypeError('Server and role IDs are required.');
    return this.request('GET', `/guilds/${encodeURIComponent(serverId)}/permissions/role/${encodeURIComponent(targetRoleId)}`);
  }

  getChannelMemberPermissions(channelId, userId, { implicit = true } = {}) {
    const targetChannelId = String(channelId || '').trim();
    const memberId = String(userId || '').trim();
    if (!targetChannelId || !memberId) throw new TypeError('Channel and user IDs are required.');
    return this.request('GET', `/channels/${encodeURIComponent(targetChannelId)}/permissions/member/${encodeURIComponent(memberId)}`, {
      query: { implicit: Boolean(implicit) }
    });
  }

  getChannelRolePermissions(channelId, roleId, { implicit = true } = {}) {
    const targetChannelId = String(channelId || '').trim();
    const targetRoleId = String(roleId || '').trim();
    if (!targetChannelId || !targetRoleId) throw new TypeError('Channel and role IDs are required.');
    return this.request('GET', `/channels/${encodeURIComponent(targetChannelId)}/permissions/role/${encodeURIComponent(targetRoleId)}`, {
      query: { implicit: Boolean(implicit) }
    });
  }

  getGuildChannels(guildId) {
    return this.request('GET', `/guilds/${guildId}/channels`);
  }

  getChannel(channelId) {
    const id = String(channelId || '').trim();
    if (!id) throw new TypeError('A channel ID is required.');
    return this.request('GET', `/channels/${encodeURIComponent(id)}`);
  }

  getChannelMessages(channelId, { limit = 50, before, after, around } = {}) {
    const id = String(channelId || '').trim();
    if (!id) throw new TypeError('A channel ID is required.');
    const cursors = [before, after, around].filter((value) => value != null && String(value).trim());
    if (cursors.length > 1) throw new TypeError('Use only one message cursor: before, after, or around.');
    const parsedLimit = Number(limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) throw new RangeError('Message history limit must be from 1 to 100.');
    return this.request('GET', `/channels/${encodeURIComponent(id)}/messages`, {
      query: { limit: parsedLimit, ...(before ? { before: String(before).trim() } : {}), ...(after ? { after: String(after).trim() } : {}), ...(around ? { around: String(around).trim() } : {}) }
    });
  }

  getMessage(channelId, messageId) {
    const channel = String(channelId || '').trim();
    const message = String(messageId || '').trim();
    if (!channel || !message) throw new TypeError('Channel and message IDs are required.');
    return this.request('GET', `/channels/${encodeURIComponent(channel)}/messages/${encodeURIComponent(message)}`);
  }

  createGuildChannel(guildId, channel, reason) {
    if (!guildId) throw new TypeError('A guild ID is required.');
    if (!channel || typeof channel.name !== 'string' || !channel.name.trim()) throw new TypeError('A channel name is required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('POST', `/guilds/${guildId}/channels`, { body: channel, headers });
  }

  createThread(channelId, { name, type = 'public', autoArchiveDuration = 1440, rateLimitPerUser, invitable = true, reason } = {}) {
    const parentId = String(channelId || '').trim();
    const threadName = String(name || '').trim();
    const threadType = String(type || '').toLowerCase();
    if (!parentId) throw new TypeError('A parent channel ID is required.');
    if (!threadName || threadName.length > 100) throw new RangeError('A thread name must contain 1 to 100 characters.');
    if (!['public', 'private'].includes(threadType)) throw new TypeError('Thread type must be public or private.');
    const archiveDuration = Number(autoArchiveDuration);
    if (![60, 1440, 4320, 10080].includes(archiveDuration)) throw new RangeError('Thread auto archive duration must be 60, 1440, 4320, or 10080 minutes.');
    const body = { name: threadName, type: threadType === 'private' ? 12 : 11, auto_archive_duration: archiveDuration };
    if (rateLimitPerUser !== undefined && rateLimitPerUser !== '') {
      const slowmode = Number(rateLimitPerUser);
      if (!Number.isInteger(slowmode) || slowmode < 0 || slowmode > 21600) throw new RangeError('Thread slowmode must be an integer from 0 to 21600 seconds.');
      body.rate_limit_per_user = slowmode;
    }
    if (threadType === 'private') body.invitable = Boolean(invitable);
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('POST', `/channels/${encodeURIComponent(parentId)}/threads`, { body, headers });
  }

  createThreadFromMessage(channelId, messageId, { name, autoArchiveDuration = 1440, rateLimitPerUser, reason } = {}) {
    const parentId = String(channelId || '').trim();
    const targetMessageId = String(messageId || '').trim();
    const threadName = String(name || '').trim();
    if (!parentId || !targetMessageId) throw new TypeError('A parent channel ID and message ID are required.');
    if (!threadName || threadName.length > 100) throw new RangeError('A thread name must contain 1 to 100 characters.');
    const archiveDuration = Number(autoArchiveDuration);
    if (![60, 1440, 4320, 10080].includes(archiveDuration)) throw new RangeError('Thread auto archive duration must be 60, 1440, 4320, or 10080 minutes.');
    const body = { name: threadName, auto_archive_duration: archiveDuration };
    if (rateLimitPerUser !== undefined && rateLimitPerUser !== '') {
      const slowmode = Number(rateLimitPerUser);
      if (!Number.isInteger(slowmode) || slowmode < 0 || slowmode > 21600) throw new RangeError('Thread slowmode must be an integer from 0 to 21600 seconds.');
      body.rate_limit_per_user = slowmode;
    }
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('POST', `/channels/${encodeURIComponent(parentId)}/messages/${encodeURIComponent(targetMessageId)}/threads`, { body, headers });
  }

  modifyChannel(channelId, changes, reason) {
    if (!channelId) throw new TypeError('A channel ID is required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PATCH', `/channels/${channelId}`, { body: changes, headers });
  }

  deleteChannel(channelId, reason) {
    if (!channelId) throw new TypeError('A channel ID is required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('DELETE', `/channels/${channelId}`, { headers });
  }

  setVoiceChannelStatus(channelId, status, reason) {
    if (!channelId) throw new TypeError('A channel ID is required.');
    const value = status == null ? null : String(status);
    if (value && value.length > 500) throw new RangeError('Voice channel status must be 500 characters or fewer.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PUT', `/channels/${channelId}/voice-status`, { body: { status: value }, headers });
  }

  getGuildRoles(guildId) {
    if (!guildId) throw new TypeError('A guild ID is required.');
    return this.request('GET', `/guilds/${guildId}/roles`);
  }

  getGuildRole(guildId, roleId) {
    const serverId = String(guildId || '').trim();
    const targetRoleId = String(roleId || '').trim();
    if (!serverId || !targetRoleId) throw new TypeError('Server and role IDs are required.');
    return this.request('GET', `/guilds/${encodeURIComponent(serverId)}/roles/${encodeURIComponent(targetRoleId)}`);
  }

  createGuildRole(guildId, role, reason) {
    if (!guildId) throw new TypeError('A guild ID is required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('POST', `/guilds/${guildId}/roles`, { body: role, headers });
  }

  addGuildMemberRole(guildId, userId, roleId, reason) {
    if (!guildId || !userId || !roleId) throw new TypeError('Guild, user, and role IDs are required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PUT', `/guilds/${guildId}/members/${userId}/roles/${roleId}`, { headers });
  }

  removeGuildMemberRole(guildId, userId, roleId, reason) {
    if (!guildId || !userId || !roleId) throw new TypeError('Guild, user, and role IDs are required.');
    const headers = reason ? { 'X-Audit-Log-Reason': String(reason).slice(0, 512) } : {};
    return this.request('DELETE', `/guilds/${guildId}/members/${userId}/roles/${roleId}`, { headers });
  }

  modifyGuildMember(guildId, userId, changes, reason) {
    if (!guildId || !userId) throw new TypeError('Guild and user IDs are required.');
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new TypeError('Member changes must be an object.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PATCH', `/guilds/${guildId}/members/${userId}`, { body: changes, headers });
  }

  modifyGuild(guildId, changes, reason) {
    const id = String(guildId || '').trim();
    if (!id) throw new TypeError('A server ID is required.');
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new TypeError('Server changes must be an object.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PATCH', `/guilds/${encodeURIComponent(id)}`, { body: changes, headers });
  }

  modifyCurrentMember(guildId, changes, reason) {
    if (!guildId) throw new TypeError('Guild ID is required.');
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new TypeError('Server profile changes must be an object.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PATCH', `/guilds/${guildId}/members/@me`, { body: changes, headers });
  }

  modifyGuildIncidentActions(guildId, changes, reason) {
    if (!guildId) throw new TypeError('Guild ID is required.');
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new TypeError('Incident actions must be an object.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PUT', `/guilds/${guildId}/incident-actions`, { body: changes, headers });
  }

  getGuildIncidentActions(guildId) {
    if (!guildId) throw new TypeError('Guild ID is required.');
    return this.request('GET', `/guilds/${guildId}/incident-actions`);
  }

  removeGuildMember(guildId, userId, reason) {
    if (!guildId || !userId) throw new TypeError('Guild and user IDs are required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('DELETE', `/guilds/${guildId}/members/${userId}`, { headers });
  }

  banGuildMember(guildId, userId, { deleteMessageSeconds = 0 } = {}, reason) {
    if (!guildId || !userId) throw new TypeError('Guild and user IDs are required.');
    const seconds = Math.max(0, Math.min(604800, Math.trunc(Number(deleteMessageSeconds) || 0)));
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('PUT', `/guilds/${guildId}/bans/${userId}`, { body: { delete_message_seconds: seconds }, headers });
  }

  unbanGuildMember(guildId, userId, reason) {
    if (!guildId || !userId) throw new TypeError('Guild and user IDs are required.');
    const headers = reason ? { 'X-Audit-Log-Reason': encodeURIComponent(String(reason).slice(0, 512)) } : {};
    return this.request('DELETE', `/guilds/${guildId}/bans/${userId}`, { headers });
  }

  getGuildEmojis(guildId) {
    return this.request('GET', `/guilds/${guildId}/emojis`);
  }

  createGuildEmoji(guildId, { name, image, roles = [], reason }) {
    const headers = {};
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(String(reason));
    return this.request('POST', `/guilds/${guildId}/emojis`, { body: { name, image, roles }, headers });
  }

  deleteGuildEmoji(guildId, emojiId) {
    return this.request('DELETE', `/guilds/${guildId}/emojis/${emojiId}`);
  }

  getApplicationEmojis(applicationId) {
    return this.request('GET', `/applications/${applicationId}/emojis`);
  }

  createApplicationEmoji(applicationId, { name, image }) {
    return this.request('POST', `/applications/${applicationId}/emojis`, {
      body: { name, image }
    });
  }

  deleteApplicationEmoji(applicationId, emojiId) {
    return this.request('DELETE', `/applications/${applicationId}/emojis/${emojiId}`);
  }

  createMessage(channelId, payload) {
    if (typeof payload === 'string') return this.request('POST', `/channels/${channelId}/messages`, { body: { content: payload } });
    return this.request('POST', `/channels/${channelId}/messages`, { body: buildMultipartBody(payload || {}) });
  }

  editMessage(channelId, messageId, payload) {
    if (typeof payload === 'string') return this.request('PATCH', `/channels/${channelId}/messages/${messageId}`, { body: { content: payload } });
    return this.request('PATCH', `/channels/${channelId}/messages/${messageId}`, { body: buildMultipartBody(payload || {}) });
  }

  deleteMessage(channelId, messageId, reason) {
    if (!channelId || !messageId) throw new TypeError('Channel ID and Message ID are required to delete a message.');
    const headers = {};
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(String(reason));
    return this.request('DELETE', `/channels/${channelId}/messages/${messageId}`, { headers });
  }

  addMessageReaction(channelId, messageId, emoji) {
    return this.request('PUT', `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(normalizeReactionEmoji(emoji))}/@me`);
  }

  removeOwnMessageReaction(channelId, messageId, emoji) {
    return this.request('DELETE', `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(normalizeReactionEmoji(emoji))}/@me`);
  }

  removeUserMessageReaction(channelId, messageId, emoji, userId, reason) {
    if (!userId) throw new TypeError('A user ID is required to remove another user’s reaction.');
    const headers = {};
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(String(reason));
    return this.request('DELETE', `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(normalizeReactionEmoji(emoji))}/${userId}`, { headers });
  }

  removeAllMessageReactions(channelId, messageId) {
    return this.request('DELETE', `/channels/${channelId}/messages/${messageId}/reactions`);
  }

  removeAllMessageReactionsForEmoji(channelId, messageId, emoji) {
    return this.request('DELETE', `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(normalizeReactionEmoji(emoji))}`);
  }

  bulkDeleteMessages(channelId, messageIds, reason) {
    if (!channelId || !Array.isArray(messageIds) || messageIds.length < 2 || messageIds.length > 100) throw new TypeError('Bulk delete needs a channel ID and 2 to 100 message IDs.');
    if (new Set(messageIds.map(String)).size !== messageIds.length) throw new TypeError('Bulk delete message IDs must be unique.');
    const headers = {};
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(String(reason));
    return this.request('POST', `/channels/${channelId}/messages/bulk-delete`, { body: { messages: messageIds.map(String) }, headers });
  }

  createGuildSticker(guildId, { name, description = '', tags, file, filename, contentType, reason }) {
    if (!guildId || !file) throw new TypeError('Creating a server sticker needs a server ID and file.');
    const bytes = Buffer.isBuffer(file) ? file : Buffer.from(file);
    if (!bytes.length || bytes.length > 512 * 1024) throw new RangeError('Sticker files must be 512 KiB or smaller.');
    const form = new FormData();
    form.append('name', String(name));
    form.append('description', String(description));
    form.append('tags', String(tags));
    form.append('file', new Blob([bytes], { type: String(contentType || 'application/octet-stream') }), String(filename || 'sticker.png'));
    const headers = {};
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(String(reason));
    return this.request('POST', `/guilds/${guildId}/stickers`, { body: form, headers });
  }

  createInteractionResponse(interactionId, interactionToken, responseData, { withResponse = false } = {}) {
    if (interactionId == null || !String(interactionId).trim()) throw new TypeError('An interaction ID is required.');
    if (interactionToken == null || !String(interactionToken).trim()) throw new TypeError('An interaction token is required.');
    const body = responseData && typeof responseData === 'object' ? { ...responseData } : responseData;
    if (body?.data && typeof body.data === 'object') body.data = buildMultipartBody(body.data);
    const normalizedInteractionId = String(interactionId);
    const now = Date.now();
    this.pruneInteractionResponseAttempts(now);
    if (this.interactionResponseAttempts.has(normalizedInteractionId)) {
      throw new InteractionAlreadyAcknowledgedError(normalizedInteractionId);
    }
    const expiresAt = now + INTERACTION_RESPONSE_RETENTION_MS;
    this.interactionResponseAttempts.set(normalizedInteractionId, expiresAt);
    this.interactionResponseAttemptQueue.push({ interactionId: normalizedInteractionId, expiresAt });
    return this.request('POST', `/interactions/${normalizedInteractionId}/${interactionToken}/callback`, {
      body,
      ...(withResponse ? { query: { with_response: true } } : {}),
      auth: false,
      maxRetries: 1
    });
  }

  deferInteractionReply(interactionId, interactionToken, { ephemeral = false } = {}) {
    return this.createInteractionResponse(interactionId, interactionToken, {
      type: 5,
      ...(ephemeral ? { data: { flags: 64 } } : {})
    });
  }

  deferInteractionUpdate(interactionId, interactionToken) {
    return this.createInteractionResponse(interactionId, interactionToken, { type: 6 });
  }

  editOriginalInteractionResponse(applicationId, interactionToken, payload) {
    if (!applicationId || !interactionToken) throw new TypeError('Editing an interaction response needs an application ID and interaction token.');
    return this.request('PATCH', `/webhooks/${applicationId}/${interactionToken}/messages/@original`, {
      body: buildMultipartBody(payload || {}),
      auth: false
    });
  }

  getGatewayBot() {
    return this.request('GET', '/gateway/bot');
  }
}
