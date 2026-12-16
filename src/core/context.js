import { DiscordAdapter } from './discordClient.js';
import { KeyedMutex } from './mutex.js';

import { XpService } from '../services/xpService.js';
import { EventService } from '../services/eventService.js';
import { StatsService } from '../services/statsService.js';
import { RankService } from '../services/rankService.js';
import { VoiceService } from '../services/voiceService.js';
import { MessageService } from '../services/messageService.js';
import { InviteService } from '../services/inviteService.js';
import { RegistrationService } from '../services/registrationService.js';
import { QuestService } from '../services/questService.js';
import { LeaveService } from '../services/leaveService.js';
import { AchievementService } from '../services/achievementService.js';
import { WeeklyStaffService } from '../services/weeklyStaffService.js';
import { InactivityService } from '../services/inactivityService.js';
import { PanelService } from '../services/panelService.js';
import { ResetService } from '../services/resetService.js';
import { AuditService } from '../services/auditService.js';
import { ActivityService } from '../services/activityService.js';
import { SeasonService } from '../services/seasonService.js';
import { DigestService } from '../services/digestService.js';
import { TeamGoalService } from '../services/teamGoalService.js';
import { PreferenceService } from '../services/preferenceService.js';
import { RetentionService } from '../services/retentionService.js';

import { render as panelRender } from '../ui/panelRenderer.js';

// Kompozisyon kökü: veritabanı + servisleri tek bir ctx altında toplar.
export function createContext({ client, config, db, logger }) {
  const services = {};
  services.config = config;
  services.logger = logger;
  services.db = db;
  services.client = client;
  services.discord = new DiscordAdapter(client, config, logger);
  services.mutex = new KeyedMutex();

  services.xp = new XpService({ db, config, services });
  services.event = new EventService({ db, config, services });
  services.stats = new StatsService({ db, config, services });
  services.rank = new RankService({ db, config, services });
  services.voice = new VoiceService({ db, config, services });
  services.message = new MessageService({ db, config, services });
  services.invite = new InviteService({ db, config, services });
  services.registration = new RegistrationService({ db, config, services });
  services.quest = new QuestService({ db, config, services });
  services.leave = new LeaveService({ db, config, services });
  services.achievement = new AchievementService({ db, config, services });
  services.weeklyStaff = new WeeklyStaffService({ db, config, services });
  services.inactivity = new InactivityService({ db, config, services });
  services.panel = new PanelService({ db, config, services });
  services.reset = new ResetService({ db, config, services });
  services.audit = new AuditService({ db, config, services });
  services.season = new SeasonService({ db, config, services });
  services.digest = new DigestService({ db, config, services });
  services.teamGoal = new TeamGoalService({ db, config, services });
  services.preferences = new PreferenceService({ db, config, services });
  services.retention = new RetentionService({ db, config, services });
  services.activity = new ActivityService({ db, config, services });

  services.panel.renderer = { render: panelRender };

  // Hem düz erişim (ctx.xp) hem de ctx.services.xp desteklensin.
  return { ...services, services };
}
