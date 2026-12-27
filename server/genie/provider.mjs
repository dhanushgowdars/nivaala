import {connect} from 'node:net';
import {normalizeArgs} from './normalize.mjs';
// Server only. No order execution, client-supplied URLs or prompts in logs.
export function config(provider,env=process.env){
  const providers={
    gemini:['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions','GEMINI_API_KEY','gemini-3.1-flash-lite'],
    cloudflare:['https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/v1/chat/completions','CLOUDFLARE_API_TOKEN','@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
    groq:['https://api.groq.com/openai/v1/chat/completions','GROQ_API_KEY','openai/gpt-oss-20b'],
    mistral:['https://api.mistral.ai/openai/v1/chat/completions','MISTRAL_API_KEY','mistral-small-latest']
  };
  if(!Object.hasOwn(providers,provider)) throw Error('Choose gemini, cloudflare, groq or mistral.');
  if(provider==='cloudflare'&&!/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'')) throw Error('Set CLOUDFLARE_ACCOUNT_ID to a 32-character account ID.');
  const [url,keyName,defaultModel]=providers[provider];
  if(!env[keyName]?.trim())throw Error('Set '+keyName+' locally.');
  return {provider,url,key:env[keyName],model:env[provider.toUpperCase()+'_MODEL']||defaultModel};
}

// Checks the settings once, at startup, so a missing key is one clear log line and not a failure on every message.
// Returns the usable providers in order, first choice first, and a code for each setting that is wrong.
/** @returns {{list: ReturnType<typeof config>[], problems: string[]}} */
export function configured(env=process.env){
  const list=[],problems=[];
  for(const key of ['AI_PROVIDER','AI_FALLBACK']){
    const name=env[key]?.trim();
    if(!name){if(key==='AI_PROVIDER')problems.push('AI_PROVIDER:missing');continue;}
    if(list.some(c=>c.provider===name)){problems.push(key+':same_as_primary');continue;}
    try{list.push(config(name,env));}
    catch(e){problems.push(key+(/^Choose/.test(e.message)?':unsupported':':incomplete'));}
  }
  return {list,problems};
}

/** Providers whose documented stream format is read here. Any other one answers in one piece. */
const streams=new Set(['groq']);

/** Whether a connection to the host can be opened at all. Nothing is sent over it. */
export const reachable=(url,ms=2500)=>new Promise(done=>{
  const {hostname,port}=new URL(url),socket=connect({host:hostname,port:Number(port)||443});
  const end=ok=>{socket.destroy();done(ok);};
  socket.setTimeout(ms,()=>end(false));
  socket.once('connect',()=>end(true)).once('error',()=>end(false));
});

/** The data lines of a server-sent event stream, parsed. A line may arrive in any number of pieces, cut anywhere. */
async function* parts(body){
  const text=new TextDecoder();
  let rest='';
  for await(const bytes of body){
    rest+=text.decode(bytes,{stream:true});
    for(let end;(end=rest.indexOf('\n'))>=0;rest=rest.slice(end+1)){
      const line=rest.slice(0,end).trim();
      if(!line.startsWith('data:'))continue;
      const data=line.slice(5).trim();
      if(data==='[DONE]')return;
      yield JSON.parse(data);
    }
  }
}

// Reads Groq's stream of chat.completion.chunk objects into the same message a whole answer has. Names and arguments of a
// call come in pieces that share an index. Nothing here is returned unless the provider said that the answer is finished,
// so a call that was cut off is never read, let alone executed. Reasoning is kept for the provider and never passed on.
async function assemble(body,onText){
  const message={role:'assistant',content:''},calls=[];
  let finish=null,usage=null;
  for await(const chunk of parts(body)){
    const error=chunk.error??chunk.x_groq?.error;
    if(error)return {error};
    usage=chunk.x_groq?.usage??chunk.usage??usage;
    const choice=chunk.choices?.[0];
    if(!choice)continue;
    const delta=choice.delta??{};
    if(typeof delta.reasoning==='string')message.reasoning=(message.reasoning??'')+delta.reasoning;
    for(const piece of delta.tool_calls??[]){
      if(!Number.isInteger(piece?.index)||piece.index<0||piece.index>31)return {error:'bad_index'};
      const call=calls[piece.index]??={id:'',type:'function',function:{name:'',arguments:''}};
      if(piece.id)call.id=piece.id;
      call.function.name+=piece.function?.name??'';
      call.function.arguments+=piece.function?.arguments??'';
    }
    if(typeof delta.content==='string'&&delta.content){
      message.content+=delta.content;
      if(!calls.length)onText(delta.content);
    }
    finish=choice.finish_reason??finish;
  }
  if(!finish)return {error:'cut_off'};
  const tool_calls=calls.filter(Boolean);
  return {finish,usage,message:tool_calls.length?{...message,tool_calls}:message};
}

// One inference attempt. Never logs prompts, replies or credentials.
// fetch waits 10 s for a connection that never opens. Most answers take under 2 s, so after 2.5 s without one the host is
// checked, and an attempt that cannot arrive ends there. A slow answer from a host that can be reached is waited for.
async function infer(c,payload,send,signal,read,dial=send===fetch?reachable:undefined,patience=2500,onText){
  const start=Date.now();
  let allowance;
  const result=(status,extra={})=>({provider:c.provider,model:c.model,ms:Date.now()-start,status,...extra,...(allowance?{allowance}:{})});
  const lost=new AbortController();
  let answered=false;
  const check=dial&&setTimeout(async()=>{if(!await dial(c.url)&&!answered)lost.abort();},patience);
  try{
    const res=await send(c.url,{method:'POST',redirect:'error',signal:AbortSignal.any([lost.signal,AbortSignal.timeout(15000),...(signal?[signal]:[])]),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+c.key},
      body:JSON.stringify({model:c.model,...payload})});
    answered=true;
    // Tokens left in this minute, as the provider says with every answer, also with a refusal.
    const [left,most]=['remaining','limit'].map(k=>Number(res.headers?.get('x-ratelimit-'+k+'-tokens')??NaN));
    if(left>=0&&most>0)allowance={left,most};
    if(!res.ok){
      // Groq rejects a call its model wrote badly. Asking again usually works, unlike other 400s.
      const error=res.status===400?(await res.json().catch(()=>null))?.error:null;
      const repaired=error?.code==='tool_use_failed'&&refused(error.failed_generation);
      if(repaired){const step=read({choices:[{message:{role:'assistant',content:null,tool_calls:[repaired]}}]},{input:null,output:null},result);
        if(step.calls?.[0]?.args)return step;}
      return result(error?.code==='tool_use_failed'?'bad_generation':'http_'+res.status,{retry_after:res.headers.get('retry-after')});
    }
    let body;
    if(payload.stream&&/^text\/event-stream/i.test(res.headers.get('content-type')??'')){
      const {error,finish,message,usage}=await assemble(res.body,onText);
      if(error)return result(error.code==='tool_use_failed'?'bad_generation':'stream_error');
      // Cut at the length limit: a call may miss its end, and text its last words.
      if(finish==='length'&&message.tool_calls)return result('bad_generation');
      body={choices:[{message}],usage,cut:finish==='length'};
    }else body=await res.json();
    const usage={input:body?.usage?.prompt_tokens??null,output:body?.usage?.completion_tokens??null};
    return read(body,usage,result);
  }catch(e){
    return result(lost.signal.aborted?'connection_error':['TimeoutError','AbortError'].includes(e.name)?'timeout':e.name==='SyntaxError'?'invalid_response':'connection_error');
  }finally{clearTimeout(check);}
}

function request(c,{messages,tools},send){
  return infer(c,{messages,tools},send,undefined,(body,usage,result)=>{
    const calls=body?.choices?.[0]?.message?.tool_calls;
    if(!Array.isArray(calls)||calls.length!==1)return result('missing_or_multiple_calls',usage);
    const fn=calls[0]?.function;
    const selected = tools.find(t => t.function.name === fn?.name);
    if(!fn?.name || !selected)return result('unknown_tool',usage);
    let args=fn.arguments;
    try{if(typeof args==='string')args=JSON.parse(args);}catch{return result('bad_json',usage);}
    const parsed = normalizeArgs(args, selected.function.parameters);
    if (!parsed) return result('bad_arguments', usage);
    return result('ok', {
      ...usage, converted: parsed.converted,
      proposal: {name:fn.name, args:parsed.args}
    });
  });
}

// Models often fill unused optional fields with null or "". Here that means not given: the controller reads the
// user's limits from their own words, so none can be lost this way. An empty price or list is still an error.
function withoutBlanks(args,schema){
  if(!args||typeof args!=='object'||Array.isArray(args))return {given:args,blank:[]};
  const blank=Object.keys(args).filter(key=>Object.hasOwn(schema.properties??{},key)&&!(schema.required??[]).includes(key)
    &&(args[key]===null||(args[key]===''&&schema.properties[key].type==='string')));
  return {given:Object.fromEntries(Object.entries(args).filter(([key])=>!blank.includes(key))),blank};
}

function readCall(call,tools){
  const fn=call?.function;
  const base={id:call.id,name:typeof fn?.name==='string'?fn.name:'',args:null,converted:[]};
  const selected=tools.find(t=>t.function.name===fn?.name);
  if(!selected)return {...base,error:'unknown_tool'};
  let args=fn.arguments;
  try{if(typeof args==='string')args=JSON.parse(args||'{}');}catch{return {...base,error:'bad_json'};}
  const {given:filled,blank:empty}=withoutBlanks(args,selected.function.parameters);
  const {given,dropped}=withoutHints(filled,selected.function);
  const blank=[...empty,...dropped];
  const parsed=normalizeArgs(given,selected.function.parameters);
  return parsed?{...base,args:parsed.args,converted:[...blank,...parsed.converted]}:{...base,error:'bad_arguments'};
}

// Taste, heat and kind only say what comes first in a search. A word for them that the list lacks ("tangy" and "spicy") is left
// out, and the rest of the call counts. No limit is lost, because diet, allergens and amounts are read from the person's words.
function withoutHints(args,{name,parameters}){
  if(name!=='search_restaurants'||!args||typeof args!=='object'||Array.isArray(args))return {given:args,dropped:[]};
  const given={...args},dropped=[],{taste,spice,kind}=parameters.properties??{};
  if(taste?.items?.enum&&Array.isArray(given.taste)){
    const known=given.taste.filter(x=>taste.items.enum.includes(x));
    if(known.length<given.taste.length)dropped.push('taste');
    if(known.length)given.taste=known;else delete given.taste;
  }
  for(const [key,field] of [['spice',spice],['kind',kind]])
    if(field?.enum&&typeof given[key]==='string'&&!field.enum.includes(given[key])){dropped.push(key);delete given[key];}
  return {given,dropped};
}

// Llama sometimes writes its call as the whole reply. Only an exact call object counts, and it is
// validated like any other. Text that merely contains JSON stays text.
function writtenCall(text){
  if(!text.startsWith('{')||!text.endsWith('}'))return;
  try{
    const {type,name,parameters,arguments:args,...rest}=JSON.parse(text);
    const input=parameters??args;
    if(typeof name==='string'&&input&&typeof input==='object'&&!Object.keys(rest).length)
      return {function:{name,arguments:JSON.stringify(input)}};
  }catch{}
}

// Groq refuses a whole call over one null in an optional field and sends the call back in the error. It is read like
// any other call, with the same checks. Anything but one complete call object is asked for again.
function refused(text){
  try{
    const call=JSON.parse(text),{name}=call;
    const args=typeof call.arguments==='string'?JSON.parse(call.arguments):call.arguments;
    if(typeof name==='string'&&args&&typeof args==='object'&&!Array.isArray(args))return {function:{name,arguments:JSON.stringify(args)}};
  }catch{}
}

// One step of a conversation: text, or tool calls the caller must still authorize and execute.
// message is the provider's own assistant turn. Return it unchanged with the tool results,
// because Gemini rejects a tool loop whose thought signatures (extra_content) were dropped.
/** @param {{messages: any[], tools: any[], answer?: boolean}} input  answer asks for text instead of another call
 * @param {{env?: NodeJS.ProcessEnv, send?: typeof fetch, signal?: AbortSignal, use?: ReturnType<typeof config>, dial?: (url: string) => Promise<boolean>, patience?: number, onText?: (piece: string) => void}} [options]  use is an already checked provider.
 * onText asks for a stream and gets each piece of text as it arrives. The pieces are unchecked model output: never show them as they are */
export async function converse({messages,tools,answer=false},{env=process.env,send=fetch,signal,use,dial,patience,onText}={}){
  const c=use??config(env.AI_PROVIDER,env);
  return infer(c,{messages,tools,max_tokens:1024,...(answer?{tool_choice:'none'}:{}),...(onText&&streams.has(c.provider)?{stream:true}:{})},send,signal,(body,usage,result)=>{
    const message=body?.choices?.[0]?.message;
    if(!message)return result('invalid_response',usage);
    const text=typeof message.content==='string'?message.content.trim():'';
    const written=!message.tool_calls?.length&&writtenCall(text);
    if(written)message.tool_calls=[written];
    if(!Array.isArray(message.tool_calls)||!message.tool_calls.length)
      return text?result('text',{...usage,text,...(body.cut?{cut:true}:{})}):result('empty',usage);
    const tool_calls=message.tool_calls.map((call,i)=>({...call,type:'function',id:call?.id||'call_'+messages.length+'_'+i,
      function:{...call?.function,arguments:typeof call?.function?.arguments==='string'
        ?call.function.arguments:JSON.stringify(call?.function?.arguments??{})}}));
    const calls=tool_calls.map(call=>readCall(call,tools));
    if(written)calls[0].converted=['written_call',...calls[0].converted];
    return result('calls',{...usage,calls,
      message:{...message,role:'assistant',content:written?'':message.content??'',tool_calls}});
  },dial,patience,onText);
}

// A maximum of two inference attempts. Only opt in for eligible, sanitized data.
export async function propose(input,{env=process.env,send=fetch,allowFallback=false}={}){
  const primary=config(env.AI_PROVIDER,env);
  const backup=allowFallback && env.AI_FALLBACK && env.AI_FALLBACK!==primary.provider
    ? config(env.AI_FALLBACK,env) : null;
  const first=await request(primary,input,send);
  if(!backup||! /^(http_(429|5\d\d)|timeout|connection_error)$/.test(first.status))return first;
  const second=await request(backup,input,send);
  return {...second,previous:{provider:first.provider,status:first.status,ms:first.ms}};
}
