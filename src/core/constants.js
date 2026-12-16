// Merkezi sabitler.

// Puan defteri kategorileri.
export const CATEGORIES = {
  VOICE: 'voice',
  MESSAGE: 'message',
  INVITE: 'invite',
  INVITE_REVERSAL: 'invite_reversal',
  REGISTER: 'register',
  MANUAL_BONUS: 'manual_bonus',
  MANUAL_PENALTY: 'manual_penalty',
  MANUAL_REVERSAL: 'manual_reversal',
  QUEST: 'quest',
  STREAK: 'streak',
  ACHIEVEMENT: 'achievement',
  WEEKLY_STAFF: 'weekly_staff',
  TEAM_GOAL: 'team_goal',
};

// "Aktivite" sayılan ve pasiflik radarını sıfırlayan kategoriler.
export const ACTIVITY_CATEGORIES = new Set([
  CATEGORIES.VOICE,
  CATEGORIES.MESSAGE,
  CATEGORIES.INVITE,
  CATEGORIES.REGISTER,
  CATEGORIES.QUEST,
  CATEGORIES.STREAK,
  CATEGORIES.ACHIEVEMENT,
  CATEGORIES.MANUAL_BONUS,
]);

// Liderlik tablosunda gösterilebilen kategoriler.
export const LEADERBOARD_CATEGORIES = [
  { value: 'genel', label: 'Genel Puan', category: null },
  { value: 'voice', label: 'Ses', category: CATEGORIES.VOICE },
  { value: 'message', label: 'Mesaj', category: CATEGORIES.MESSAGE },
  { value: 'invite', label: 'Davet', category: CATEGORIES.INVITE },
  { value: 'register', label: 'Kayıt', category: CATEGORIES.REGISTER },
];

// Periyot filtreleri.
export const PERIODS = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  ALL: 'all',
};
