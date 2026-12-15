
const fs = require('node:fs');
const path = require('node:path');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function createTelegram(root, life, enabled, presence) {
  const read = name => {
    try { return fs.readFileSync(path.join(root,name),'utf8').trim(); }
    catch { return ''; }
  };
  const token = read('telegram_token.txt');
  const owner = read('telegram_owner_id.txt');
  if (!/^\d+:[\w-]+$/.test(token) || !/^\d+$/.test(owner)) return;
  let offset = Number(read('data/telegram_offset.txt')) || 0;
  const queuePath = path.join(root,'data','telegram_inbox.json');
  function status(stage, error) {
    try { fs.writeFileSync(path.join(root,'data','telegram_status.json'), JSON.stringify({stage, at:new Date().toISOString(), error})); } catch {}
  }
  let queue;
  try { queue = JSON.parse(fs.readFileSync(queuePath,'utf8')); } catch { queue = { seen:0, inbox:[], draft:null }; }
  const inbox = queue.inbox;
  function persist() {
    fs.writeFileSync(queuePath+'.tmp',JSON.stringify(queue));
    fs.renameSync(queuePath+'.tmp',queuePath);
  }
  let healthy = false;
  let replying = false, retryAt = 0, lastInbound = 0, conversation = null;
  const request = async (method, body) => {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(27000)
    });
    if (!response.ok) throw Error('Telegram HTTP ' + response.status);
    const data = await response.json();
    if (!data.ok) throw Error('Telegram API unavailable');
    return data.result;
  };
  const send = text => {if(!enabled())throw Error('disabled');return request('sendMessage', { chat_id: owner, text: text.slice(0,4000) });};
  const typing = () => request('sendChatAction', { chat_id: owner, action: 'typing' }).catch(() => {});
  async function poll() {
    for (;;) {
      if (!enabled()) { await wait(2500); continue; }
      try {
        const updates = await request('getUpdates', { offset, timeout: 20, allowed_updates: ['message'] });
        if(!enabled())continue;
        if (!healthy) { healthy = true; status('connected'); }
        for (const update of updates) {
          const msg = update.message;
          if (msg?.chat?.type === 'private' && String(msg.from?.id) === owner && String(msg.chat?.id) === owner && msg.text) {
            if (update.update_id > queue.seen) {
              inbox.push(String(msg.text).slice(0,4000));
              conversation = life.dialogue.inbound('character_1','telegram',msg.text);
              queue.lastReceived=Date.now();
              queue.seen = update.update_id;
              persist();
              status('received');
            }
            lastInbound = Date.now();
            presence().reset?.();
          }
          offset = update.update_id + 1;
          fs.writeFileSync(path.join(root,'data','telegram_offset.txt'),String(offset));
        }
      } catch (error) { healthy = false; status('poll-error', error.cause?.code || error.name || 'Error'); await wait(10000); }
    }
  }
  let candidate = null, modelFailures=0;
  async function reply() {
    if (!enabled() || (!inbox.length && !queue.draft) || replying || Date.now() < retryAt || Date.now() - lastInbound < 2400) return;
    replying = true;
    presence().writing?.(true);
    const keepTyping = setInterval(()=>{if(enabled())void typing()},4300);
    try {
      if (!queue.draft) {
        const batch = inbox.slice(0,8);
        while(batch.length>1&&batch.join('\n').length>4000)batch.pop();
        const turn = batch.length === inbox.length ? conversation : null;
        const lastText = batch.at(-1);
        void typing();
        status('generating');
        let answer, generated = false;
        try { answer = await life.ask('character_1',batch.join('\n').slice(0,4000),'telegram'); generated = true; modelFailures=0; }
        catch (error) {
          status('model-error',error.cause?.code || error.name || 'Error');
          if(++modelFailures<3&&!/HTTP 40[0134]|ключ/iu.test(error.message)){
            retryAt=Date.now()+15000*modelFailures;return;
          }
          modelFailures=0;
          answer = 'Я получила твоё сообщение, но сейчас не получается ответить. Попробуй написать чуть позже.';
        }
        queue.draft = { text:answer, count:batch.length };
        candidate = generated && turn !== null ? { turn,lastText } : null;
        persist();
      }
      if (!enabled()) return;
      await send(queue.draft.text);
      inbox.splice(0,queue.draft.count);
      if (candidate && inbox.length === 0) life.dialogue.delivered(candidate.turn,'character_1','telegram',candidate.lastText,queue.draft.text);
      candidate = null;
      queue.draft = null;
      persist();
      status('sent');
    } catch (error) {
      status('send-error', error.cause?.code || (error.message.match(/^Telegram HTTP \d+$/)?.[0]) || error.name);
      retryAt = Date.now() + 12000;
    } finally {
      clearInterval(keepTyping);
      replying = false;
      presence().writing?.(false);
    }
  }
  const mayWrite = () => healthy && enabled() && !replying && !inbox.length && !queue.draft && !presence().busy && !presence().quiet;
  setInterval(() => { void reply(); }, 2000).unref();
  setInterval(() => {
    void life.continueDialogue('telegram',mayWrite, async text => {
      await send(text); status('sent'); return true;
    }).catch(() => {});
  }, 6000).unref();
  // One check-in and one possible follow-up per absence. Store the
  // cooldown with the existing inbox so relaunching cannot repeat them.
  let checking=false;
  async function checkIn(){
    if(checking||!mayWrite()||!presence().away||life.dialogue.isQuiet('telegram'))return;
    const now=Date.now(),last=queue.contact||{},received=queue.lastReceived||0;
    const follow=last.sent>received&&last.first&&now-last.sent>=35*60000&&now-last.sent<=90*60000;
    if(!follow&&now-(last.sent||0)<12*3600000||now-received<30*60000||now-(last.attempt||0)<10*60000)return;
    checking=true;
    try{
      queue.contact={...last,attempt:now};persist();
      const request=follow?'После твоего сообщения пока не было ответа. Если уместно, один раз ненавязчиво спроси, удобно ли сейчас говорить. Без упрёков.':
        'Человек давно не у компьютера. Если хочешь написать первой, коротко поздоровайся или поделись одной мыслью, без претензий. Не описывай его местоположение или статус.';
      presence().writing?.(true);
      const text=await life.ask('character_1',request+' Если повода нет, ПРОПУСК.','telegram',true);
      if(!mayWrite()||!presence().away||life.dialogue.isQuiet('telegram')||(queue.lastReceived||0)!==received||/^(пропуск|skip)/iu.test(text)||text.length>220)return;
      await send(text);
      queue.contact={first:!follow,sent:Date.now(),attempt:now};
      persist();life.delivered('character_1','telegram',text);status('sent');
    }finally{checking=false;if(!replying)presence().writing?.(false)}
  }
  setInterval(()=>{void checkIn().catch(()=>status('check-in-error'))},60000).unref();
  void poll();
}
module.exports = { createTelegram };