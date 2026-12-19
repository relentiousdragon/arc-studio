import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  GatewayIntents,
  GatewayCapabilities,
  GatewayOpcodes,
  ButtonStyles,
  ComponentTypes,
  MessageFlags,
  MODIFY_COMPONENT_STYLE_OPTIONS,
  DISCORD_OBJECT_PROPERTIES,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  CollapsibleBuilder,
  CollapsibleItemBuilder,
  MenuActionItemBuilder,
  OverflowMenuBuilder,
  RateLimiter,
  DISCORD_ERROR_CODES,
  getDiscordErrorGuidance,
  RESTClient,
  InteractionAlreadyAcknowledgedError,
  InteractionSecurity,
  Client,
  GatewayShard,
  CDN
} from '../src/index.js';
import packageJson from '../package.json' with { type: 'json' };
import crypto from 'node:crypto';

function stubGatewayBotFetch() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (!url.pathname.endsWith('/gateway/bot')) throw new Error(`Unexpected network request in unit test: ${url.pathname}`);
    return new Response(JSON.stringify({
      url: 'wss://gateway.discord.gg',
      shards: 1,
      session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 }
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return () => { globalThis.fetch = originalFetch; };
}

describe('Constants & Bitfields', () => {
  test('Gateway Intents bitfield calculation', () => {
    const combined = GatewayIntents.GUILDS | GatewayIntents.GUILD_MESSAGES | GatewayIntents.MESSAGE_CONTENT;
    assert.equal(typeof combined, 'number');
    assert.equal(Boolean(combined & GatewayIntents.GUILDS), true);
    assert.equal(Boolean(combined & GatewayIntents.GUILD_MESSAGES), true);
    assert.equal(Boolean(combined & GatewayIntents.MESSAGE_CONTENT), true);
    assert.equal(Boolean(combined & GatewayIntents.GUILD_VOICE_STATES), false);
  });

  test('Gateway Opcodes mapping', () => {
    assert.equal(GatewayOpcodes.DISPATCH, 0);
    assert.equal(GatewayOpcodes.IDENTIFY, 2);
    assert.equal(GatewayOpcodes.HELLO, 10);
    assert.equal(GatewayOpcodes.HEARTBEAT_ACK, 11);
  });

  test('Gateway channel obfuscation capability is opt in on IDENTIFY', () => {
    const OriginalWebSocket = globalThis.WebSocket;
    const sent = [];
    class MockWebSocket {
      static OPEN = 1;
      constructor() { this.readyState = MockWebSocket.OPEN; }
      send(message) { sent.push(JSON.parse(message)); }
      close() { this.readyState = 3; }
    }
    globalThis.WebSocket = MockWebSocket;
    try {
      const defaultShard = new GatewayShard({ token: 'default-capabilities' });
      defaultShard.ws = new MockWebSocket();
      defaultShard.sendIdentify();
      assert.equal(Object.hasOwn(sent[0].d, 'capabilities'), false);
      assert.equal(sent[0].d.properties.browser, `chezcord@${packageJson.version}`);
      assert.equal(sent[0].d.properties.device, `chezcord@${packageJson.version}`);
      defaultShard.destroy();

      const optedInShard = new GatewayShard({ token: 'obfuscation-capability', capabilities: GatewayCapabilities.CHANNEL_OBFUSCATION });
      optedInShard.ws = new MockWebSocket();
      optedInShard.sendIdentify();
      assert.equal(sent[1].d.capabilities, 1 << 15);
      optedInShard.destroy();
    } finally {
      globalThis.WebSocket = OriginalWebSocket;
    }
  });

  test('CDN helper funcs', () => {
    const avatarUrl = CDN.avatar('123456789012345678', 'abcdef123456');
    assert.match(avatarUrl, /https:\/\/cdn\.discordapp\.com\/avatars\/123456789012345678\/abcdef123456\.png/);

    const defaultAvatarUrl = CDN.avatar('123456789012345678', null);
    assert.match(defaultAvatarUrl, /https:\/\/cdn\.discordapp\.com\/embed\/avatars\//);
  });

  test('Component style options and Discord object properties constants', () => {
    assert.ok(Array.isArray(MODIFY_COMPONENT_STYLE_OPTIONS));
    assert.equal(MODIFY_COMPONENT_STYLE_OPTIONS.length, 6);
    assert.equal(typeof DISCORD_OBJECT_PROPERTIES, 'object');
    assert.ok(Array.isArray(DISCORD_OBJECT_PROPERTIES.message));
    assert.ok(Array.isArray(DISCORD_OBJECT_PROPERTIES.user));
    assert.ok(Array.isArray(DISCORD_OBJECT_PROPERTIES.channel));
    assert.ok(Array.isArray(DISCORD_OBJECT_PROPERTIES.guild));
  });
});

describe('EmbedBuilder', () => {
  test('produces compliant JSON payload', () => {
    const embed = new EmbedBuilder()
      .setTitle('Test Embed')
      .setDescription('Visual Node Execution')
      .setColor('#5865F2')
      .addField('Status', 'Active', true)
      .toJSON();

    assert.equal(embed.title, 'Test Embed');
    assert.equal(embed.description, 'Visual Node Execution');
    assert.equal(embed.color, 0x5865f2);
    assert.deepEqual(embed.fields, [{ name: 'Status', value: 'Active', inline: true }]);
  });
});

describe('Component Builders', () => {
  test('ActionRow and Button builder JSON output', () => {
    const btn = new ButtonBuilder()
      .setCustomId('btn_run')
      .setLabel('Execute Node')
      .setStyle(ButtonStyles.SUCCESS);

    const row = new ActionRowBuilder().addComponents(btn).toJSON();

    assert.equal(row.type, ComponentTypes.ACTION_ROW);
    assert.equal(row.components.length, 1);
    assert.equal(row.components[0].type, ComponentTypes.BUTTON);
    assert.equal(row.components[0].custom_id, 'btn_run');
    assert.equal(row.components[0].style, ButtonStyles.SUCCESS);
  });

  test('builds overflow menus and collapsible components with the new component types', () => {
    const overflow = new OverflowMenuBuilder().addGroup({
      label: 'Actions',
      components: [
        new MenuActionItemBuilder({ label: 'Open', custom_id: 'open' }),
        new MenuActionItemBuilder({ label: 'Help', url: 'https://discord.com', style: 3 })
      ]
    });
    const row = new ActionRowBuilder().addComponents(overflow).toJSON();
    const collapsible = new CollapsibleBuilder([
      new CollapsibleItemBuilder({ label: 'Details', expanded: false }).addComponents({ type: ComponentTypes.TEXT_DISPLAY, content: 'More info' })
    ]).toJSON();

    assert.equal(row.components[0].type, ComponentTypes.OVERFLOW_MENU);
    assert.equal(row.components[0].groups[0].components[0].custom_id, 'open');
    assert.equal(row.components[0].groups[0].components[1].url, 'https://discord.com');
    assert.equal(collapsible.type, ComponentTypes.COLLAPSIBLE);
    assert.equal(collapsible.items[0].components[0].content, 'More info');
    assert.equal(MessageFlags.IS_COMPONENTS_V2, 1 << 15);
  });

  test('rejects invalid overflow menu and collapsible data', () => {
    assert.throws(() => new MenuActionItemBuilder({ label: 'Broken' }).toJSON(), /custom ID/);
    assert.throws(() => new OverflowMenuBuilder().toJSON(), /1 to 8 groups/);
    assert.throws(() => new CollapsibleBuilder([{ label: 'Empty', components: [] }]).toJSON(), /at least one component/);
  });
});

describe('RateLimiter', () => {
  test('preserves Discord major resource IDs while normalizing other IDs', () => {
    const limiter = new RateLimiter();
    const key1 = limiter.getRouteKey('/channels/123456789012345678/messages', 'POST');
    const key2 = limiter.getRouteKey('/channels/987654321098765432/messages', 'POST');
    assert.notEqual(key1, key2);
    assert.equal(key1, 'POST:/channels/123456789012345678/messages');
    assert.equal(limiter.getRouteKey('/channels/123456789012345678/messages/987654321098765432', 'GET'), 'GET:/channels/123456789012345678/messages/:id');
  });

  test('maps routes that share a Discord bucket to one major resource bucket', () => {
    const limiter = new RateLimiter();
    const first = limiter.getRouteKey('/channels/123456789012345678/messages', 'GET');
    const second = limiter.getRouteKey('/channels/123456789012345678/messages/987654321098765432', 'GET');
    const mockHeaders = new Headers({
      'x-ratelimit-bucket': 'bucket-a',
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset-after': '2.5'
    });

    limiter.handleHeaders(first, mockHeaders, 200, {});
    limiter.handleHeaders(second, mockHeaders, 200, {});
    assert.equal(limiter.resolveBucketKey(first), limiter.resolveBucketKey(second));
    const bucket = limiter.buckets.get(limiter.resolveBucketKey(first));
    assert.ok(bucket);
    assert.equal(bucket.remaining, 0);
    assert.ok(bucket.resetAt > Date.now());
  });

  test('keeps route limits separate from global limits and supports cancellation while queued', async () => {
    const limiter = new RateLimiter();
    const limitedRoute = limiter.getRouteKey('/channels/123456789012345678/messages', 'GET');
    const otherRoute = limiter.getRouteKey('/users/@me', 'GET');
    limiter.handleHeaders(limitedRoute, new Headers({ 'retry-after': '1' }), 429, { retry_after: 1, global: false });
    assert.equal(limiter.globalResetAt, 0);
    assert.equal(limiter.getStatus().limited, true);

    const controller = new AbortController();
    const bucket = limiter.getBucket(limiter.resolveBucketKey(limitedRoute));
    bucket.remaining = 0;
    bucket.resetAt = Date.now() + 5000;
    const pending = limiter.acquire(limitedRoute, { signal: controller.signal });
    controller.abort(new Error('cancelled'));
    await assert.rejects(pending, /cancelled/);
    await limiter.acquire(otherRoute);
  });
});

describe('Client & RESTClient', () => {
  test('includes Discord documented JSON API error codes with a future-code fallback', () => {
    assert.ok(DISCORD_ERROR_CODES.size > 200);
    assert.equal(getDiscordErrorGuidance(50013)?.includes('role hierarchy'), true);
    assert.equal(getDiscordErrorGuidance(520001), 'The poll has expired.');
    assert.equal(getDiscordErrorGuidance(987654321), null);
  });

  test('instantiates Client without errors', () => {
    const client = new Client();
    assert.ok(client.rest instanceof RESTClient);
    assert.equal(client.user, null);
    assert.equal(client.ws, null);
  });

  test('creates standalone and message based threads through Discord channel routes', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: `thread-${calls.length}`, parent_id: 'channel-1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    };
    try {
      const rest = new RESTClient({ token: 'test-token', apiBase: 'https://discord.test/api/v10' });
      await rest.createThread('channel-1', {
        name: 'Private topic',
        type: 'private',
        autoArchiveDuration: 4320,
        rateLimitPerUser: 30,
        invitable: false,
        reason: 'Support discussion'
      });
      await rest.createThreadFromMessage('channel-1', 'message-1', {
        name: 'Message discussion',
        autoArchiveDuration: 1440
      });
      assert.equal(calls[0].url, 'https://discord.test/api/v10/channels/channel-1/threads');
      assert.equal(calls[0].init.method, 'POST');
      assert.deepEqual(JSON.parse(calls[0].init.body), {
        name: 'Private topic',
        type: 12,
        auto_archive_duration: 4320,
        rate_limit_per_user: 30,
        invitable: false
      });
      assert.equal(calls[0].init.headers['X-Audit-Log-Reason'], 'Support%20discussion');
      assert.equal(calls[1].url, 'https://discord.test/api/v10/channels/channel-1/messages/message-1/threads');
      assert.deepEqual(JSON.parse(calls[1].init.body), {
        name: 'Message discussion',
        auto_archive_duration: 1440
      });
      assert.throws(() => rest.createThread('channel-1', { name: 'Bad type', type: 'forum' }), /public or private/);
      assert.throws(() => rest.createThread('channel-1', { name: 'Bad duration', autoArchiveDuration: 10 }), /auto archive duration/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('adds and removes reactions through encoded Discord message routes', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), method: init.method });
      return new Response(null, { status: 204 });
    };
    try {
      const rest = new RESTClient({ token: 'test-token', apiBase: 'https://discord.test/api/v10' });
      await rest.addMessageReaction('channel-1', 'message-1', '🔥');
      await rest.removeOwnMessageReaction('channel-1', 'message-1', '<:party:123456789012345678>');
      await rest.removeUserMessageReaction('channel-1', 'message-1', 'party:123456789012345678', 'user-1');
      await rest.removeAllMessageReactionsForEmoji('channel-1', 'message-1', '🔥');
      await rest.removeAllMessageReactions('channel-1', 'message-1');
      assert.deepEqual(calls.map(({ url, method }) => [method, new URL(url).pathname]), [
        ['PUT', '/api/v10/channels/channel-1/messages/message-1/reactions/%F0%9F%94%A5/@me'],
        ['DELETE', '/api/v10/channels/channel-1/messages/message-1/reactions/party%3A123456789012345678/@me'],
        ['DELETE', '/api/v10/channels/channel-1/messages/message-1/reactions/party%3A123456789012345678/user-1'],
        ['DELETE', '/api/v10/channels/channel-1/messages/message-1/reactions/%F0%9F%94%A5'],
        ['DELETE', '/api/v10/channels/channel-1/messages/message-1/reactions']
      ]);
      assert.throws(() => rest.removeUserMessageReaction('channel-1', 'message-1', '🔥', ''), /user ID is required/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('gets guild and channel member and role permissions', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ permissions: '12345678901234567890' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    };
    try {
      const rest = new RESTClient({ token: 'test-token', apiBase: 'https://discord.test/api/v10' });
      const results = await Promise.all([
        rest.getGuildMemberPermissions('guild-1', 'user-1'),
        rest.getGuildRolePermissions('guild-1', 'role-1'),
        rest.getChannelMemberPermissions('channel-1', 'user-1', { implicit: false }),
        rest.getChannelRolePermissions('channel-1', 'role-1')
      ]);

      assert.deepEqual(results, Array.from({ length: 4 }, () => ({ permissions: '12345678901234567890' })));
      assert.deepEqual(calls.map(({ url }) => new URL(url).pathname), [
        '/api/v10/guilds/guild-1/permissions/member/user-1',
        '/api/v10/guilds/guild-1/permissions/role/role-1',
        '/api/v10/channels/channel-1/permissions/member/user-1',
        '/api/v10/channels/channel-1/permissions/role/role-1'
      ]);
      assert.equal(new URL(calls[2].url).searchParams.get('implicit'), 'false');
      assert.equal(new URL(calls[3].url).searchParams.get('implicit'), 'true');
      assert.throws(() => rest.getGuildMemberPermissions('', 'user-1'), /IDs are required/);
      assert.throws(() => rest.getChannelRolePermissions('channel-1', ''), /IDs are required/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('modifies guild settings through the encoded guild route', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: 'guild/1', icon: 'icon-hash', banner: 'banner-hash' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    };
    try {
      const rest = new RESTClient({ token: 'test-token', apiBase: 'https://discord.test/api/v10' });
      const updated = await rest.modifyGuild(' guild/1 ', { icon: 'data:image/png;base64,AA==', banner: null }, 'refresh branding');
      assert.deepEqual(updated, { id: 'guild/1', icon: 'icon-hash', banner: 'banner-hash' });
      assert.equal(calls[0].url, 'https://discord.test/api/v10/guilds/guild%2F1');
      assert.equal(calls[0].init.method, 'PATCH');
      assert.deepEqual(JSON.parse(calls[0].init.body), { icon: 'data:image/png;base64,AA==', banner: null });
      assert.equal(calls[0].init.headers['X-Audit-Log-Reason'], 'refresh%20branding');
      assert.throws(() => rest.modifyGuild('', { icon: null }), /server ID is required/i);
      assert.throws(() => rest.modifyGuild('guild-1', []), /changes must be an object/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('adds actionable guidance to permission errors and preserves the raw response', async () => {
    const originalFetch = globalThis.fetch;
    const rawError = { message: 'Missing Permissions', code: 50013, errors: { permissions: 'denied' } };
    globalThis.fetch = async () => new Response(JSON.stringify(rawError), {
      status: 403,
      headers: { 'content-type': 'application/json' }
    });
    try {
      const rest = new RESTClient({ token: 'test-token', apiBase: 'https://discord.test/api/v10' });
      await assert.rejects(rest.getUser('user-1'), (error) => {
        assert.equal(error.name, 'DiscordAPIError');
        assert.match(error.message, /role may be below the target member’s highest role/);
        assert.match(error.message, /Discord’s response: Missing Permissions/);
        assert.equal(error.discordMessage, 'Missing Permissions');
        assert.deepEqual(error.rawError, rawError);
        assert.deepEqual(error.raw, rawError);
        return true;
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('reconnects without duplicate dispatches and removes shard listeners on destroy', async () => {
    const OriginalWebSocket = globalThis.WebSocket;
    const restoreFetch = stubGatewayBotFetch();
    const sockets = [];
    class MockWebSocket {
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;

      constructor(url) {
        this.url = url;
        this.readyState = 0;
        sockets.push(this);
      }

      send() {}

      close(code = 1000, reason = '') {
        this.readyState = MockWebSocket.CLOSED;
        this.onclose?.({ code, reason });
      }

      receive(payload) {
        this.onmessage?.({ data: JSON.stringify(payload) });
      }
    }

    globalThis.WebSocket = MockWebSocket;
    const client = new Client({ token: 'gateway-lifecycle-test' });
    let rawDispatches = 0;
    let messages = 0;
    client.on('gatewayDispatch', () => { rawDispatches += 1; });
    client.on('messageCreate', () => { messages += 1; });

    try {
      await client.login();
      const shard = client.ws;
      const firstSocket = sockets[0];
      shard.scheduleReconnect = () => {};
      firstSocket.close(1006, 'test reconnect');
      shard.connect();

      const activeSocket = sockets[1];
      const dispatch = { op: GatewayOpcodes.DISPATCH, s: 1, t: 'MESSAGE_CREATE', d: { id: 'message-1' } };
      firstSocket.receive(dispatch);
      activeSocket.receive(dispatch);
      assert.equal(rawDispatches, 1);
      assert.equal(messages, 1);

      client.destroy();
      assert.equal(shard.eventNames().length, 0);
      activeSocket.receive({ ...dispatch, s: 2, d: { id: 'message-2' } });
      assert.equal(rawDispatches, 1);
      assert.equal(messages, 1);
    } finally {
      client.destroy();
      globalThis.WebSocket = OriginalWebSocket;
      restoreFetch();
    }
  });

  test('replacing a login disposes the previous Gateway shard', async () => {
    const OriginalWebSocket = globalThis.WebSocket;
    const restoreFetch = stubGatewayBotFetch();
    const sockets = [];
    class MockWebSocket {
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;

      constructor(url) { this.url = url; this.readyState = 0; sockets.push(this); }
      send() {}
      close(code = 1000, reason = '') { this.readyState = MockWebSocket.CLOSED; this.onclose?.({ code, reason }); }
      receive(payload) { this.onmessage?.({ data: JSON.stringify(payload) }); }
    }

    globalThis.WebSocket = MockWebSocket;
    const client = new Client({ token: 'gateway-relogin-test' });
    let messages = 0;
    client.on('messageCreate', () => { messages += 1; });

    try {
      await client.login();
      const oldShard = client.ws;
      const oldSocket = sockets[0];
      await client.login();
      const activeSocket = sockets[1];
      assert.notEqual(client.ws, oldShard);
      assert.equal(oldShard.eventNames().length, 0);

      const dispatch = { op: GatewayOpcodes.DISPATCH, s: 1, t: 'MESSAGE_CREATE', d: { id: 'message-1' } };
      oldSocket.receive(dispatch);
      activeSocket.receive(dispatch);
      assert.equal(messages, 1);
    } finally {
      client.destroy();
      globalThis.WebSocket = OriginalWebSocket;
      restoreFetch();
    }
  });

  test('allows only one interaction response attempt, including concurrent calls', async () => {
    const originalFetch = globalThis.fetch;
    let releaseFetch;
    let calls = 0;
    const fetchGate = new Promise((resolve) => { releaseFetch = resolve; });
    globalThis.fetch = async () => {
      calls += 1;
      await fetchGate;
      return new Response(null, { status: 204 });
    };

    const rest = new RESTClient({ apiBase: 'https://discord.ack-test/api/v10' });
    try {
      const firstResponse = rest.createInteractionResponse('interaction-1', 'test-token', { type: 4, data: { content: 'first' } });
      assert.throws(
        () => rest.deferInteractionReply('interaction-1', 'test-token'),
        (error) => error instanceof InteractionAlreadyAcknowledgedError && error.code === 'INTERACTION_ALREADY_ACKNOWLEDGED'
      );
      releaseFetch();
      await firstResponse;
      assert.equal(calls, 1);
    } finally {
      releaseFetch();
      globalThis.fetch = originalFetch;
    }
  });

  test('does not retry an interaction acknowledgement after a network error', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      throw new Error('connection lost');
    };

    const rest = new RESTClient({ apiBase: 'https://discord.ack-network-test/api/v10' });
    try {
      await assert.rejects(rest.createInteractionResponse('interaction-2', 'test-token', { type: 4, data: { content: 'once' } }), /connection lost/);
      assert.throws(
        () => rest.createInteractionResponse('interaction-2', 'test-token', { type: 4, data: { content: 'retry' } }),
        InteractionAlreadyAcknowledgedError
      );
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('returns a rate limit error without retrying an interaction acknowledgement', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ retry_after: 30 }), {
        status: 429,
        headers: { 'content-type': 'application/json' }
      });
    };

    const rest = new RESTClient({ apiBase: 'https://discord.ack-rate-limit-test/api/v10' });
    try {
      await assert.rejects(
        rest.createInteractionResponse('interaction-3', 'test-token', { type: 4, data: { content: 'once' } }),
        (error) => error.status === 429
      );
      assert.equal(calls, 1);
      assert.throws(
        () => rest.createInteractionResponse('interaction-3', 'test-token', { type: 4, data: { content: 'retry' } }),
        InteractionAlreadyAcknowledgedError
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('uses application emoji routes for app-owned emoji mgmt', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: '456', name: 'wave', items: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    };
    try {
      const rest = new RESTClient({ token: 'test-token', apiBase: 'https://discord.test/api/v10' });
      await rest.getApplicationEmojis('123');
      await rest.createApplicationEmoji('123', { name: 'wave', image: 'data:image/png;base64,AA==' });
      await rest.deleteApplicationEmoji('123', '456');
      assert.match(calls[0].url, /\/applications\/123\/emojis$/);
      assert.equal(calls[1].init.method, 'POST');
      assert.deepEqual(JSON.parse(calls[1].init.body), { name: 'wave', image: 'data:image/png;base64,AA==' });
      assert.match(calls[2].url, /\/applications\/123\/emojis\/456$/);
      assert.equal(calls[2].init.method, 'DELETE');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('InteractionSecurity (Ed25519 Webhook Verification)', () => {
  test('validates authentic Discord interaction signature and rejects tampered ones', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
    const timestamp = Date.now().toString();
    const rawBody = JSON.stringify({ type: 1 });

    const signature = InteractionSecurity.signInteraction(privateKey, timestamp, rawBody);

    const valid = InteractionSecurity.verifyInteraction({
      publicKey: rawPub,
      signature,
      timestamp,
      rawBody
    });
    assert.equal(valid, true);

    const tamperedBody = InteractionSecurity.verifyInteraction({
      publicKey: rawPub,
      signature,
      timestamp,
      rawBody: JSON.stringify({ type: 2 })
    });
    assert.equal(tamperedBody, false);

    const tamperedSig = InteractionSecurity.verifyInteraction({
      publicKey: rawPub,
      signature: '0'.repeat(128),
      timestamp,
      rawBody
    });
    assert.equal(tamperedSig, false);
  });
});

describe('Client presence updates', () => {
  test('partial updates preserve the existing online status and activity fields', () => {
    const client = new Client();
    let sentPresence;
    client.ws = { updatePresence: (presence) => { sentPresence = presence; } };

    client.setPresence({ status: 'dnd', activities: [{ name: 'Working', type: 0 }] });
    client.setPresence({ activities: [{ name: 'Custom Status', type: 4, state: 'Hello', emoji: { name: 'sparkles', id: '123456789012345678' } }] });

    assert.equal(sentPresence.status, 'dnd');
    assert.deepEqual(sentPresence.activities, [{ name: 'Custom Status', type: 4, state: 'Hello', emoji: { name: 'sparkles', id: '123456789012345678' } }]);
    assert.equal(client.presence.status, 'dnd');
  });
});

describe('Collectors & Await Helpers', () => {
  test('InteractionCollector collects matching interaction and fires filterFailed', async () => {
    const client = new Client();
    const collector = client.createInteractionCollector(
      (interaction) => interaction.data?.custom_id === 'yes_button',
      { timeout: 500, max: 2 }
    );

    const collected = [];
    const failed = [];
    collector.on('collect', (i) => collected.push(i));
    collector.on('filterFailed', (i) => failed.push(i));

    client.emit('interactionCreate', { id: '1', data: { custom_id: 'no_button' } });
    client.emit('interactionCreate', { id: '2', data: { custom_id: 'yes_button' } });

    assert.equal(failed.length, 1);
    assert.equal(failed[0].id, '1');
    assert.equal(collected.length, 1);
    assert.equal(collected[0].id, '2');

    collector.stop('test');
    assert.equal(collector.ended, true);
  });

  test('awaitInteraction resolves matching interaction or times out', async () => {
    const client = new Client();
    const failed = [];
    const promise = client.awaitInteraction(
      (interaction) => interaction.data?.custom_id === 'target',
      { timeout: 100, onFilterFailed: (i) => failed.push(i) }
    );

    client.emit('interactionCreate', { id: 'bad', data: { custom_id: 'wrong' } });
    client.emit('interactionCreate', { id: 'good', data: { custom_id: 'target' } });

    const result = await promise;
    assert.equal(result?.id, 'good');
    assert.equal(failed.length, 1);
    assert.equal(failed[0].id, 'bad');
  });
});
