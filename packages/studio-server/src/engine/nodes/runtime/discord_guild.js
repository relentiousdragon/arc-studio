import { evaluateDataNode } from './data.js';
import { ChannelFlags, CDN } from 'chezcord';

const GUILD_NODE_TYPES = new Set([
  'action_fetch_user', 'action_fetch_guild', 'action_fetch_member',
  'action_get_guild_member_permissions', 'action_get_guild_role_permissions',
  'action_get_channel_member_permissions', 'action_get_channel_role_permissions',
  'action_fetch_channel', 'action_fetch_role', 'action_fetch_channel_messages', 'action_fetch_message',
  'action_create_thread', 'action_start_thread_from_message',
  'action_create_channel', 'action_edit_channel', 'action_delete_channel',
  'action_create_role', 'action_member_role', 'action_moderate_member',
  'action_set_nickname', 'action_modify_server_profile', 'action_modify_guild_appearance', 'action_manage_guild_security',
  'action_voice_channel_status', 'action_voice_state'
]);
//
export function isDiscordGuildNodeType(type) {
  return GUILD_NODE_TYPES.has(type);
}

function resolveChannelOverwrites(node, resolveInput) {
  let overwrites = resolveInput('permission_overwrites', node.data?.permission_overwrites || []);
  if (!overwrites?.length && Number(node.data?.overwriteCount) > 0) {
    const targetInputs = Object.fromEntries(Object.keys(node.data || {}).filter((key) => /^target_id_\d+$/.test(key)).map((key) => [key, resolveInput(key, node.data[key])]));
    overwrites = evaluateDataNode('data_permission_overwrites', targetInputs, node.data).overwrites;
  }
  if (!overwrites?.length) return null;
  if (typeof overwrites === 'string') {
    try { overwrites = JSON.parse(overwrites); } catch { throw new Error('Permission overwrites must be an array.'); }
  }
  if (!Array.isArray(overwrites) || overwrites.length > 100) throw new Error('Permission overwrites must be an array with at most 100 entries.');
  return overwrites;
}

async function resolveImageInputToDataUri(input, resolveFiles) {
  if (!input) return null;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^data:image\/[^;]+;base64,/i.test(trimmed)) return trimmed;
    if (/^https?:\/\//i.test(trimmed)) {
      const response = await fetch(trimmed, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`Could not fetch image from ${trimmed} (status ${response.status})`);
      const contentType = response.headers.get('content-type') || 'image/png';
      const arrayBuffer = await response.arrayBuffer();
      return `data:${contentType};base64,${Buffer.from(arrayBuffer).toString('base64')}`;
    }
  }
  if (typeof resolveFiles === 'function') {
    const fileReference = typeof input === 'string' ? [{ id: input.trim() }] : input;
    const files = await resolveFiles(fileReference);
    const first = Array.isArray(files) ? files[0] : files;
    if (first?.data) {
      if (/^data:image\/[^;]+;base64,/i.test(first.data)) return first.data;
      return `data:${first.contentType || 'image/png'};base64,${first.data}`;
    }
  }
  return String(input);
}

export async function executeDiscordGuildNode(node, {
  resolveInput,
  isInputConnected = () => false,
  rest,
  client,
  setOutput,
  log,
  resolveFiles
}) {
  if (!isDiscordGuildNodeType(node?.type)) return false;
  if (node.type === 'action_fetch_user') {
          const userId = String(resolveInput('user_id', node.data?.user_id || '')).trim();
          if (!userId) throw new TypeError('Get User Info needs a User ID.');
          if (typeof rest?.getUser !== 'function') throw new Error('Get User Info requires a connected Discord REST client.');
          const user = await rest.getUser(userId);
          if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('Discord did not return a valid user object.');
          for (const [pinId, value] of Object.entries({
            user, user_id_out: user.id || userId, username: user.username || '', global_name: user.global_name || '',
            discriminator: user.discriminator || '', avatar: user.avatar || '',
            avatar_url: CDN.avatar(user.id || userId, user.avatar),
            banner: user.banner || '',
            banner_url: user.banner ? CDN.banner(user.id || userId, user.banner) : '',
            bot: Boolean(user.bot), public_flags: Number(user.public_flags) || 0
          })) setOutput(pinId, value);
          log(`[Get User Info] Fetched user ${user.id || userId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_fetch_guild') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          if (!guildId) throw new TypeError('Get Server Info needs a Server ID.');
          if (typeof rest?.getGuild !== 'function') throw new Error('Get Server Info requires a connected Discord REST client.');
          const guild = await rest.getGuild(guildId, { withCounts: true });
          if (!guild || typeof guild !== 'object' || Array.isArray(guild)) throw new Error('Discord did not return a valid server object.');
          for (const [pinId, value] of Object.entries({
            guild, guild_id_out: guild.id || guildId, name: guild.name || '', owner_id: guild.owner_id || '',
            description: guild.description || '', icon: guild.icon || '',
            member_count: Number(guild.approximate_member_count ?? guild.member_count) || 0,
            features: Array.isArray(guild.features) ? guild.features : [], preferred_locale: guild.preferred_locale || '',
            verification_level: Number(guild.verification_level) || 0
          })) setOutput(pinId, value);
          log(`[Get Server Info] Fetched server ${guild.id || guildId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_fetch_member') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const userId = String(resolveInput('user_id', node.data?.user_id || '')).trim();
          if (!guildId || !userId) throw new TypeError('Get Server Member needs a Server ID and User ID.');
          if (typeof rest?.getGuildMember !== 'function') throw new Error('Get Server Member requires a connected Discord REST client.');
          const member = await rest.getGuildMember(guildId, userId);
          if (!member || typeof member !== 'object' || Array.isArray(member)) throw new Error('Discord did not return a valid member object.');
          const user = member.user && typeof member.user === 'object' ? member.user : {};
          const userAvatar = member.avatar || user.avatar || '';
          for (const [pinId, value] of Object.entries({
            member, user, user_id_out: user.id || userId, username: user.username || '', nickname: member.nick || user.global_name || '',
            roles: Array.isArray(member.roles) ? member.roles : [],
            avatar: userAvatar,
            avatar_url: CDN.avatar(user.id || userId, userAvatar),
            joined_at: member.joined_at || '',
            premium_since: member.premium_since || '', deaf: Boolean(member.deaf), mute: Boolean(member.mute), pending: Boolean(member.pending)
          })) setOutput(pinId, value);
          log(`[Get Server Member] Fetched member ${user.id || userId} in server ${guildId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_get_guild_member_permissions') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')
            || options.eventPayload?.guild_id
            || options.eventPayload?.message?.guild_id
            || options.eventPayload?.channel?.guild_id
            || '').trim();
          const userId = String(resolveInput('user_id', node.data?.user_id || '')
            || options.eventPayload?.member?.user?.id
            || options.eventPayload?.user?.id
            || options.eventPayload?.author?.id
            || '').trim();
          if (!guildId || !userId) throw new TypeError('Get Guild Member Permissions needs a Server ID and User ID.');
          if (typeof rest?.getGuildMemberPermissions !== 'function') throw new Error('Get Guild Member Permissions requires a connected Discord REST client.');
          const result = await rest.getGuildMemberPermissions(guildId, userId);
          if (!result || typeof result.permissions !== 'string') throw new Error('Discord did not return a valid permissions bitfield.');
          setOutput('permissions', result.permissions);
          log(`[Get Guild Member Permissions] Fetched permissions for member ${userId} in server ${guildId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_get_guild_role_permissions') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const roleId = String(resolveInput('role_id', node.data?.role_id || '')).trim();
          if (!guildId || !roleId) throw new TypeError('Get Guild Role Permissions needs a Server ID and Role ID.');
          if (typeof rest?.getGuildRolePermissions !== 'function') throw new Error('Get Guild Role Permissions requires a connected Discord REST client.');
          const result = await rest.getGuildRolePermissions(guildId, roleId);
          if (!result || typeof result.permissions !== 'string') throw new Error('Discord did not return a valid permissions bitfield.');
          setOutput('permissions', result.permissions);
          log(`[Get Guild Role Permissions] Fetched permissions for role ${roleId} in server ${guildId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_get_channel_member_permissions') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const userId = String(resolveInput('user_id', node.data?.user_id || '')).trim();
          const implicit = Boolean(resolveInput('implicit', node.data?.implicit ?? true));
          if (!channelId || !userId) throw new TypeError('Get Channel Member Permissions needs a Channel ID and User ID.');
          if (typeof rest?.getChannelMemberPermissions !== 'function') throw new Error('Get Channel Member Permissions requires a connected Discord REST client.');
          const result = await rest.getChannelMemberPermissions(channelId, userId, { implicit });
          if (!result || typeof result.permissions !== 'string') throw new Error('Discord did not return a valid permissions bitfield.');
          setOutput('permissions', result.permissions);
          log(`[Get Channel Member Permissions] Fetched permissions for member ${userId} in channel ${channelId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_get_channel_role_permissions') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const roleId = String(resolveInput('role_id', node.data?.role_id || '')).trim();
          const implicit = Boolean(resolveInput('implicit', node.data?.implicit ?? true));
          if (!channelId || !roleId) throw new TypeError('Get Channel Role Permissions needs a Channel ID and Role ID.');
          if (typeof rest?.getChannelRolePermissions !== 'function') throw new Error('Get Channel Role Permissions requires a connected Discord REST client.');
          const result = await rest.getChannelRolePermissions(channelId, roleId, { implicit });
          if (!result || typeof result.permissions !== 'string') throw new Error('Discord did not return a valid permissions bitfield.');
          setOutput('permissions', result.permissions);
          log(`[Get Channel Role Permissions] Fetched permissions for role ${roleId} in channel ${channelId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_fetch_channel') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          if (!channelId) throw new TypeError('Get Channel Info needs a Channel ID.');
          if (typeof rest?.getChannel !== 'function') throw new Error('Get Channel Info requires a connected Discord REST client.');
          const channel = await rest.getChannel(channelId);
          if (!channel || typeof channel !== 'object' || Array.isArray(channel)) throw new Error('Discord did not return a valid channel object.');
          const permissionOverwrites = Array.isArray(channel.permission_overwrites) ? channel.permission_overwrites : [];
          const threadMeta = channel.thread_metadata || {};
          for (const [pinId, value] of Object.entries({
            channel, channel_id_out: channel.id || channelId, channel_id: channel.id || channelId, name: channel.name || '', type: Number(channel.type) || 0,
            guild_id: channel.guild_id || '', parent_id: channel.parent_id || '', category_id: channel.parent_id || '', position: Number(channel.position) || 0,
            permission_overwrites: permissionOverwrites, overwrite_count: permissionOverwrites.length,
            topic: channel.topic || '', nsfw: Boolean(channel.nsfw), last_message_id: channel.last_message_id || '',
            flags: Number(channel.flags) || 0,
            rate_limit_per_user: Number(channel.rate_limit_per_user) || 0,
            bitrate: Number(channel.bitrate) || 64000,
            user_limit: Number(channel.user_limit) || 0,
            rtc_region: channel.rtc_region || '',
            video_quality_mode: Number(channel.video_quality_mode) || 1,
            default_auto_archive_duration: Number(channel.default_auto_archive_duration) || 1440,
            default_thread_rate_limit_per_user: Number(channel.default_thread_rate_limit_per_user) || 0,
            available_tags: Array.isArray(channel.available_tags) ? channel.available_tags : [],
            archived: Boolean(threadMeta.archived),
            locked: Boolean(threadMeta.locked),
            invitable: threadMeta.invitable !== false,
            auto_archive_duration: Number(threadMeta.auto_archive_duration) || 1440,
            message_count: Number(channel.message_count) || 0,
            member_count: Number(channel.member_count) || 0,
            obfuscated: ((Number(channel.flags) || 0) & ChannelFlags.CHANNEL_OBFUSCATED) !== 0
          })) setOutput(pinId, value);
          log(`[Get Channel Info] Fetched channel ${channel.id || channelId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_fetch_role') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const roleId = String(resolveInput('role_id', node.data?.role_id || '')).trim();
          if (!guildId || !roleId) throw new TypeError('Get Role Info needs a Server ID and Role ID.');
          if (typeof rest?.getGuildRole !== 'function') throw new Error('Get Role Info requires a connected Discord REST client.');
          const role = await rest.getGuildRole(guildId, roleId);
          if (!role || typeof role !== 'object' || Array.isArray(role)) throw new Error('Discord did not return a valid role object.');
          const color = Number(role.color) || 0;
          for (const [pinId, value] of Object.entries({
            role, role_id_out: role.id || roleId, name: role.name || '', color,
            color_hex: `#${color.toString(16).padStart(6, '0')}`,
            hoist: Boolean(role.hoist), mentionable: Boolean(role.mentionable), managed: Boolean(role.managed),
            position: Number(role.position) || 0, permissions: String(role.permissions || '0'),
            icon: role.icon || '', unicode_emoji: role.unicode_emoji || '', flags: Number(role.flags) || 0,
            tags: role.tags && typeof role.tags === 'object' && !Array.isArray(role.tags) ? role.tags : {}
          })) setOutput(pinId, value);
          log(`[Get Role Info] Fetched role ${role.id || roleId} in server ${guildId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_fetch_channel_messages') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const limit = Number(resolveInput('limit', node.data?.limit ?? 50));
          const before = String(resolveInput('before', node.data?.before || '')).trim();
          const after = String(resolveInput('after', node.data?.after || '')).trim();
          const around = String(resolveInput('around', node.data?.around || '')).trim();
          if (!channelId) throw new TypeError('Get Channel Messages needs a Channel ID.');
          if (typeof rest?.getChannelMessages !== 'function') throw new Error('Get Channel Messages requires a connected Discord REST client.');
          const messages = await rest.getChannelMessages(channelId, { limit, before, after, around });
          if (!Array.isArray(messages)) throw new Error('Discord did not return a valid message list.');
          setOutput('messages', messages);
          setOutput('count', messages.length);
          setOutput('first_message', messages[0] || null);
          setOutput('last_message', messages.at(-1) || null);
          log(`[Get Channel Messages] Fetched ${messages.length} message${messages.length === 1 ? '' : 's'} from ${channelId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_fetch_message') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const messageId = String(resolveInput('message_id', node.data?.message_id || '')).trim();
          if (!channelId || !messageId) throw new TypeError('Get Message needs a Channel ID and Message ID.');
          if (typeof rest?.getMessage !== 'function') throw new Error('Get Message requires a connected Discord REST client.');
          const message = await rest.getMessage(channelId, messageId);
          if (!message || typeof message !== 'object' || Array.isArray(message)) throw new Error('Discord did not return a valid message object.');
          for (const [pinId, value] of Object.entries({
            message, message_id_out: message.id || messageId, channel_id_out: message.channel_id || channelId,
            content: message.content || '', author_id: message.author?.id || '', timestamp: message.timestamp || '',
            edited_timestamp: message.edited_timestamp || '', attachments: message.attachments || [], embeds: message.embeds || [],
            components: message.components || [], pinned: Boolean(message.pinned)
          })) setOutput(pinId, value);
          log(`[Get Message] Fetched message ${message.id || messageId} from ${channelId}.`);
          setOutput('success', true);
          return true;
  } else if (node.type === 'action_create_thread') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const messageId = String(resolveInput('message_id', node.data?.message_id || '')).trim();
          const messageIdConnected = Boolean(isInputConnected('message_id'));
          const name = String(resolveInput('name', node.data?.name || '')).trim();
          const rawThreadType = resolveInput('thread_type', node.data?.thread_type ?? 11);
          const threadTypeNumber = Number(rawThreadType);
          const threadType = [11, 12].includes(threadTypeNumber)
            ? (threadTypeNumber === 12 ? 'private' : 'public')
            : String(rawThreadType || '').trim().toLowerCase();
          const autoArchiveDuration = Number(resolveInput('auto_archive_duration', node.data?.auto_archive_duration ?? 1440));
          const rateLimitPerUser = resolveInput('rate_limit_per_user', node.data?.rate_limit_per_user ?? 0);
          const invitable = Boolean(resolveInput('invitable', node.data?.invitable ?? true));
          if (!channelId || !name) throw new Error('Create Thread needs a parent channel ID and thread name.');
          const reason = resolveInput('reason', node.data?.reason || '');
          let result;
          let resultThreadType = threadType;
          if (messageIdConnected || messageId) {
            if (!messageId) throw new Error('Create Thread from Message needs a message ID.');
            if (typeof rest?.createThreadFromMessage !== 'function') throw new Error('Create Thread from Message requires a connected Discord REST client.');
            result = await rest.createThreadFromMessage(channelId, messageId, { name, autoArchiveDuration, rateLimitPerUser, reason });
            resultThreadType = 'public';
          } else {
            if (!['public', 'private'].includes(threadType)) throw new Error('Create Thread type must be public (11) or private (12).');
            if (typeof rest?.createThread !== 'function') throw new Error('Create Thread requires a connected Discord REST client.');
            result = await rest.createThread(channelId, {
              name, type: threadType, autoArchiveDuration, rateLimitPerUser, invitable, reason
            });
          }
          setOutput('thread_id', result?.id || '');
          setOutput('parent_channel_id', result?.parent_id || channelId);
          log(`[Create Thread] Created ${resultThreadType} thread ${result?.id || name} in channel ${channelId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_start_thread_from_message') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const messageId = String(resolveInput('message_id', node.data?.message_id || '')).trim();
          const name = String(resolveInput('name', node.data?.name || '')).trim();
          const autoArchiveDuration = Number(resolveInput('auto_archive_duration', node.data?.auto_archive_duration ?? 1440));
          const rateLimitPerUser = resolveInput('rate_limit_per_user', node.data?.rate_limit_per_user ?? 0);
          if (!channelId || !messageId || !name) throw new Error('Start Thread from Message needs a parent channel ID, message ID, and thread name.');
          if (typeof rest?.createThreadFromMessage !== 'function') throw new Error('Start Thread from Message requires a connected Discord REST client.');
          const result = await rest.createThreadFromMessage(channelId, messageId, {
            name, autoArchiveDuration, rateLimitPerUser,
            reason: resolveInput('reason', node.data?.reason || '')
          });
          setOutput('thread_id', result?.id || '');
          setOutput('parent_channel_id', result?.parent_id || channelId);
          log(`[Start Thread from Message] Created thread ${result?.id || name} from message ${messageId}.`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_create_channel') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const name = String(resolveInput('name', node.data?.name || '')).trim().slice(0, 100);
          const CHANNEL_TYPES = {
            text: 0, voice: 2, category: 4, announcement: 5, news: 5, stage: 13, forum: 15, media: 16
          };
          const CREATE_CHANNEL_TYPE_IDS = [0, 2, 4, 5, 13, 15, 16];
          const rawChannelType = resolveInput('channel_type', node.data?.channel_type ?? 0);
          const channelTypeText = typeof rawChannelType === 'number' ? String(rawChannelType) : String(rawChannelType || '').trim().toLowerCase();
          const legacyChannelType = CHANNEL_TYPES[channelTypeText];
          const directChannelType = /^\d+$/.test(channelTypeText) ? Number(channelTypeText) : undefined;
          let channelTypeId = legacyChannelType ?? directChannelType;
          if (channelTypeId === undefined && String(rawChannelType ?? '').trim() === '') channelTypeId = 0;
          if (!CREATE_CHANNEL_TYPE_IDS.includes(channelTypeId)) throw new Error('Create Channel type must be a valid Discord channel type (0 text, 2 voice, 4 category, 5 announcement, 13 stage, 15 forum, 16 media).');
          const body = { name, type: channelTypeId };
          const categoryId = String(resolveInput('category_id', (node.data?.category_id ?? node.data?.parent_id) || '')).trim();
          const overwrites = resolveChannelOverwrites(node, resolveInput);
          const topic = String(resolveInput('topic', node.data?.topic || '')).slice(0, [15, 16].includes(channelTypeId) ? 4096 : 1024);
          if (categoryId) body.parent_id = categoryId;
          if (overwrites) body.permission_overwrites = overwrites;
          if (topic && [0, 5, 15, 16].includes(channelTypeId)) body.topic = topic;
          // Fields only apply to the channel types Discord creates them on.
          const setCreateField = (id, transform = (value) => value, allowedTypes) => {
            const connected = Boolean(isInputConnected(id));
            if (!Object.prototype.hasOwnProperty.call(node.data || {}, id) && !connected) return;
            if (Array.isArray(allowedTypes) && !allowedTypes.includes(channelTypeId)) return;
            const value = resolveInput(id, node.data?.[id]);
            if (!connected && (value == null || value === '')) return;
            const result = transform(value);
            if (result !== undefined) body[id] = result;
          };
          setCreateField('rate_limit_per_user', (value) => Math.max(0, Math.min(21600, Math.trunc(Number(value) || 0))), [0, 2, 13, 15, 16]);
          setCreateField('bitrate', (value) => Math.max(8000, Math.min(384000, Math.trunc(Number(value) || 8000))), [2, 13]);
          setCreateField('user_limit', (value) => Math.max(0, Math.min(10000, Math.trunc(Number(value) || 0))), [2, 13]);
          setCreateField('position', (value) => Math.max(0, Math.trunc(Number(value) || 0)));
          setCreateField('default_auto_archive_duration', (value) => [60, 1440, 4320, 10080].includes(Number(value)) ? Number(value) : 1440, [0, 5, 15, 16]);
          setCreateField('default_thread_rate_limit_per_user', (value) => Math.max(0, Math.min(21600, Math.trunc(Number(value) || 0))), [15, 16]);
          setCreateField('available_tags', (value) => {
            let tags = value;
            if (typeof tags === 'string') {
              try { tags = JSON.parse(tags); } catch { throw new Error('Forum tags must be an array of tag objects.'); }
            }
            if (!Array.isArray(tags) || tags.length > 20) throw new Error('Forum tags must be an array with at most 20 entries.');
            return tags;
          }, [15, 16]);
          setCreateField('nsfw', (value) => Boolean(value), [0, 2, 5, 13, 15, 16]);
          setCreateField('rtc_region', (value) => value === '' ? null : String(value).slice(0, 100), [2, 13]);
          setCreateField('video_quality_mode', (value) => Number(value) === 2 ? 2 : 1, [2, 13]);
          setCreateField('flags', (value) => {
            const flagBits = Math.trunc(Number(value) || 0);
            if (!Number.isFinite(Number(value)) || flagBits < 0) throw new Error('Channel flags must be a non negative bitfield number.');
            return flagBits;
          }, [0, 2, 5, 15, 16]);
          if (!guildId || !name) throw new Error('Create Channel needs a server ID and channel name.');
          const result = await rest.createGuildChannel(guildId, body, resolveInput('reason', node.data?.reason || ''));
          setOutput('channel', result || {});
          setOutput('channel_id', result?.id || '');
          setOutput('channel_id_out', result?.id || '');
          log(`[Create Channel] Created #${name}${result?.id ? ` (${result.id})` : ''}`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_edit_channel') {
          const threadId = String(resolveInput('thread_id', node.data?.thread_id || '')).trim();
          const threadIdConnected = Boolean(isInputConnected('thread_id'));
          if (threadIdConnected && !threadId) throw new Error('Edit Thread needs a thread ID.');
          const channelId = threadId || String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const body = {};
          const name = String(resolveInput('name', node.data?.name || '')).trim();
          const topic = String(resolveInput('topic', node.data?.topic || ''));
          const parentId = String(resolveInput('parent_id', (node.data?.parent_id ?? node.data?.category_id) || '')).trim();
          if (name) body.name = name.slice(0, 100);
          if (threadId) {
            const setThreadField = (key, transform = (value) => value, { skipEmpty = false } = {}) => {
              const connected = Boolean(isInputConnected(key));
              if (!Object.prototype.hasOwnProperty.call(node.data || {}, key) && !connected) return;
              const value = resolveInput(key, node.data?.[key]);
              if (skipEmpty && !connected && (value == null || value === '')) return;
              body[key] = transform(value);
            };
            setThreadField('rate_limit_per_user', (value) => Math.max(0, Math.min(21600, Math.trunc(Number(value) || 0))), { skipEmpty: true });
            setThreadField('archived', Boolean, { skipEmpty: true });
            setThreadField('locked', Boolean, { skipEmpty: true });
            setThreadField('invitable', Boolean, { skipEmpty: true });
            setThreadField('auto_archive_duration', (value) => {
              const duration = Number(value);
              if (![60, 1440, 4320, 10080].includes(duration)) throw new Error('Thread auto archive duration must be 60, 1440, 4320, or 10080 minutes.');
              return duration;
            }, { skipEmpty: true });
          } else {
            if (topic) body.topic = topic.slice(0, 1024);
            if (parentId) body.parent_id = parentId;
            const overwrites = resolveChannelOverwrites(node, resolveInput);
            if (overwrites) body.permission_overwrites = overwrites;
          }
          if (!threadId) {
            const setOptionalChannelField = (key, transform = (value) => value, { skipEmpty = false } = {}) => {
              const connection = isInputConnected(key);
              if (!Object.prototype.hasOwnProperty.call(node.data || {}, key) && !connection) return;
              const value = resolveInput(key, node.data?.[key]);
              if (skipEmpty && !connection && (value == null || value === '')) return;
              body[key] = transform(value);
            };
            setOptionalChannelField('rate_limit_per_user', (value) => Math.max(0, Math.min(21600, Math.trunc(Number(value) || 0))), { skipEmpty: true });
            setOptionalChannelField('nsfw', Boolean);
            setOptionalChannelField('bitrate', (value) => Math.max(8000, Math.min(384000, Math.trunc(Number(value) || 8000))), { skipEmpty: true });
            setOptionalChannelField('user_limit', (value) => Math.max(0, Math.min(10000, Math.trunc(Number(value) || 0))), { skipEmpty: true });
            setOptionalChannelField('rtc_region', (value) => value === '' ? null : String(value).slice(0, 100));
            setOptionalChannelField('video_quality_mode', (value) => Number(value) === 2 ? 2 : 1, { skipEmpty: true });
            setOptionalChannelField('default_auto_archive_duration', (value) => [60, 1440, 4320, 10080].includes(Number(value)) ? Number(value) : 1440, { skipEmpty: true });
            setOptionalChannelField('position', (value) => Math.max(0, Math.trunc(Number(value) || 0)), { skipEmpty: true });
            setOptionalChannelField('flags', (value) => Math.trunc(Number(value) || 0), { skipEmpty: true });
            setOptionalChannelField('default_thread_rate_limit_per_user', (value) => Math.max(0, Math.min(21600, Math.trunc(Number(value) || 0))), { skipEmpty: true });
            setOptionalChannelField('available_tags', (value) => {
              let tags = value;
              if (typeof tags === 'string') { try { tags = JSON.parse(tags); } catch {} }
              return Array.isArray(tags) ? tags : [];
            }, { skipEmpty: true });
          }
          if (!channelId) throw new Error('Edit Channel needs a channel ID.');
          if (!Object.keys(body).length) throw new Error('Connect or enter at least one channel field to change.');
          const result = await rest.modifyChannel(channelId, body, resolveInput('reason', node.data?.reason || ''));
          setOutput('channel', result || {});
          setOutput('channel_id_out', result?.id || channelId);
          setOutput('channel_id', result?.id || channelId);
          log(`[Edit Channel] Updated channel ${channelId}`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_delete_channel') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          if (!channelId) throw new Error('Delete Channel needs a channel ID.');
          await rest.deleteChannel(channelId, resolveInput('reason', node.data?.reason || ''));
          setOutput('deleted_channel_id', channelId);
          log(`[Delete Channel] Deleted channel ${channelId}`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_create_role') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const name = String(resolveInput('name', node.data?.name || 'new role')).trim().slice(0, 100);
          const color = Math.max(0, Math.min(0xffffff, Math.trunc(Number(resolveInput('color', node.data?.color || 0)) || 0)));
          const permissions = String(resolveInput('permissions', node.data?.permissions || '0')).trim();
          if (!/^\d{1,20}$/.test(permissions)) throw new Error('Role permissions must be a decimal permission bitfield string.');
          const hoist = Boolean(resolveInput('hoist', node.data?.hoist || false));
          const mentionable = Boolean(resolveInput('mentionable', node.data?.mentionable || false));
          if (!guildId || !name) throw new Error('Create Role needs a server ID and role name.');
          const role = await rest.createGuildRole(guildId, { name, color, permissions, hoist, mentionable }, resolveInput('reason', node.data?.reason || ''));
          setOutput('role_id', role?.id || '');
          log(`[Create Role] Created ${name}${role?.id ? ` (${role.id})` : ''}`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_member_role') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const userId = String(resolveInput('user_id', node.data?.user_id || '')).trim();
          const roleId = String(resolveInput('role_id', node.data?.role_id || '')).trim();
          const operation = String(resolveInput('operation', node.data?.operation || 'add')).toLowerCase();
          const reason = resolveInput('reason', node.data?.reason || '');
          if (!guildId || !userId || !roleId) throw new Error('Set Member Role needs server, user, and role IDs.');
          if (operation === 'remove') await rest.removeGuildMemberRole(guildId, userId, roleId, reason);
          else await rest.addGuildMemberRole(guildId, userId, roleId, reason);
          log(`[Member Role] ${operation === 'remove' ? 'Removed' : 'Added'} role ${roleId} for ${userId}`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_moderate_member') {
          let success = false;
          let errorMessage = '';
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const userId = String(resolveInput('user_id', node.data?.user_id || '')).trim();
          const operation = String(resolveInput('operation', node.data?.operation || 'timeout')).trim().toLowerCase();
          const reason = String(resolveInput('reason', node.data?.reason || '')).trim().slice(0, 512);
          try {
            if (!guildId || !/^\d{15,22}$/.test(userId)) throw new TypeError('Choose a server and a valid member ID.');
            if (operation === 'timeout') {
              const durationMinutes = Math.trunc(Number(resolveInput('duration_minutes', node.data?.duration_minutes ?? 10)));
              if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 40320) throw new RangeError('Timeout duration must be from 1 minute to 28 days.');
              const disabledUntil = new Date(Date.now() + durationMinutes * 60_000).toISOString();
              await rest.modifyGuildMember(guildId, userId, { communication_disabled_until: disabledUntil }, reason);
            } else if (operation === 'kick') {
              await rest.removeGuildMember(guildId, userId, reason);
            } else if (operation === 'ban') {
              const deleteMessageSeconds = Math.trunc(Number(resolveInput('delete_message_seconds', node.data?.delete_message_seconds ?? 0)));
              if (!Number.isInteger(deleteMessageSeconds) || deleteMessageSeconds < 0 || deleteMessageSeconds > 604800) throw new RangeError('Ban message deletion must be from 0 seconds to 7 days.');
              await rest.banGuildMember(guildId, userId, { deleteMessageSeconds }, reason);
            } else if (operation === 'unban') {
              await rest.unbanGuildMember(guildId, userId, reason);
            } else {
              throw new TypeError('Choose timeout, kick, ban, or unban.');
            }
            success = true;
          } catch (error) {
            errorMessage = String(error?.message || 'Discord rejected the moderation request.').slice(0, 500);
          }
          setOutput('success', success);
          setOutput('error', errorMessage);
          log(success
            ? `[Moderation] ${operation} succeeded for ${userId}`
            : `[Moderation] ${operation} failed for ${userId}: ${errorMessage}`);
          return success ? true : 'failure';
        } else if (node.type === 'action_set_nickname') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const rawUserId = String(resolveInput('user_id', node.data?.user_id || '')).trim();
          const nickname = String(resolveInput('nickname', node.data?.nickname ?? '')).slice(0, 32);
          const reason = String(resolveInput('reason', node.data?.reason || '')).trim().slice(0, 512);
          if (!guildId) throw new Error('Change Nickname requires a Server ID.');
          const isSelf = !rawUserId || rawUserId === '@me';
          const changes = { nick: nickname || null };
          let updatedMember = null;
          if (isSelf) {
            updatedMember = typeof rest.modifyCurrentMember === 'function'
              ? await rest.modifyCurrentMember(guildId, changes, reason)
              : await rest.modifyGuildMember(guildId, '@me', changes, reason);
          } else {
            if (!/^\d{15,22}$/.test(rawUserId)) throw new TypeError('Change Nickname requires a valid User ID.');
            updatedMember = await rest.modifyGuildMember(guildId, rawUserId, changes, reason);
          }
          const appliedNick = updatedMember?.nick ?? nickname ?? '';
          setOutput('success', true);
          setOutput('nickname', appliedNick);
          if (updatedMember) setOutput('member', updatedMember);
          log(`[Change Nickname] Updated nickname for ${isSelf ? 'bot' : rawUserId} in guild ${guildId} to "${appliedNick}"`);
          return true;
        } else if (node.type === 'action_modify_server_profile') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          if (!guildId) throw new Error('Change Server Profile requires a Server ID.');
          const nickname = resolveInput('nickname', node.data?.nickname);
          const avatarInput = resolveInput('avatar', node.data?.avatar);
          const bannerInput = resolveInput('banner', node.data?.banner);
          const bio = resolveInput('bio', node.data?.bio);
          const clearAvatar = Boolean(resolveInput('clear_avatar', node.data?.clear_avatar ?? false));
          const clearBanner = Boolean(resolveInput('clear_banner', node.data?.clear_banner ?? false));
          const clearBio = Boolean(resolveInput('clear_bio', node.data?.clear_bio ?? false));
          const reason = String(resolveInput('reason', node.data?.reason || '')).trim().slice(0, 512);

          const changes = {};
          if (nickname !== undefined && nickname !== null && String(nickname).trim() !== '') {
            changes.nick = String(nickname).slice(0, 32);
          }
          if (clearAvatar) {
            changes.avatar = null;
          } else if (avatarInput) {
            changes.avatar = await resolveImageInputToDataUri(avatarInput, resolveFiles);
          }
          if (clearBanner) {
            changes.banner = null;
          } else if (bannerInput) {
            changes.banner = await resolveImageInputToDataUri(bannerInput, resolveFiles);
          }
          if (clearBio) {
            changes.bio = '';
          } else if (bio !== undefined && bio !== null && String(bio).trim() !== '') {
            changes.bio = String(bio).slice(0, 190);
          }

          let updatedMember = null;
          if (typeof rest.modifyCurrentMember === 'function') {
            updatedMember = await rest.modifyCurrentMember(guildId, changes, reason);
          } else {
            updatedMember = await rest.modifyGuildMember(guildId, '@me', changes, reason);
          }
          setOutput('success', true);
          if (updatedMember) {
            setOutput('member', updatedMember);
            setOutput('nickname', updatedMember.nick || '');
            setOutput('bio', updatedMember.bio || changes.bio || '');
            if (updatedMember.avatar) setOutput('avatar_url', `https://cdn.discordapp.com/guilds/${guildId}/users/@me/avatars/${updatedMember.avatar}.png`);
            if (updatedMember.banner) setOutput('banner_url', `https://cdn.discordapp.com/guilds/${guildId}/users/@me/banners/${updatedMember.banner}.png`);
          }
          log(`[Server Profile] Updated bot server profile in guild ${guildId}`);
          return true;
        } else if (node.type === 'action_modify_guild_appearance') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          if (!guildId) throw new Error('Change Server Appearance requires a Server ID.');
          if (typeof rest?.modifyGuild !== 'function') throw new Error('Change Server Appearance requires a Discord REST client with server modification support.');

          const iconInput = resolveInput('icon', node.data?.icon);
          const bannerInput = resolveInput('banner', node.data?.banner);
          const clearIcon = Boolean(resolveInput('clear_icon', node.data?.clear_icon ?? false));
          const clearBanner = Boolean(resolveInput('clear_banner', node.data?.clear_banner ?? false));
          const reason = String(resolveInput('reason', node.data?.reason || '')).trim().slice(0, 512);
          const changes = {};
          if (clearIcon) changes.icon = null;
          else if (iconInput && String(iconInput).trim()) changes.icon = await resolveImageInputToDataUri(iconInput, resolveFiles);
          if (clearBanner) changes.banner = null;
          else if (bannerInput && String(bannerInput).trim()) changes.banner = await resolveImageInputToDataUri(bannerInput, resolveFiles);
          if (!Object.keys(changes).length) throw new Error('Choose a server icon or banner to change, or select a clear option.');

          const updatedGuild = await rest.modifyGuild(guildId, changes, reason);
          if (!updatedGuild || typeof updatedGuild !== 'object' || Array.isArray(updatedGuild)) {
            throw new Error('Discord did not return an updated server object.');
          }
          setOutput('server', updatedGuild);
          setOutput('icon', updatedGuild.icon || '');
          setOutput('banner', updatedGuild.banner || '');
          setOutput('success', true);
          log(`[Change Server Appearance] Updated icon or banner for server ${guildId}`);
          return true;
        } else if (node.type === 'action_manage_guild_security') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          if (!guildId) throw new Error('Manage Server Security requires a Server ID.');
          const action = String(resolveInput('action', node.data?.action || 'pause_both')).toLowerCase().trim();
          const durationMinutes = Math.max(1, Math.min(1440, Math.trunc(Number(resolveInput('duration_minutes', node.data?.duration_minutes ?? 60)) || 60)));
          const customInvites = resolveInput('invites_disabled_until', node.data?.invites_disabled_until);
          const customDms = resolveInput('dms_disabled_until', node.data?.dms_disabled_until);
          const reason = String(resolveInput('reason', node.data?.reason || '')).trim().slice(0, 512);

          const pauseTimestamp = new Date(Date.now() + durationMinutes * 60_000).toISOString();
          const changes = {};
          if (action === 'pause_both') {
            changes.invites_disabled_until = pauseTimestamp;
            changes.dms_disabled_until = pauseTimestamp;
          } else if (action === 'pause_invites') {
            changes.invites_disabled_until = pauseTimestamp;
          } else if (action === 'pause_dms') {
            changes.dms_disabled_until = pauseTimestamp;
          } else if (action === 'resume_both') {
            changes.invites_disabled_until = null;
            changes.dms_disabled_until = null;
          } else if (action === 'resume_invites') {
            changes.invites_disabled_until = null;
          } else if (action === 'resume_dms') {
            changes.dms_disabled_until = null;
          } else if (action === 'custom') {
            changes.invites_disabled_until = customInvites ? new Date(customInvites).toISOString() : null;
            changes.dms_disabled_until = customDms ? new Date(customDms).toISOString() : null;
          } else {
            throw new TypeError(`Unknown server security action "${action}".`);
          }

          let incidentData = null;
          if (typeof rest.modifyGuildIncidentActions === 'function') {
            incidentData = await rest.modifyGuildIncidentActions(guildId, changes, reason);
          }
          const now = Date.now();
          const invitesDisabledUntil = incidentData?.invites_disabled_until || changes.invites_disabled_until || '';
          const dmsDisabledUntil = incidentData?.dms_disabled_until || changes.dms_disabled_until || '';
          const isInvitesPaused = Boolean(invitesDisabledUntil && new Date(invitesDisabledUntil).getTime() > now);
          const isDmsPaused = Boolean(dmsDisabledUntil && new Date(dmsDisabledUntil).getTime() > now);

          setOutput('success', true);
          setOutput('invites_disabled_until', invitesDisabledUntil || '');
          setOutput('dms_disabled_until', dmsDisabledUntil || '');
          setOutput('is_invites_paused', isInvitesPaused);
          setOutput('is_dms_paused', isDmsPaused);
          if (incidentData) setOutput('incident_data', incidentData);
          log(`[Server Security] Applied "${action}" for server ${guildId}`);
          return true;
        } else if (node.type === 'action_voice_channel_status') {
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          const status = String(resolveInput('status', node.data?.status || '')).slice(0, 500);
          if (!channelId) throw new Error('Set Voice Channel Status needs a channel ID.');
          await rest.setVoiceChannelStatus(channelId, status || null, resolveInput('reason', node.data?.reason || ''));
          log(`[Voice Channel Status] ${status ? `Set status to “${status}”` : 'Cleared status'} for ${channelId}`);
          setOutput('success', true);
          return true;
        } else if (node.type === 'action_voice_state') {
          const guildId = String(resolveInput('guild_id', node.data?.guild_id || '')).trim();
          const channelId = String(resolveInput('channel_id', node.data?.channel_id || '')).trim();
          if (!guildId) throw new Error('Voice join or leave needs a server ID.');
          if (!client || typeof client.setVoiceChannel !== 'function') throw new Error('Voice state changes require a live Gateway connection.');
          client.setVoiceChannel(guildId, channelId || null, {
            selfMute: resolveInput('self_mute', node.data?.self_mute || false),
            selfDeaf: resolveInput('self_deaf', node.data?.self_deaf || false)
          });
          log(channelId ? `[Voice] Requested join to channel ${channelId}. Audio transport is not enabled.` : `[Voice] Requested leave from server ${guildId}.`);
          setOutput('success', true);
          return true;

  }
  return false;
}
