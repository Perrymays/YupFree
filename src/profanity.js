// Basic profanity / spam filter for reviews and request messages. It REJECTS (does not silently edit),
// so the writer can fix the text. The word list is stored rot13-encoded only so the source file is not
// full of slurs; it is decoded at load time. Not perfect by design: reports + moderation handle the rest.
const ROT = 'shpx fuvg olgpu ohyyfuvg onfgneq nff nffubyr qnza qvpx cevpx chffl pbpx pbpx hagf shpxre shpxvat zbgure ovgpu fyhg juber cvff penc ergneq ergneqrq snttbg snt avttre avttn argn jnaxre gjng gheq obaqb frkl cbea'.split(' ');
const WORDS = [...new Set(ROT.map((w) => w.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97))))];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
function squash(s) { return String(s).toLowerCase().replace(/[01345@$7!]/g, (c) => LEET[c]).replace(/[^a-z\s]/g, '').replace(/(.)\1{2,}/g, '$1$1'); }
function hasProfanity(text) {
  const t = squash(text);
  const tokens = t.split(/\s+/).filter(Boolean);
  const dedupe = (w) => w.replace(/(.)\1+/g, '$1');
  const stretched = (w) => WORDS.some((b) => w.length >= b.length && dedupe(w) === dedupe(b)); // "shiiit" but not "as" for "ass"
  if (tokens.some((w) => stretched(w) || WORDS.some((b) => b.length >= 5 && w.includes(b)))) return true;
  // "f u c k" style spacing: join runs of single letters and re-check.
  const runs = t.match(/(?:^|\s)(?:[a-z]\s){2,}[a-z](?=\s|$)/g) || [];
  return runs.some((r) => { const j = dedupe(r.replace(/\s+/g, '')); return WORDS.some((b) => b.length >= 4 && j.includes(dedupe(b))); });
}
// Links, emails and phone numbers in reviews are usually spam or contact-sharing.
function hasContactInfo(text) { return /https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.\w{2,}\b|(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/i.test(text); }
module.exports = { hasProfanity, hasContactInfo };
