import {SUPABASE_URL,SUPABASE_ANON_KEY,PROJECT_SLUG} from './supabase-public.js';

export const CONFIG=Object.freeze({
  twitter_url:'',telegram_url:'',community_url:'',dexscreener_url:'',
  twitter_icon_url:'',telegram_icon_url:'',community_icon_url:'',
  contract_address:'6i1z27nNKiycr5Y5oQnPgpe74ULdRhGxn7rDQFxBpump',buy_platform:'',chart_platform:'',title:'',description:'',
  connection_status:'',chain:'',pair_label:'DROID | Anthropic',
});

// URL dari admin: hanya https tanpa kredensial. null kalau tidak valid.
export function httpsUrl(value){
  if(typeof value!=='string'||!value.trim())return null;
  try{
    const url=new URL(value.trim());
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;
  }catch{return null;}
}

export function validateConfig(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('config.js: invalid settings.');
  const config={};
  for(const [key,fallback] of Object.entries(CONFIG)){
    const value=input[key]??fallback;
    if(typeof value!=='string')throw Error(`config.js: ${key} must be text.`);
    config[key]=value.trim();
  }
  if(config.contract_address&&!/^(?:0x[\da-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(config.contract_address))
    throw Error('config.js: CA must be an EVM or Solana address.');
  for(const key of ['twitter_url','telegram_url','community_url','dexscreener_url']){
    if(config[key]&&!httpsUrl(config[key]))
      throw Error(`config.js: ${key} must use HTTPS without credentials.`);
  }
  // ikon opsional: yang tidak valid dikosongkan (ikon default dipakai), tidak menggagalkan boot
  for(const key of ['twitter_icon_url','telegram_icon_url','community_icon_url'])
    config[key]=httpsUrl(config[key])||'';
  // link tambahan: entri tanpa label/URL https dibuang
  config.social_links=Object.freeze((Array.isArray(input.social_links)?input.social_links:[])
    .filter(l=>l&&typeof l==='object'&&typeof l.label==='string'&&l.label.trim()&&httpsUrl(l.url))
    .slice(0,8)
    .map(l=>Object.freeze({label:l.label.trim().slice(0,40),url:httpsUrl(l.url),icon_url:httpsUrl(l.icon_url)||''})));
  return Object.freeze(config);
}

// Builder sama dengan admin-melly/lib/platforms.ts; CA selalu di-encode.
const BUY_BUILDERS={
  float:ca=>'https://www.floatlaunch.xyz/tokens/'+ca,
  pumpfun:ca=>'https://pump.fun/coin/'+ca,
  stonkfun:ca=>'https://www.stonkfun.xyz/token/'+ca,
  jup:ca=>'https://jup.ag/swap/SOL-'+ca,
  raydium:ca=>'https://raydium.io/swap/?inputMint=sol&outputMint='+ca,
  axiom:ca=>'https://axiom.trade/t/'+ca,
  bullx:ca=>'https://bullx.io/terminal?chainId=1399811149&address='+ca,
  pons:ca=>'https://www.ponsfamily.com/launchpad/'+ca,
  uniswap:(ca,chain)=>'https://app.uniswap.org/swap?outputCurrency='+ca+'&chain='+encodeURIComponent(chain),
  pancakeswap:ca=>'https://pancakeswap.finance/swap?outputCurrency='+ca,
};
export const BUY_PLATFORM_IDS=Object.freeze(Object.keys(BUY_BUILDERS));

export function getBuyUrl(config){
  const ca=config.contract_address, platform=config.buy_platform;
  if(!ca||typeof platform!=='string'||!platform)return null;
  const enc=encodeURIComponent(ca);
  if(platform.startsWith('custom:')){
    const template=platform.slice('custom:'.length);
    return template.includes('{CA}')?httpsUrl(template.replaceAll('{CA}',enc)):null;
  }
  const build=Object.hasOwn(BUY_BUILDERS,platform)?BUY_BUILDERS[platform]:null;
  return build?httpsUrl(build(enc,config.chain||'solana')):null;
}

// Logo grafik: kolom chart_platform (pilihan admin, tersimpan walau CA kosong);
// fallback ke hostname dexscreener_url tanpa "www." untuk data lama.
const CHART_HOSTS={'dexscreener.com':'dexscreener','birdeye.so':'birdeye','axiom.trade':'axiom',
  'photon-sol.tinyastro.io':'photon','geckoterminal.com':'geckoterminal'};
export const CHART_PLATFORM_IDS=Object.freeze(Object.values(CHART_HOSTS));
export function getChartBrand(url,platform){
  if(typeof platform==='string'&&CHART_PLATFORM_IDS.includes(platform))return platform;
  const safe=httpsUrl(url);
  return safe?CHART_HOSTS[new URL(safe).hostname.replace(/^www\./,'')]||null:null;
}

// SITE: local settings (no Supabase). Put the CA in contract_address at go-live.
export const SITE={
  chain:'solana',
  twitter_url:'https://x.com/justdroid',
  community_url:'',
  telegram_url:'',
  contract_address:'6i1z27nNKiycr5Y5oQnPgpe74ULdRhGxn7rDQFxBpump',
  buy_platform:'pumpfun',
  chart_platform:'dexscreener',
  dexscreener_url:'',
  connection_status:'',
};

export async function loadProjectConfig(){
  const c={...SITE};
  if(c.contract_address&&!c.dexscreener_url)c.dexscreener_url='https://dexscreener.com/solana/'+c.contract_address;
  return validateConfig(c);
}
