const hour = 3600000;
const clean = text => String(text).toLocaleLowerCase('ru').trim().replace(/^[\s*«»"'…]+|[\s.!?…]+$/gu, '');
function closes(text) {
  return /^(?:пока$|до завтра|до встречи|поговорим позже|давай позже|не пиши|не отвлекай|спокойной ночи|(?:(?:я\s+)?(?:иду|пойду) спать|ложусь спать|\/спать)|bye$|good night|talk later|don.t message me)(?=$|[\s,.!?])/iu.test(clean(text));
}
function canContinue(text) {
  const value = clean(text);
  return value.length >= 14 && !closes(value) && !/^(?:\/|запомни(?=$|[\s,:]))/u.test(value);
}
function wasApology(text) {
  return /(?:^|[\s,.!?])(?:прости|извини|прошу прощения|sorry)(?=$|[\s,.!?])/iu.test(text);
}
function sameReply(a, b) {
  const tokens = t => new Set(clean(t).match(/[\p{L}\p{N}]{3,}/gu) || []);
  const l = tokens(a), r = tokens(b);
  return clean(a) === clean(b) || (l.size >= 4 && [...l].filter(x => r.has(x)).length / Math.max(l.size,r.size) >= .78);
}
function createDialogue(clock = Date.now) {
  let turn = 0, plan = null, checking = false, lastAttempt = -Infinity, quiet = false;
  return {
    inbound(actor, channel, input) {
      turn++;
      plan = null;
      if (channel==='desktop'||actor==='character_1') {
        if (closes(input)) quiet = true;
        else if (!clean(input).startsWith('/')) quiet = false;
      }
      return turn;
    },
    isQuiet: () => quiet,
    current: id => id === turn,
    delivered(id, actor, channel, user, reply) {
      if (id !== turn || quiet || (channel==='telegram'&&actor!=='character_1') || !canContinue(user) || !reply) return;
      const at = clock();
      plan = { id, actor, channel, user, reply, at, due: at + 45_000, attempted: false };
    },
    async tick(channel, allowed, generate, deliver) {
      const p = plan, at = clock();
      if (!p || p.channel !== channel || p.id !== turn || quiet || checking || !allowed(p.actor)) return false;
      if (at - p.at >= 4 * hour) { plan = null; return false; }
      if (at < p.due || at - lastAttempt < 3 * 60_000) return false;
      if (p.attempted && at - p.at < hour) return false;
      const proposal = p.attempted ? 'later' : 'now';
      p.attempted = true;
      if (proposal === 'later') p.due = Infinity;
      lastAttempt = at;
      checking = true;
      try {
        const reply = String(await generate(p, proposal) ?? '').trim();
        if (plan !== p || p.id !== turn || quiet || !allowed(p.actor)) return false;
        if (reply.length < 12 || reply.length > 380 || /^(?:пропуск|skip|\[)/iu.test(reply)
            || sameReply(reply,p.user) || sameReply(reply,p.reply)) return false;
        plan = null; // One delivered continuation per turn, including failed sends.
        return Boolean(await deliver(reply,p.actor));
      } finally { checking = false; }
    }
  };
}
module.exports = { closes, wasApology, sameReply, createDialogue, hour };