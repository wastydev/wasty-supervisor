/**
 * @description Yeni Supervisor embed'lerini gerçek fabrika/servis çıktısıyla
 * örnekleyip Discord görünümünde tek HTML dosyasına yazar.
 * Kullanım: npm run preview:embeds
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeCtx, makeInteraction } from '../tests/helpers.js';
import { wallClockToUtc, weekStartMs } from '../src/core/time.js';
import { PERIODS } from '../src/core/constants.js';
import { renderStat } from '../src/ui/views.js';

import * as historyCmd from '../src/commands/puan-gecmis.js';
import * as careerCmd from '../src/commands/kariyer.js';
import * as reversalCmd from '../src/commands/puan-geri-al.js';
import * as ledgerCmd from '../src/commands/ledger-dogrula.js';
import * as denetimCmd from '../src/commands/denetim.js';
import * as regStatusCmd from '../src/commands/kayit-durum.js';
import * as seasonCmd from '../src/commands/sezon.js';
import * as teamCmd from '../src/commands/takim-gorevi.js';
import * as leaveCmd from '../src/commands/izin.js';
import * as disputeCmd from '../src/commands/puan-itiraz.js';
import * as notifyCmd from '../src/commands/bildirim.js';
import * as rankSyncCmd from '../src/commands/rutbe-senkron.js';
import * as promoHandler from '../src/interactions/handlers/promo.js';
import * as corrHandler from '../src/interactions/handlers/corr.js';

const DAY = 86400000;
const sections = [];

function normalizePayload(payload) {
  const embeds = (payload?.embeds || []).map((e) =>
    typeof e.toJSON === 'function' ? e.toJSON() : e,
  );
  const components = (payload?.components || []).map((row) =>
    typeof row.toJSON === 'function' ? row.toJSON() : row,
  );
  return { embeds, components };
}

function add(title, command, payload) {
  sections.push({ title, command, payload: normalizePayload(payload) });
}

function lastReply(interaction) {
  return (
    interaction.calls.replies[0] ||
    interaction.calls.edits[0] ||
    interaction.calls.updates[0] ||
    interaction.calls.follows[0]
  );
}

async function buildSections() {
  // --- Referans: mevcut /stat ---
  {
    const ctx = makeCtx();
    const gid = ctx.config.guild.id;
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 150,
      category: 'message',
      refKey: 'p-stat',
      now: Date.now(),
    });
    const stat = await renderStat(
      ctx,
      { id: 'staff1', username: 'Ayse', displayName: 'Ayşe', displayAvatarURL: () => null },
      PERIODS.ALL,
    );
    add('Mevcut /stat (referans)', '/stat', { embeds: stat.embeds, components: stat.components });
  }
  // --- /puan-gecmis ---
  {
    const ctx = makeCtx();
    const gid = ctx.config.guild.id;
    const base = Date.now() - 3 * 3600000;
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 50,
      category: 'manual_bonus',
      reason: 'Hafta sonu etkinliği bonusu',
      refKey: 'g1',
      now: base,
    });
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 1,
      category: 'message',
      reason: 'mesaj',
      refKey: 'g2',
      now: base + 1000,
    });
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: -20,
      category: 'manual_penalty',
      reason: 'Kural ihlali',
      refKey: 'g3',
      now: base + 2000,
    });
    const interaction = makeInteraction({
      userId: 'staff1',
      options: { strings: { kategori: 'manual_bonus' } },
    });
    await historyCmd.execute(interaction, ctx);
    add('Puan geçmişi (kategori filtresi)', '/puan-gecmis', lastReply(interaction));
  }
  // --- /kariyer ---
  {
    const ctx = makeCtx();
    const gid = ctx.config.guild.id;
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 150,
      category: 'manual_bonus',
      refKey: 'k1',
    });
    await ctx.services.rank.sync(gid, 'staff1', { now: Date.now() });
    const interaction = makeInteraction({
      userId: 'admin1',
      options: { users: { kullanici: { id: 'staff1' } } },
    });
    await careerCmd.execute(interaction, ctx);
    add('Kariyer ve terfi geçmişi', '/kariyer', lastReply(interaction));
  }
  // --- /puan-geri-al ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    const gid = ctx.config.guild.id;
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 100,
      category: 'manual_bonus',
      refKey: 'rev-seed',
    });
    const interaction = makeInteraction({
      userId: 'admin1',
      options: {
        users: { kullanici: { id: 'staff1' } },
        integers: { miktar: 40 },
        strings: { sebep: 'Yanlışlıkla eklenen bonus' },
      },
    });
    await reversalCmd.execute(interaction, ctx);
    add('Manuel puan geri alma', '/puan-geri-al', lastReply(interaction));
  }
  // --- /ledger-dogrula ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    const gid = ctx.config.guild.id;
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 30,
      category: 'manual_bonus',
      refKey: 'l1',
    });
    ctx.services.db
      .prepare('UPDATE members SET points = 999 WHERE guild_id = ? AND user_id = ?')
      .run(gid, 'staff1');
    const interaction = makeInteraction({ userId: 'admin1' });
    await ledgerCmd.execute(interaction, ctx);
    add('Ledger tutarlılık uyarısı', '/ledger-dogrula', lastReply(interaction));
  }
  // --- Terfi onayı ---
  {
    const ctx = makeCtx({
      roles: { requirePromotionApproval: true },
      channels: { promotionLog: 'promo-chan' },
    });
    const gid = ctx.config.guild.id;
    ctx.services.discord.state.staff.add('staff1');
    ctx.services.discord.state.manager.add('manager1');
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 150,
      category: 'manual_bonus',
      refKey: 'promo-seed',
    });
    await ctx.services.rank.sync(gid, 'staff1', { now: Date.now() });
    const requestMsg = ctx.services.discord.state.messages[0];
    add('Terfi onay isteği (butonlu)', '/yetkili-panel → onay', requestMsg.payload);
    const row = ctx.services.db
      .prepare("SELECT * FROM promotions WHERE guild_id = ? AND user_id = 'staff1'")
      .get(gid);
    const interaction = makeInteraction({ userId: 'manager1' });
    await promoHandler.execute(interaction, ctx, ['promo', 'approve', String(row.id)]);
    add('Terfi onaylandı', 'promo:approve', lastReply(interaction));
  }
  // --- /denetim ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    const gid = ctx.config.guild.id;
    const now = Date.now();
    ctx.services.audit.log({
      guildId: gid,
      type: 'manual_bonus',
      actorId: 'admin1',
      targetId: 'staff1',
      details: { amount: 40, reason: 'Etkinlik bonusu' },
      now: now - 7200000,
    });
    ctx.services.audit.log({
      guildId: gid,
      type: 'promotion_approved',
      actorId: 'manager1',
      targetId: 'staff1',
      details: { rankKey: 'mid' },
      now: now - 3600000,
    });
    ctx.services.audit.log({
      guildId: gid,
      type: 'season_closed',
      actorId: 'admin1',
      details: { label: '2026-Aralik', entries: 8 },
      now: now - 600000,
    });
    const interaction = makeInteraction({ userId: 'admin1' });
    await denetimCmd.execute(interaction, ctx);
    add('Denetim günlüğü', '/denetim', lastReply(interaction));
  }
  // --- /kayit-durum ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    const gid = ctx.config.guild.id;
    const now = Date.now();
    ctx.services.db
      .prepare(
        `INSERT INTO external_registrations (guild_id, staff_id, member_id, external_id, processed, created_at)
         VALUES (?, '111111111111111111', '222222222222222222', 'ext-1', 0, ?)`,
      )
      .run(gid, now);
    ctx.services.db
      .prepare(
        `INSERT INTO registrations (guild_id, staff_id, member_id, source, external_id, points, created_at)
         VALUES (?, '111111111111111111', '222222222222222222', 'log', 'msg-1', 15, ?)`,
      )
      .run(gid, now);
    ctx.services.audit.log({
      guildId: gid,
      type: 'external_registration_rejected',
      actorId: null,
      targetId: '999',
      details: { reason: 'not_staff' },
      now,
    });
    ctx.services.audit.log({
      guildId: gid,
      type: 'external_registration_rejected',
      actorId: null,
      targetId: '999',
      details: { reason: 'duplicate' },
      now,
    });
    const interaction = makeInteraction({ userId: 'admin1' });
    await regStatusCmd.execute(interaction, ctx);
    add('Kayıt entegrasyon durumu', '/kayit-durum', lastReply(interaction));
  }
  // --- /sezon ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    const gid = ctx.config.guild.id;
    ctx.services.discord.state.staff.add('staff1');
    ctx.services.discord.state.staff.add('staff2');
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 300,
      category: 'manual_bonus',
      refKey: 's1',
    });
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff2',
      amount: 100,
      category: 'manual_bonus',
      refKey: 's2',
    });
    const close = makeInteraction({
      userId: 'admin1',
      options: { subcommand: 'kapat', strings: { etiket: '2026-Aralik' } },
    });
    await seasonCmd.execute(close, ctx);
    add('Sezon arşivleme', '/sezon kapat', lastReply(close));
    const show = makeInteraction({
      userId: 'staff1',
      options: { subcommand: 'goster', strings: { etiket: '2026-Aralik' } },
    });
    await seasonCmd.execute(show, ctx);
    add('Sezon sıralaması', '/sezon goster', lastReply(show));
  }
  // --- /takim-gorevi ---
  {
    const ctx = makeCtx({ channels: { digestLog: 'digest-chan' } });
    ctx.services.discord.state.admin.add('admin1');
    ctx.services.discord.state.staff.add('staff1');
    ctx.services.discord.state.staff.add('staff2');
    const gid = ctx.config.guild.id;
    const start = makeInteraction({
      userId: 'admin1',
      options: {
        subcommand: 'baslat',
        strings: { metrik: 'messages' },
        integers: { hedef: 5, odul: 50 },
      },
    });
    await teamCmd.execute(start, ctx);
    add('Takım hedefi başlatıldı', '/takim-gorevi baslat', lastReply(start));
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 1,
      category: 'message',
      refKey: 'tg1',
    });
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff2',
      amount: 1,
      category: 'message',
      refKey: 'tg2',
    });
    const status = makeInteraction({ userId: 'staff1', options: { subcommand: 'durum' } });
    await teamCmd.execute(status, ctx);
    add('Takım hedefi ilerlemesi', '/takim-gorevi durum', lastReply(status));
    for (let i = 3; i <= 5; i += 1) {
      ctx.services.xp.applyChange({
        guildId: gid,
        userId: 'staff1',
        amount: 1,
        category: 'message',
        refKey: `tg${i}`,
      });
    }
    await ctx.services.teamGoal.evaluate(Date.now());
    const lastMsg = ctx.services.discord.state.messages.at(-1);
    add('Takım hedefi tamamlandı duyurusu', 'teamGoal.evaluate', lastMsg.payload);
  }
  // --- Digest ---
  {
    const ctx = makeCtx({ channels: { digestLog: 'digest-chan' } });
    const gid = ctx.config.guild.id;
    const end = weekStartMs(Date.now(), ctx.config.timezone);
    const now = end + 1000;
    const inWeek = end - 3 * DAY;
    ctx.services.discord.state.staff.add('staff1');
    ctx.services.discord.state.staff.add('staff2');
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 200,
      category: 'message',
      refKey: 'd1',
      now: inWeek,
    });
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff2',
      amount: 50,
      category: 'message',
      refKey: 'd2',
      now: inWeek,
    });
    ctx.services.db
      .prepare(
        `INSERT INTO promotions (guild_id, user_id, rank_key, from_key, status, created_at, applied_at)
         VALUES (?, 'staff1', 'mid', 'base', 'applied', ?, ?)`,
      )
      .run(gid, inWeek - 1000, inWeek);
    ctx.services.db
      .prepare(
        `INSERT INTO promotions (guild_id, user_id, rank_key, from_key, status, created_at)
         VALUES (?, 'staff2', 'senior', 'mid', 'pending_approval', ?)`,
      )
      .run(gid, now);
    await ctx.services.digest.run(gid, now);
    add('Haftalık denetim özeti', 'digest.run', ctx.services.discord.state.messages.at(-1).payload);
  }
  // --- Tekrarlayan etkinlik ---
  {
    const ctx = makeCtx({
      channels: { digestLog: 'digest-chan' },
      events: {
        recurring: [
          {
            key: 'weekend',
            label: '2x Hafta Sonu',
            multiplier: 2,
            day: 6,
            hour: 0,
            durationHours: 48,
          },
        ],
      },
    });
    const saturday = wallClockToUtc(2026, 12, 19, 10, 0, 0, ctx.config.timezone);
    await ctx.services.event.runRecurring(saturday);
    add(
      'Tekrarlayan etkinlik başlangıcı',
      'event.runRecurring',
      ctx.services.discord.state.messages.at(-1).payload,
    );
  }
  // --- /izin rapor ---
  {
    const ctx = makeCtx();
    const gid = ctx.config.guild.id;
    const now = Date.now();
    ctx.services.discord.state.manager.add('manager1');
    ctx.services.leave.request(gid, 'staff1', now + DAY, now + 3 * DAY, 'Sınav dönemi', now);
    ctx.services.leave.request(gid, 'staff2', now + 5 * DAY, now + 7 * DAY, 'Aile ziyareti', now);
    const interaction = makeInteraction({ userId: 'manager1', options: { subcommand: 'rapor' } });
    await leaveCmd.execute(interaction, ctx);
    add('İzin raporu', '/izin rapor', lastReply(interaction));
  }
  // --- Düzeltme talebi ---
  {
    const ctx = makeCtx({ channels: { pointLog: 'point-log' } });
    const gid = ctx.config.guild.id;
    ctx.services.discord.state.manager.add('manager1');
    ctx.services.xp.applyChange({
      guildId: gid,
      userId: 'staff1',
      amount: 100,
      category: 'manual_bonus',
      reason: 'Yanlışlıkla verilen bonus',
      refKey: 'disp-seed',
      actorId: 'admin1',
    });
    const ledger = ctx.services.db
      .prepare('SELECT * FROM xp_ledger WHERE guild_id = ? ORDER BY id DESC LIMIT 1')
      .get(gid);
    const reqInteraction = makeInteraction({
      userId: 'staff1',
      options: { integers: { islem: ledger.id }, strings: { sebep: 'Bu bonusu ben almadım' } },
    });
    await disputeCmd.execute(reqInteraction, ctx);
    add(
      'Düzeltme talebi (butonlu)',
      '/puan-itiraz',
      ctx.services.discord.state.messages.at(-1).payload,
    );
    const request = ctx.services.db
      .prepare('SELECT * FROM correction_requests WHERE guild_id = ?')
      .get(gid);
    const decision = makeInteraction({ userId: 'manager1' });
    await corrHandler.execute(decision, ctx, ['corr', 'approve', String(request.id)]);
    add('Düzeltme onaylandı', 'corr:approve', lastReply(decision));
  }
  // --- /bildirim ---
  {
    const ctx = makeCtx();
    const interaction = makeInteraction({ userId: 'staff1', options: { subcommand: 'durum' } });
    await notifyCmd.execute(interaction, ctx);
    add('Bildirim tercihleri', '/bildirim durum', lastReply(interaction));
  }
  // --- /rutbe-senkron deneme ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    ctx.services.discord.state.staff.add('staff1');
    ctx.services.xp.applyChange({
      guildId: ctx.config.guild.id,
      userId: 'staff1',
      amount: 150,
      category: 'manual_bonus',
      refKey: 'dry-seed',
    });
    const interaction = makeInteraction({
      userId: 'admin1',
      options: { booleans: { deneme: true } },
    });
    await rankSyncCmd.execute(interaction, ctx);
    add('Rütbe senkronu deneme modu', '/rutbe-senkron deneme:true', lastReply(interaction));
  }
  // --- /saglik (son durum) ---
  {
    const ctx = makeCtx();
    ctx.services.discord.state.admin.add('admin1');
    const healthCmd = await import('../src/commands/saglik.js');
    const interaction = makeInteraction({ userId: 'admin1' });
    await healthCmd.execute(interaction, ctx);
    add('Sağlık raporu', '/saglik', lastReply(interaction));
  }
}

function esc(value) {
  return String(value ?? '').replace(
    /[&<>"]/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch],
  );
}

function fmt(text) {
  let html = esc(text);
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(
    /(?:&lt;|<)@!?([A-Za-z0-9_-]+)(?:&gt;|>)/g,
    '<span class="mention">@$1</span>',
  );
  html = html.replace(/&lt;t:(\d+):[a-zA-Z]&gt;/g, (_, ts) => {
    const date = new Date(Number(ts) * 1000);
    return `<span class="time">${date.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</span>`;
  });
  return html.replace(/\n/g, '<br>');
}

function renderEmbed(embed) {
  const color = `#${(embed.color ?? 0x5865f2).toString(16).padStart(6, '0')}`;
  const fields = (embed.fields || [])
    .map(
      (f) =>
        `<div class="field${f.inline ? ' inline' : ''}"><div class="fname">${fmt(f.name)}</div><div class="fvalue">${fmt(f.value)}</div></div>`,
    )
    .join('');
  const footer = embed.footer?.text ? `<div class="footer">${fmt(embed.footer.text)}</div>` : '';
  return `
    <div class="embed" style="border-left-color:${color}">
      ${embed.author?.name ? `<div class="author">${fmt(embed.author.name)}</div>` : ''}
      ${embed.title ? `<div class="etitle">${fmt(embed.title)}</div>` : ''}
      ${embed.description ? `<div class="edesc">${fmt(embed.description)}</div>` : ''}
      ${fields ? `<div class="fields">${fields}</div>` : ''}
      ${embed.image?.url ? `<img class="eimage" src="${esc(embed.image.url)}" alt="">` : ''}
      ${footer}
    </div>`;
}

function renderComponentRows(rows) {
  if (!rows || rows.length === 0) return '';
  return rows
    .map(
      (row) =>
        `<div class="actions">${(row.components || [])
          .map((c) => {
            const label = c.label || (c.emoji?.name ?? '');
            return `<button class="btn style-${c.style ?? 2}${c.disabled ? ' disabled' : ''}" type="button">${esc(label)}</button>`;
          })
          .join('')}</div>`,
    )
    .join('');
}

function renderSection(section, index) {
  const embeds = section.payload.embeds.map(renderEmbed).join('');
  const actions = renderComponentRows(section.payload.components);
  return `
    <section class="sample">
      <div class="sample-head">
        <span class="index">${String(index + 1).padStart(2, '0')}</span>
        <h2>${esc(section.title)}</h2>
        <code>${esc(section.command)}</code>
      </div>
      <div class="message">
        <div class="avatar">S</div>
        <div class="body">
          <div class="meta"><span class="bot">Supervisor</span><span class="badge">BOT</span><span class="stamp">bugün 12:00</span></div>
          ${embeds}
          ${actions}
        </div>
      </div>
    </section>`;
}

const outFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'embed-preview.html');

await buildSections();

const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Supervisor — Embed Önizlemesi</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px 20px 64px;
    background: #1e1f22; color: #dbdee1;
    font-family: "gg sans", "Segoe UI", Tahoma, sans-serif;
    font-size: 15px; line-height: 1.45;
  }
  .page { max-width: 880px; margin: 0 auto; }
  header.page-head { margin-bottom: 28px; }
  header.page-head h1 { margin: 0 0 6px; font-size: 26px; color: #f2f3f5; }
  header.page-head p { margin: 0; color: #949ba4; font-size: 14px; }
  .sample { margin-bottom: 26px; }
  .sample-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
  .sample-head .index { font-size: 12px; color: #949ba4; font-variant-numeric: tabular-nums; }
  .sample-head h2 { margin: 0; font-size: 15px; font-weight: 600; color: #f2f3f5; }
  .sample-head code { font-size: 12px; color: #b5bac1; background: #2b2d31; padding: 2px 8px; border-radius: 4px; }
  .message { display: flex; gap: 14px; background: #313338; border-radius: 8px; padding: 14px 16px; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; flex: 0 0 40px; display: grid; place-items: center; font-weight: 700; color: #fff; background: linear-gradient(135deg, #5865f2, #7c5cff); }
  .body { min-width: 0; flex: 1; }
  .meta { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
  .bot { color: #f2f3f5; font-weight: 600; }
  .badge { background: #5865f2; color: #fff; font-size: 10px; font-weight: 700; padding: 1px 4px; border-radius: 3px; letter-spacing: .02em; }
  .stamp { color: #949ba4; font-size: 12px; margin-left: 4px; }
  .embed { background: #2b2d31; border-left: 4px solid #5865f2; border-radius: 4px; padding: 12px 16px 14px; max-width: 560px; margin-top: 4px; }
  .embed + .embed { margin-top: 8px; }
  .author { font-size: 13px; color: #f2f3f5; font-weight: 600; margin-bottom: 4px; }
  .etitle { color: #f2f3f5; font-weight: 700; font-size: 16px; margin-bottom: 4px; }
  .edesc { color: #dbdee1; font-size: 14px; }
  .fields { display: flex; flex-wrap: wrap; gap: 10px 16px; margin-top: 8px; }
  .field { flex: 1 1 100%; min-width: 0; }
  .field.inline { flex: 1 1 28%; min-width: 120px; }
  .fname { color: #f2f3f5; font-weight: 600; font-size: 13px; margin-bottom: 2px; }
  .fvalue { color: #dbdee1; font-size: 14px; }
  .footer { color: #949ba4; font-size: 12px; margin-top: 10px; }
  .embed code { background: #1e1f22; padding: 1px 4px; border-radius: 3px; font-family: Consolas, "Courier New", monospace; font-size: 13px; color: #f2f3f5; }
  .mention { background: rgba(88, 101, 242, .3); color: #c9cdfb; border-radius: 3px; padding: 0 2px; font-weight: 500; }
  .time { background: #1e1f22; border-radius: 3px; padding: 0 3px; font-size: 13px; }
  .actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
  .btn { border: 0; border-radius: 4px; padding: 8px 14px; font-weight: 600; font-size: 13px; color: #fff; font-family: inherit; }
  .btn.style-1 { background: #5865f2; }
  .btn.style-2 { background: #4e5058; }
  .btn.style-3 { background: #248046; }
  .btn.style-4 { background: #da373c; }
  .btn.disabled { opacity: .5; }
  .eimage { max-width: 100%; border-radius: 4px; margin-top: 8px; }
</style>
</head>
<body>
  <div class="page">
    <header class="page-head">
      <h1>Supervisor — Embed Önizlemesi</h1>
      <p>${sections.length} örnek • Gerçek embed fabrikası/servis çıktısı • Marka footer'ı: Supervisor</p>
    </header>
    ${sections.map(renderSection).join('\n')}
  </div>
</body>
</html>
`;

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, html, 'utf8');
console.log(`Embed önizlemesi yazıldı: ${outFile} (${sections.length} örnek)`);
