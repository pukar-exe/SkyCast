// API and weather utilities. All API values are requested in standard metric units.
export const KATHMANDU={name:'Kathmandu',country:'Nepal',latitude:27.7172,longitude:85.324};
export const POPULAR=[KATHMANDU,{name:'Itahari',country:'Nepal',latitude:26.6667,longitude:87.2833},{name:'Pokhara',country:'Nepal',latitude:28.2096,longitude:83.9856},{name:'London',country:'United Kingdom',latitude:51.5072,longitude:-0.1276},{name:'Tokyo',country:'Japan',latitude:35.6762,longitude:139.6503}];
// The same FastAPI origin serves both HTML and JSON. No direct weather calls.
export const getMode=()=>{try{return localStorage.getItem('skycast-mode')==='live'?'live':'demo'}catch{return 'demo'}};
export const setMode=mode=>{try{localStorage.setItem('skycast-mode',mode)}catch{}};
export async function request(path, params={}, signal){
  const u=new URL(path,globalThis.location?.origin||'http://127.0.0.1:8000');
  Object.entries(params).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,String(v))});
  const controller=new AbortController();
  const abort=()=>controller.abort(); if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,60000);
  try{const response=await fetch(u,{signal:controller.signal});const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Backend returned '+response.status);
    return data;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
export async function getWeather(place, signal, mode=getMode()){
  const d=await request('/api/v1/weather/dashboard',{latitude:place.latitude,longitude:place.longitude,mode},signal);
  return adaptDashboard(d);
}
// Adapter preserves the original DOM renderer and its array-oriented contract.
export function adaptDashboard(d){
  if(!d.current?.time||d.hourly?.length!==24||d.daily?.length!==7)throw new Error('Incomplete forecast from SkyCast backend');
  const c=d.current,h=d.hourly,y=d.daily,arr=(rows,key)=>rows.map(r=>r[key]);
  return {sample:d.mode==='demo',source:d.source,timezone:d.location.timezone,current:{
    time:c.time,temperature_2m:c.temperature,apparent_temperature:c.feels_like,relative_humidity_2m:c.humidity,
    wind_speed_10m:c.wind_speed,wind_direction_10m:c.wind_direction_degrees,surface_pressure:c.surface_pressure,
    visibility_km:c.visibility,precipitation:c.precipitation,is_day:c.is_day,weather_code:c.weather_code},
    hourly:{time:arr(h,'time'),temperature_2m:arr(h,'temperature'),weather_code:arr(h,'weather_code'),is_day:arr(h,'is_day'),precipitation_probability:arr(h,'precipitation_probability')},
    daily:{time:arr(y,'date'),weather_code:arr(y,'weather_code'),temperature_2m_max:arr(y,'max_temperature'),temperature_2m_min:arr(y,'min_temperature'),
      sunrise:arr(y,'sunrise'),sunset:arr(y,'sunset'),precipitation_probability_max:arr(y,'precipitation_probability'),precipitation_sum:arr(y,'precipitation_sum'),wind_speed_10m_max:arr(y,'max_wind_speed')}};
}
export async function getAir(place,signal,mode=getMode()){
  const d=await request('/api/v1/weather/air-quality',{latitude:place.latitude,longitude:place.longitude,mode},signal);
  return d.us_aqi??null;
}
export async function searchPlaces(query,signal,mode=getMode()){
  const d=await request('/api/v1/locations',{q:query,count:8,mode},signal);
  return (d.results||[]).map(p=>({...p,region:p.admin1||''}));
}
export const valid=n=>typeof n==='number'&&Number.isFinite(n);
export const fmt=(v,suffix='',digits=0)=>valid(v)?v.toFixed(digits)+suffix:'—';
export function temperature(c,unit='C'){return valid(c)?Math.round(unit==='F'?c*9/5+32:c):null}
export function temp(c,unit='C',suffix=true){const n=temperature(c,unit);return n===null?'—':n+'°'+(suffix?unit:'')}
export function speed(kmh,unit='kmh'){if(!valid(kmh))return '—';return unit==='mph'?fmt(kmh/1.609344,' mph'):unit==='ms'?fmt(kmh/3.6,' m/s',1):fmt(kmh,' km/h')}
export function compass(deg){return valid(deg)?['N','NE','E','SE','S','SW','W','NW'][Math.round(((deg%360)+360)%360/45)%8]:'—'}
export function clock(iso){if(typeof iso!=='string'||!iso.includes('T'))return '—';const [h,m]=iso.split('T')[1].split(':').map(Number);return Number.isFinite(h)&&Number.isFinite(m)?(h%12||12)+':'+String(m).padStart(2,'0')+' '+(h>=12?'PM':'AM'):'—'}
export function dateLabel(iso,options){if(typeof iso!=='string')return '—';const d=new Date(iso.slice(0,10)+'T12:00:00Z');return Number.isNaN(d.valueOf())?'—':new Intl.DateTimeFormat('en-US',{...options,timeZone:'UTC'}).format(d)}
export function weatherInfo(code,isDay=1){
  if(code===0)return {name:isDay?'Clear sky':'Clear night',icon:isDay?'sun':'clear-night'};
  if(code===1||code===2)return {name:code===1?'Mostly clear':'Partly cloudy',icon:isDay?'partly':'night'};
  if(code===3)return {name:'Overcast',icon:'cloud'};
  if([45,48].includes(code))return {name:'Foggy',icon:'fog'};
  if([51,53,55,56,57].includes(code))return {name:'Drizzle',icon:'rain'};
  if([61,63,65,66,67,80,81,82].includes(code))return {name:'Rain',icon:'rain'};
  if([71,73,75,77,85,86].includes(code))return {name:'Snow',icon:'snow'};
  if([95,96,97,99].includes(code))return {name:'Thunderstorms',icon:'storm'};
  return {name:'Weather unavailable',icon:'unknown'};
}
export function iconHTML(code,isDay=1){const {icon}=weatherInfo(code,isDay);return '<span class="wx wx-'+icon+'" aria-hidden="true"><span class="sun"></span><span class="moon"></span><span class="cloud"></span><span class="drops"><i></i><i></i><i></i></span><span class="bolt"></span><span class="flakes">❄ ❄</span><span class="fog"></span></span>'}
export function hourlyIndex(data){const t=data.current.time;let index=data.hourly.time.findIndex(h=>h>=t);if(index<0)index=0;return index}
export function aqiLabel(v){if(!valid(v))return 'Unavailable';return Math.round(v)+' · '+(v<=50?'Good':v<=100?'Moderate':v<=150?'Sensitive groups':v<=200?'Unhealthy':v<=300?'Very unhealthy':'Hazardous')}
