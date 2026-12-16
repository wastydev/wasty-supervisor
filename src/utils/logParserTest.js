// Kayıt log ayrıştırıcı regex'lerini örnek metin üzerinde sınamak için saf yardımcı.
export function extractLogIds({ staffIdPattern, memberIdPattern } = {}, text) {
  const sample = String(text || '');
  const extract = (pattern) => {
    if (!pattern) return null;
    const match = new RegExp(pattern).exec(sample);
    return match && match[1] ? match[1] : null;
  };

  try {
    const staffId = extract(staffIdPattern);
    const memberId = extract(memberIdPattern);
    if (!staffId || !memberId) {
      return { ok: false, reason: 'no_match', staffId, memberId };
    }
    if (staffId === memberId) {
      return { ok: false, reason: 'same_user', staffId, memberId };
    }
    return { ok: true, staffId, memberId };
  } catch (err) {
    return { ok: false, reason: 'invalid_regex', error: err.message };
  }
}
