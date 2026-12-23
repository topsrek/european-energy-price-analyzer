/**
 * Inline script for index.html that starts the downloads a page will need while the main bundle
 * is still loading: the route's chunks and its price files. Without it they load one after the
 * other (HTML, main bundle, page chunk, prices).
 *
 * The started price requests are picked up by `takeEarlyResponse` in src/utils/price-download.ts.
 * The rules here mirror src/config/regions.ts, needsFullHistory and readInitialDataResolution;
 * src/utils/early-load.test.ts keeps them in step.
 */
export interface EarlyLoadConfig {
  dataBaseUrl: string;
  regionCodes: string[];
  /** Regions with a file of only the recent hourly prices (`hourlyRecent`). */
  recentRegionCodes: string[];
  /** Chunk URLs of the country page and the comparison page (empty in dev). */
  chunks: { region: string[]; compare: string[] };
}

export const EARLY_LOAD_REGION_CODES = ['at', 'de-lu', 'fr'];
export const EARLY_LOAD_RECENT_REGION_CODES = ['at'];

export const earlyLoadScript = (config: EarlyLoadConfig): string => {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return `(function(c){try{
var page=location.pathname.replace(/^\\/+|\\/+$/g,'').toLowerCase(),q=new URLSearchParams(location.search),codes;
if(c.regionCodes.indexOf(page)>=0)codes=[page];
else if(page==='compare'){var wanted=(q.get('regions')||'').toLowerCase().split(',').map(function(s){return s.trim()});
codes=c.regionCodes.filter(function(r){return wanted.indexOf(r)>=0});if(!codes.length)codes=c.regionCodes}
else return;
(page==='compare'?c.chunks.compare:c.chunks.region).forEach(function(href){var l=document.createElement('link');l.rel='modulepreload';l.crossOrigin='';l.href=href;document.head.appendChild(l)});
var res=q.get('resolution');
if(res!=='15min'&&res!=='interval'&&res!=='hourly'){res=null;try{res=localStorage.getItem('eepa.dataResolution')}catch(e){}}
var suffix=res==='15min'||res==='interval'?'_15min':'',early=window.__eepaEarlyPrices={},start=q.get('start'),
recent=!suffix&&(start===null||start>=new Date(Date.now()-370*864e5).toISOString().slice(0,10));
codes.forEach(function(r){var u=c.dataBaseUrl+'/api/'+r+'_electricity_prices'+(recent&&c.recentRegionCodes.indexOf(r)>=0?'_recent':suffix)+'.bin',p=fetch(u);p.catch(function(){});early[u]=p});
}catch(e){}})(${json})`;
};
