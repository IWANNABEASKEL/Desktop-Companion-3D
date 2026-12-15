async function collect(stream,callback){
  let pending='',out='',last=0,complete=false;
  const decoder=new TextDecoder();
  const line=raw=>{
    if(!raw.startsWith('data:'))return;
    const value=raw.slice(5).trim();
    if(!value)return;
    if(value==='[DONE]'){complete=true;return}
    let data;try{data=JSON.parse(value)}catch{throw Error('API прислал повреждённый ответ.')}
    const stop=data.choices?.[0]?.finish_reason||data.delta?.stop_reason;
    if(['length','max_tokens','content_filter'].includes(stop))throw Error('Модель прервала ответ. Попробуй уточнить запрос.');
    if(stop||data.type==='message_stop')complete=true;
    if(data.error)throw Error('API прервал генерацию.');
    const piece=data.choices?.[0]?.delta?.content??(data.delta?.type==='text_delta'?data.delta.text:null);
    if(typeof piece!=='string')return;
    out+=piece;
    if(Date.now()-last>=60){callback(out);last=Date.now()}
  };
  for await(const part of stream){
    pending+=decoder.decode(part,{stream:true});
    const rows=pending.split('\n');pending=rows.pop();
    rows.forEach(line);
  }
  line(pending+decoder.decode());
  if(!complete)throw Error('Ответ оборвался. Повтори запрос.');
  return out;
}
function configure(value={}, previous={}, storage) {
  const format = ['openai','anthropic'].includes(value.format) ? value.format : 'openai';
  const zen = value.zen === true;
  const endpoint = String(value.endpoint || (zen ? 'https://opencode.ai/zen/v1' : '')).trim();
  const model = String(value.model || '').trim();
  let secret = value.forget ? '' : previous.secret;
  if (value.key?.trim() && !value.forget) {
    if (!storage.isEncryptionAvailable()) throw Error('Хранилище ключей недоступно');
    secret = storage.encryptString(value.key.trim()).toString('base64');
  }
  if (!value.forget) {
    target({endpoint,format});
    if (!model || (!secret && !['localhost','127.0.0.1','[::1]'].includes(target({endpoint,format}).hostname))) throw Error('Укажи ID модели и API-ключ');
  }
  return {format,zen,endpoint,model,secret};
}
function target({endpoint,format}) {
  const url = new URL(endpoint);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) || url.username || url.password) throw Error('Нужен HTTPS endpoint или локальный HTTP');
  const route = format === 'anthropic' ? 'messages' : 'chat/completions';
  while (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0,-1);
  if (!url.pathname.endsWith('/'+route)) url.pathname = (url.pathname === '/' ? '' : url.pathname) + '/' + route;
  return url;
}
async function request(config,key,input,profile,emotion,language,history = [], onDelta,options={}) {
  const claude = config.format === 'anthropic';
  const system = options.code?profile:profile + ' Never invent shared memories. ' + (language === 'en' ? 'Reply in English.' : 'Отвечай по-русски, в женском роде.') +
    (emotion ? ' Выбери свою текущую эмоцию и начни ответ строго с одной метки из списка [neutral], [happy], [shy], [laugh], [sad], [cry], [angry], [surprise], [fear] или [disgust]. За меткой напиши саму реплику. Для молчания верни только ПРОПУСК.' : '');
  const messages = [...history.filter(item => ['user','assistant'].includes(item.role)
      && typeof item.content === 'string').slice(-12), {role:'user',content:input}];
  const body = claude ? {model:config.model,max_tokens:options.code?8192:240,system,messages} :
    {model:config.model,messages:[{role:'system',content:system},...messages]};
  const headers = claude ? {'x-api-key':key,'anthropic-version':'2023-06-01'} : {Authorization:'Bearer '+key};
  const url = target(config);
  if (!key && !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) throw Error('Сохрани API-ключ в настройках.');
  if(!key){delete headers.Authorization;delete headers['x-api-key'];}
  if(onDelta)body.stream=true;
  const send=()=>fetch(url,{
    method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(options.code?120000:35000)
  }).catch(error => {
    if (error.name === 'TimeoutError') throw Error(options.code?'Модель не ответила за две минуты':'API не ответил за 35 секунд');
    throw Error('Не удалось подключиться к ' + url.host + (error.cause?.code ? ' (' + error.cause.code + ')' : ''));
  });
  let result=await send();
  if(body.stream&&[400,422].includes(result.status)){
    await result.body?.cancel();delete body.stream;
    result=await send();
  }
  if (!result.ok) {
    const hints={400:'проверь формат запроса и ID модели',401:'проверь API-ключ',403:'ключу может не хватать доступа к модели',404:'проверь endpoint и ID модели',429:'превышен лимит запросов или квота'};
    throw Error('API HTTP ' + result.status + (hints[result.status] ? ' — ' + hints[result.status] : ''));
  }
  if(onDelta&&result.headers.get('content-type')?.includes('text/event-stream')){
    const content=await collect(result.body,onDelta).catch(e=>{
      if(e.name==='TimeoutError')throw Error('Истекло время ожидания ответа API.');
      if(e.name==='AbortError'||e instanceof TypeError)throw Error('Ответ оборвался. Повтори запрос.');
      throw e;
    });
    if(!content.trim())throw Error('API не вернул текст.');
    return {ok:true,json:async()=>({message:{content}})};
  }
  const data = await result.json().catch(() => { throw Error('API вернул ответ в другом формате. Проверь endpoint.'); });
  if(!options.code&&(data?.stop_reason==='max_tokens'||data?.choices?.[0]?.finish_reason==='length'))throw Error('Модель прервала ответ. Попробуй уточнить запрос.');
  if(options.code&&(data.stop_reason==='max_tokens'||data.choices?.[0]?.finish_reason==='length'))throw Error('Модель не дописала файл. Попробуй разбить задачу.');
  const content = claude ? data.content?.filter(part=>part.type==='text').map(part=>part.text).join('') : data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw Error('API не вернул текст. Проверь ID модели и формат API.');
  return {ok:true,json:async()=>({message:{content}})};
}
module.exports={configure,request};