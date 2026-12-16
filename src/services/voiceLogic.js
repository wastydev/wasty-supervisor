// Saf ses uygunluk denetimi (test edilebilir, Discord bağımsız).
// snapshot: { channelId, categoryId, selfDeaf, serverDeaf, selfMute }
// rules: { afkChannelId, excludedChannelIds, excludedCategoryIds, ignoreSelfDeaf,
//          ignoreServerDeaf, ignoreSelfMute, requireCompany, companyCount }
export function isEligibleSnapshot(snapshot, rules) {
  if (!snapshot || !snapshot.channelId) return false;
  if (snapshot.channelId === rules.afkChannelId) return false;
  if (rules.excludedChannelIds.includes(snapshot.channelId)) return false;
  if (snapshot.categoryId && rules.excludedCategoryIds.includes(snapshot.categoryId)) return false;
  if (rules.ignoreSelfDeaf && snapshot.selfDeaf) return false;
  if (rules.ignoreServerDeaf && snapshot.serverDeaf) return false;
  if (rules.ignoreSelfMute && snapshot.selfMute) return false;
  if (rules.requireCompany && rules.companyCount <= 0) return false;
  return true;
}

// Saf ses puan hesaplama: uygun saniyeden toplam hak edilen puan (monotonik).
export function computeVoiceAward(eligibleSeconds, pointsPerMinute, multiplier, minSessionSeconds) {
  if (eligibleSeconds < minSessionSeconds) return 0;
  return Math.floor((eligibleSeconds * pointsPerMinute * multiplier) / 60);
}
