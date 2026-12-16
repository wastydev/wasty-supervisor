// Aktivite sonrası yan etkileri tek noktada toplar:
// görev/seri değerlendirmesi, başarımlar ve rütbe senkronizasyonu.
// Her adım kendi hatasını yutar; puan kaydı asla bu yan etkiler yüzünden bozulmaz.
export class ActivityService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  async handle(guildId, userId, now = Date.now()) {
    const result = { quest: null, achievements: [], rank: null };

    try {
      result.quest = this.services.quest.evaluate(guildId, userId, now);
    } catch (err) {
      this.services.logger?.error?.('Görev değerlendirme hatası:', err);
    }

    try {
      result.teamGoal = this.services.teamGoal ? await this.services.teamGoal.evaluate(now) : null;
    } catch (err) {
      this.services.logger?.error?.('Takım hedefi değerlendirme hatası:', err);
    }

    try {
      result.achievements = await this.services.achievement.evaluate(guildId, userId, now);
    } catch (err) {
      this.services.logger?.error?.('Başarım değerlendirme hatası:', err);
    }

    try {
      result.rank = await this.services.rank.sync(guildId, userId, { now });
    } catch (err) {
      this.services.logger?.error?.('Rütbe senkronizasyon hatası:', err);
    }

    return result;
  }
}
