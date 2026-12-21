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

async function request(c,{messages,tools},send){
  const start=Date.now();
  const result=(status,extra={})=>({provider:c.provider,model:c.model,ms:Date.now()-start,status,...extra});
  try{
    const res=await send(c.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+c.key},
      body:JSON.stringify({model:c.model,messages,tools})});
    if(!res.ok)return result('http_'+res.status,{retry_after:res.headers.get('retry-after')});
    const body=await res.json();
    const calls=body?.choices?.[0]?.message?.tool_calls;
    const usage={input:body?.usage?.prompt_tokens??null,output:body?.usage?.completion_tokens??null};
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
  }catch(e){
    return result(e.name==='TimeoutError'?'timeout':e.name==='SyntaxError'?'invalid_response':'connection_error');
  }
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
