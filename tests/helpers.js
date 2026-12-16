import { openDatabase, runMigrations } from '../src/db/database.js';
import { createContext } from '../src/core/context.js';
export function baseConfig() {
  return {
    guild: { id: '123456789012345678' },
    timezone: 'Europe/Istanbul',
    permissions: { adminRoleIds: ['999999999999999999'], managerRoleIds: ['888888888888888888'] },
    channels: {
      promotionLog: '',
      pointLog: '',
      inactivityLog: '',
      leaveLog: '',
      weeklyLog: '',
      achievementLog: '',
      errorLog: '',
      panel: '',
      digestLog: '',
      registerLog: '777777777777777777',
    },
    roles: {
      ranks: [
        { key: 'base', label: 'Deneme', id: '111111111111111111', minPoints: 0 },
        { key: 'mid', label: 'Yetkili', id: '222222222222222222', minPoints: 100 },
        { key: 'senior', label: 'Usta', id: '333333333333333333', minPoints: 300 },
      ],
      demoteOnPointLoss: false,
      leaveRoleId: '444444444444444444',
      weeklyStaffRoleId: '555555555555555555',
      requirePromotionApproval: false,
    },
    xp: {
      voice: {
        pointsPerMinute: 1,
        minSessionSeconds: 0,
        requireCompany: false,
        ignoreSelfDeaf: true,
        ignoreServerDeaf: true,
        ignoreSelfMute: false,
        excludedChannelIds: [],
        excludedCategoryIds: [],
        categoryMultipliers: {},
        heartbeatSeconds: 60,
      },
      message: {
        points: 1,
        cooldownSeconds: 5,
        minLength: 10,
        excludedChannelIds: [],
        excludedCategoryIds: [],
      },
      invite: { points: 25, fakeAccountDays: 7, revokeOnLeave: true, uniqueRewardOnce: true },
      register: {
        points: 15,
        method: 'logParser',
        unregisteredRoleId: '666666666666666666',
        memberRoleId: '777777777777777777',
        audit: { enabled: true, lookbackSeconds: 10, retries: 1, retryDelayMs: 0 },
        logParser: {
          enabled: true,
          channelId: '888888888888888888',
          staffIdPattern: '<@!?(\\d+)>',
          memberIdPattern: 'Kayıt edilen:\\s*<@!?(\\d+)>',
          exampleTemplate: '',
          allowedBotId: '',
          dedupeWindowSeconds: 120,
        },
      },
    },
    quests: {
      enabled: true,
      dailyCount: 2,
      weeklyCount: 1,
      dailyCompletionBonus: 10,
      streak: { shieldEvery: 7, maxShields: 2 },
      templates: {
        daily: [
          {
            key: 'voice30',
            label: '30 dk ses',
            metric: 'voiceMinutes',
            target: 30,
            rewardPoints: 15,
          },
          { key: 'msg20', label: '20 mesaj', metric: 'messages', target: 20, rewardPoints: 15 },
          {
            key: 'register2',
            label: '2 kayıt',
            metric: 'registrations',
            target: 2,
            rewardPoints: 25,
          },
        ],
        weekly: [
          {
            key: 'voice180',
            label: '3 saat ses',
            metric: 'voiceMinutes',
            target: 180,
            rewardPoints: 60,
          },
        ],
      },
    },
    inactivity: {
      enabled: false,
      mode: 'report',
      warnAfterDays: 3,
      criticalAfterDays: 7,
      weeklyMinimumPoints: 150,
      staffTenureDays: 0,
      demotionHoldDays: 7,
      dailyHour: 9,
      dailyMinute: 0,
      weeklyDay: 1,
      weeklyHour: 9,
      weeklyMinute: 0,
    },
    leave: { enabled: true, minDays: 1, maxDays: 14, yearlyQuotaDays: 0 },
    achievements: [],
    weeklyStaff: { enabled: true, day: 1, hour: 0, minute: 5, minPoints: 100, minRegistrations: 0 },
    events: {
      presets: [{ key: 'x15', label: '1.5x', multiplier: 1.5, durationHours: 2 }],
      appliesTo: ['voice', 'message', 'invite', 'register'],
      recurring: [],
    },
    panel: { enabled: true, refreshIntervalMs: 60000, pageSize: 10 },
    reset: { syncRoles: false },
    digest: { enabled: true, day: 1, hour: 9, minute: 0 },
    retention: {
      enabled: true,
      hour: 4,
      minute: 0,
      voiceSegmentsDays: 180,
      processedRegistrationsDays: 30,
      auditLogDays: 365,
    },
    backup: { enabled: false, dir: './data/backups', retentionCount: 7 },
  };
}

function isPlainObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

export function mergeConfig(base, override) {
  const out = { ...base };
  for (const key of Object.keys(override || {})) {
    if (isPlainObject(base[key]) && isPlainObject(override[key])) {
      out[key] = mergeConfig(base[key], override[key]);
    } else {
      out[key] = override[key];
    }
  }
  return out;
}

let interactionSeq = 0;

// Yeni komut testleri için kayıt tutan sahte etkileşim.
export function makeInteraction({ userId = 'admin1', options = {}, user = null } = {}) {
  interactionSeq += 1;
  const calls = { replies: [], updates: [], defers: [], edits: [], follows: [] };
  const interaction = {
    id: `interaction-${interactionSeq}`,
    user: user || {
      id: userId,
      username: 'Admin',
      displayName: 'Admin',
      displayAvatarURL: () => null,
    },
    guild: { members: { cache: new Map() } },
    client: { users: { cache: new Map() } },
    options: {
      getUser: (name) => options.users?.[name] ?? null,
      getInteger: (name) => options.integers?.[name] ?? null,
      getString: (name) => options.strings?.[name] ?? null,
      getBoolean: (name) => options.booleans?.[name] ?? null,
      getSubcommand: () => options.subcommand ?? null,
    },
    replied: false,
    deferred: false,
    async reply(payload) {
      this.replied = true;
      calls.replies.push(payload);
      return payload;
    },
    async update(payload) {
      calls.updates.push(payload);
      return payload;
    },
    async deferReply(payload) {
      this.deferred = true;
      calls.defers.push(payload);
      return payload;
    },
    async editReply(payload) {
      calls.edits.push(payload);
      return payload;
    },
    async followUp(payload) {
      calls.follows.push(payload);
      return payload;
    },
    calls,
  };
  return interaction;
}

export function embedOf(payload, index = 0) {
  const embed = payload?.embeds?.[index];
  if (!embed) return null;
  return typeof embed.toJSON === 'function' ? embed.toJSON() : embed;
}

export function embedText(payload, index = 0) {
  const embed = embedOf(payload, index);
  if (!embed) return '';
  return [
    embed.title,
    embed.description,
    embed.footer?.text,
    ...(embed.fields || []).flatMap((f) => [f.name, f.value]),
  ]
    .filter(Boolean)
    .join('\n');
}

export function makeFakeDiscord(overrides = {}) {
  const state = {
    staff: new Set(),
    roles: new Map(), // userId -> Set(roleId)
    messages: [],
    edits: [],
    invites: [],
    audit: [],
    voiceStates: [],
    channelMembers: new Map(),
    dms: [],
    pins: [],
    admin: new Set(),
    manager: new Set(),
    afk: null,
  };

  const discord = {
    async isStaffUserId(userId) {
      return state.staff.has(userId);
    },
    async staffUserIds() {
      return new Set([...state.staff]);
    },
    isStaffUserIdSync(userId) {
      return state.staff.has(userId);
    },
    staffUserIdsSync() {
      return new Set([...state.staff]);
    },
    async addRole(userId, roleId) {
      if (!state.roles.has(userId)) state.roles.set(userId, new Set());
      state.roles.get(userId).add(roleId);
    },
    async removeRole(userId, roleId) {
      state.roles.get(userId)?.delete(roleId);
    },
    async removeRoles(userId, roleIds) {
      for (const id of roleIds) await discord.removeRole(userId, id);
    },
    async sendMessage(channelId, payload) {
      state.messages.push({ channelId, payload });
      return {
        id: `msg${state.messages.length}`,
        pin: async () => discord.pin(`msg${state.messages.length}`),
      };
    },
    async editMessage(channelId, messageId, payload) {
      state.edits.push({ channelId, messageId, payload });
      return {};
    },
    async fetchInvites() {
      return state.invites;
    },
    async fetchAuditLog() {
      return state.audit;
    },
    voiceStates() {
      return state.voiceStates;
    },
    channelMemberIds(channelId) {
      return state.channelMembers.get(channelId) || [];
    },
    afkChannelId() {
      return state.afk;
    },
    async pin(message) {
      state.pins.push(message);
    },
    async dm(userId, content) {
      state.dms.push({ userId, content });
    },
    isOwner() {
      return false;
    },
    async hasAnyRole(userId, roleIds) {
      const r = state.roles.get(userId) || new Set();
      return roleIds.some((id) => r.has(id));
    },
    async isAdmin(userId) {
      return state.admin.has(userId);
    },
    async isManager(userId) {
      return state.manager.has(userId) || state.admin.has(userId);
    },
    state,
  };

  return Object.assign(discord, overrides);
}

// Test için tam bir ctx (in-memory DB + sahte Discord) oluşturur.
export function makeCtx(configOverrides = {}, discordOverrides = {}) {
  const config =
    configOverrides && Object.keys(configOverrides).length
      ? mergeConfig(baseConfig(), configOverrides)
      : baseConfig();

  const db = openDatabase(':memory:');
  runMigrations(db);

  const logger = { info() {}, warn() {}, error() {}, debug() {} };
  const ctx = createContext({ client: {}, config, db, logger });
  ctx.services.discord = makeFakeDiscord(discordOverrides);
  ctx.discord = ctx.services.discord;
  return ctx;
}
