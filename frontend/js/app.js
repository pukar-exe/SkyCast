import {createBackgroundController} from './background.js';
import {KATHMANDU,POPULAR,getWeather,getAir,searchPlaces,valid,fmt,temperature,temp,speed,compass,clock,dateLabel,weatherInfo,iconHTML,hourlyIndex,aqiLabel,getMode,setMode} from './weather.js';
const $=id=>document.getElementById(id);
function read(key,fallback){try{return JSON.parse(localStorage.getItem('skycast-'+key))??fallback}catch{return fallback}}
function store(key,value){try{localStorage.setItem('skycast-'+key,JSON.stringify(value))}catch{/* Private browsing may disable storage. */}}
const prefs={theme:'dark',temp:'C',wind:'kmh',...read('preferences',{})};
if(!['dark','light'].includes(prefs.theme))prefs.theme='dark';
if(!['C','F'].includes(prefs.temp))prefs.temp='C';
if(!['kmh','mph','ms'].includes(prefs.wind))prefs.wind='kmh';
let mode=getMode();
let saved=read('favorites',[]);if(!Array.isArray(saved))saved=[];
function previousPlace(){try{const value=JSON.parse(sessionStorage.getItem('skycast-place-'+mode)||'null');if(value&&value.country&&Number.isFinite(value.latitude)&&Number.isFinite(value.longitude))return value}catch{}return {...KATHMANDU}}
let place=previousPlace(),data=null,aqi=null,controller=null,currentRequest=0,searchController=null,expanded=false,map=null,marker=null;
const key=p=>Number(p.latitude).toFixed(4)+','+Number(p.longitude).toFixed(4);
const name=p=>[p.name,p.country].filter(Boolean).join(', ');
const backgrounds=createBackgroundController(document);

function set(id,value){$(id).textContent=value}
function status(message,state='loading',retry=false){set('statusText',message);$('status').dataset.state=state;$('retryBtn').hidden=!retry}
function applyPrefs(){document.documentElement.dataset.theme=prefs.theme;$('lightBtn').setAttribute('aria-pressed',String(prefs.theme==='light'));$('darkBtn').setAttribute('aria-pressed',String(prefs.theme==='dark'));$('tempUnit').value=prefs.temp;$('windUnit').value=prefs.wind;$('themeSelect').value=prefs.theme;store('preferences',prefs)}
function setTheme(theme){prefs.theme=theme;applyPrefs();if(data)render()}
function updateFavorite(){const active=saved.some(p=>key(p)===key(place));$('favoriteBtn').textContent=active?'★':'☆';$('favoriteBtn').setAttribute('aria-pressed',String(active));$('favoriteBtn').setAttribute('aria-label',active?'Remove saved location':'Save location')}
function clearForecast(){
  $('currentTemp').innerHTML='—<span>°'+prefs.temp+'</span>';set('condition','Loading forecast');set('feels','Feels like —');set('localTime','Local forecast time');set('sourceLabel',mode==='demo'?'DEMO · Synthetic':'SkyCast API');
  ['todayHigh','todayLow','humidity','windSpeed','windDirection','visibility','pressure','maxTemp','minTemp','sunrise','sunset','aqi'].forEach(id=>set(id,'—'));
  $('mainIcon').innerHTML=iconHTML(null);placeholderCards()
}
function placeholderCards(){
  $('hourlyForecast').innerHTML=Array.from({length:expanded?24:8},()=>'<div class="forecast-tile"><span class="time">—</span>'+iconHTML(null)+'<strong>—</strong><span class="rain-chance"></span></div>').join('');
  $('dailyForecast').innerHTML=Array.from({length:7},()=>'<div class="forecast-tile"><span class="time">—</span><span class="date">—</span>'+iconHTML(null)+'<strong>—</strong></div>').join('');
}
async function loadWeather(next=place){
  const id=++currentRequest;controller?.abort();controller=new AbortController();const signal=controller.signal;
  place={...next};if(place.country)try{sessionStorage.setItem('skycast-place-'+mode,JSON.stringify(place))}catch{}data=null;aqi=null;backgrounds.select(place);set('placeName',name(place));updateFavorite();clearForecast();status('Loading forecast for '+name(place)+'…');updateMap();
  try{
    const result=await getWeather(place,signal,mode);if(id!==currentRequest)return;
    data=result;backgrounds.weather(data);status(data.sample?'DEMO · Synthetic weather — not live':'LIVE · Model-based weather estimates',data.sample?'demo':'live');render();
    if(!data.sample)getAir(place,signal,mode).then(v=>{if(id===currentRequest){aqi=v;set('aqi',aqiLabel(aqi))}}).catch(()=>{if(id===currentRequest)set('aqi','Unavailable')});
  }catch(e){
    if(id!==currentRequest)return;
    status((mode==='demo'?'Demo unavailable: ':'Live request failed: ')+e.message,'error',true);
    set('condition','Forecast unavailable');set('sourceLabel',mode==='demo'?'DEMO · No data':'LIVE · No data');set('aqi','Unavailable');
  }
}
function render(){
  const c=data.current,d=data.daily,h=data.hourly,i=hourlyIndex(data),hi=d.temperature_2m_max?.[0],lo=d.temperature_2m_min?.[0],t=temperature(c.temperature_2m,prefs.temp);
  $('currentTemp').innerHTML=(t===null?'—':t)+'<span>°'+prefs.temp+'</span>';
  $('mainIcon').innerHTML=iconHTML(c.weather_code,c.is_day);set('condition',weatherInfo(c.weather_code,c.is_day).name);set('feels','Feels like '+temp(c.apparent_temperature,prefs.temp));
  set('todayHigh',temp(hi,prefs.temp));set('todayLow',temp(lo,prefs.temp));set('maxTemp',temp(hi,prefs.temp));set('minTemp',temp(lo,prefs.temp));
  set('humidity',fmt(c.relative_humidity_2m,'%'));set('windSpeed',speed(c.wind_speed_10m,prefs.wind));set('windDirection',compass(c.wind_direction_10m));
  const vis=c.visibility_km;set('visibility',valid(vis)?fmt(vis,' km',vis<10?1:0):'—');set('pressure',fmt(c.surface_pressure,' hPa'));
  set('sunrise',clock(d.sunrise?.[0]));set('sunset',clock(d.sunset?.[0]));set('aqi',data.sample?'Not in demo':aqiLabel(aqi));
  set('localTime',dateLabel(c.time,{weekday:'short',month:'short',day:'numeric'})+' · '+clock(c.time)+' local');set('sourceLabel',data.sample?'DEMO · Synthetic data only':'LIVE · Open-Meteo via SkyCast API');
  renderHourly();renderDaily();updateMap();
}
function renderHourly(){
  const h=data?.hourly;if(!h)return;const start=hourlyIndex(data),end=Math.min(start+(expanded?24:8),h.time.length);
  let html='';for(let i=start;i<end;i++){
    const hour=clock(h.time[i]).replace(':00',''),rain=h.precipitation_probability?.[i];
    html+='<div class="forecast-tile" title="'+weatherInfo(h.weather_code?.[i],h.is_day?.[i]).name+'"><span class="time">'+hour+'</span>'+iconHTML(h.weather_code?.[i],h.is_day?.[i])+'<strong>'+temp(h.temperature_2m?.[i],prefs.temp)+'</strong><span class="rain-chance">'+(valid(rain)&&rain>0?'Rain '+rain+'%':'')+'</span></div>';
  }
  $('hourlyForecast').innerHTML=html;
}
function renderDaily(){
  const d=data.daily;$('dailyForecast').innerHTML=d.time.slice(0,7).map((date,i)=>'<button class="forecast-tile" data-day="'+i+'" aria-label="'+dateLabel(date,{weekday:'long',month:'long',day:'numeric'})+', '+weatherInfo(d.weather_code?.[i]).name+', high '+temp(d.temperature_2m_max?.[i],prefs.temp)+', low '+temp(d.temperature_2m_min?.[i],prefs.temp)+'"><span class="time">'+dateLabel(date,{weekday:'short'})+'</span><span class="date">'+dateLabel(date,{month:'short',day:'numeric'})+'</span>'+iconHTML(d.weather_code?.[i])+'<strong>'+temp(d.temperature_2m_max?.[i],prefs.temp,false)+' <span class="low">/ '+temp(d.temperature_2m_min?.[i],prefs.temp,false)+'</span></strong></button>').join('');
}
function openDialog(id){document.querySelectorAll('dialog[open]').forEach(d=>d.close());$(id).showModal()}
function showDay(index){
  if(!data)return;const d=data.daily;set('dayTitle',dateLabel(d.time[index],{weekday:'long',month:'long',day:'numeric'}));
  const rows=[['Condition',weatherInfo(d.weather_code?.[index]).name],['High',temp(d.temperature_2m_max?.[index],prefs.temp)],['Low',temp(d.temperature_2m_min?.[index],prefs.temp)],['Rain probability',fmt(d.precipitation_probability_max?.[index],'%')],['Precipitation',fmt(d.precipitation_sum?.[index],' mm',1)],['Max wind',speed(d.wind_speed_10m_max?.[index],prefs.wind)],['Sunrise',clock(d.sunrise?.[index])],['Sunset',clock(d.sunset?.[index])]];
  $('dayDetails').innerHTML=(data.sample?'<p class="modal-note">Illustrative example — not live weather.</p>':'')+'<div class="day-detail-grid">'+rows.map(([a,b])=>'<div><span>'+a+'</span><strong>'+b+'</strong></div>').join('')+'</div>';openDialog('dayDialog');
}
function choice(p,container){
  const b=document.createElement('button');b.className='location-choice';b.type='button';
  const strong=document.createElement('strong');strong.textContent=p.name;const detail=document.createElement('span');detail.textContent=[p.region,p.country].filter(Boolean).join(', ')||'Selected map location';b.append(strong,detail);
  b.addEventListener('click',()=>{$('searchDialog').close();loadWeather(p)});container.append(b);
}
function renderLists(){const list=$('savedList');list.replaceChildren();if(saved.length)saved.forEach(p=>choice(p,list));else{const p=document.createElement('p');p.className='empty-note';p.textContent='No saved locations. Tap the star beside a city to save it.';list.append(p)}
  $('popularList').replaceChildren();POPULAR.forEach(p=>choice(p,$('popularList')));
}
function openSearch(){searchController?.abort();searchController=null;renderLists();$('searchResults').replaceChildren();set('searchStatus','');$('cityInput').value='';openDialog('searchDialog');$('cityInput').focus()}
async function doSearch(query){
  query=query.trim();searchController?.abort();if(query.length<2){searchController=null;$('searchResults').replaceChildren();set('searchStatus','Enter at least two characters.');return}
  searchController=new AbortController();const current=searchController;
  $('searchResults').replaceChildren();set('searchStatus','Searching…');
  try{const places=await searchPlaces(query,current.signal,mode);if(current!==searchController)return;set('searchStatus',places.length?'Select the correct location.':'No matches. Try a different spelling.');places.forEach(p=>choice(p,$('searchResults')))}
  catch{if(current!==searchController)return;const q=query.toLowerCase();const matches=POPULAR.filter(p=>name(p).toLowerCase().includes(q));set('searchStatus',matches.length?'Search service unavailable. Showing built-in locations.':'Search service unavailable. Try again or choose a popular destination.');matches.forEach(p=>choice(p,$('searchResults')))}
}
function locate(){
  if(mode==='demo'){status('Switch to LIVE mode to use device location.','demo');return}
  if(!window.confirm('Use your approximate location? SkyCast will request browser permission and send rounded coordinates to Open-Meteo.'))return;
  if(!navigator.geolocation){status('Geolocation is not supported on this device. Search for a city instead.','error');return}
  $('geoBtn').disabled=true;status('Waiting for location permission…');
  navigator.geolocation.getCurrentPosition(({coords})=>{$('geoBtn').disabled=false;loadWeather({name:'My location',country:'',latitude:Math.round(coords.latitude*10)/10,longitude:Math.round(coords.longitude*10)/10})},()=>{$('geoBtn').disabled=false;status('Location permission unavailable. Search for a city instead.','error',true)},{enableHighAccuracy:false,timeout:10000,maximumAge:120000});
}
const loadedScripts=new Map();
function script(url){if(loadedScripts.has(url))return loadedScripts.get(url);const promise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=url;const timer=setTimeout(()=>{s.remove();reject(new Error('Library timed out'))},12000);s.onload=()=>{clearTimeout(timer);resolve()};s.onerror=()=>{clearTimeout(timer);s.remove();reject(new Error('Library unavailable'))};document.head.append(s)});loadedScripts.set(url,promise);promise.catch(()=>loadedScripts.delete(url));return promise}
async function showMap(){
  openDialog('mapDialog');set('mapMessage','Loading map…');
  try{if(!document.querySelector('#leafletCSS')){const link=document.createElement('link');link.id='leafletCSS';link.rel='stylesheet';link.href='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';document.head.append(link)}
    await script('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js');if(!$('mapDialog').open)return;
    if(!map){map=window.L.map('map').setView([place.latitude,place.longitude],7);const tiles=window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});tiles.on('tileerror',()=>set('mapMessage','Some map tiles could not load. You can still search for a city.'));tiles.addTo(map);map.on('click',e=>{if(mode==='demo'){set('mapMessage','Switch to LIVE mode for arbitrary map locations; demo supports preset cities.');return}loadWeather({name:'Map location',country:'',latitude:e.latlng.lat,longitude:e.latlng.lng})});}
    if(!map._skyResize&&typeof ResizeObserver!=='undefined'){map._skyResize=new ResizeObserver(()=>{if($('mapDialog').open)map.invalidateSize({pan:false})});map._skyResize.observe($('map'));}map.invalidateSize();map.setView([place.latitude,place.longitude],7);updateMap();set('mapMessage','Click a point to load its forecast. Basemap labels follow local language where English is unavailable.');
  }catch{set('mapMessage','Map library unavailable. Use Search city to explore locations.')}
}
function updateMap(){
  if(!map)return;const coord=[place.latitude,place.longitude];if(marker){map.closePopup();marker.remove();}marker=window.L.circleMarker(coord,{radius:12,color:'#e2efff',weight:3,fillColor:'#3878f6',fillOpacity:1}).addTo(map);
  const c=data?.current,metric=$('mapMetric').value;let value='Loading or unavailable';
  if(c){value=metric==='wind'?speed(c.wind_speed_10m,prefs.wind):metric==='rain'?fmt(c.precipitation,' mm',1):temp(c.temperature_2m,prefs.temp);if(data.sample)value+=' (example only)'}
  const popup=document.createElement('div');const label=document.createElement('strong');label.textContent=name(place);const detail=document.createElement('div');detail.textContent=value;popup.append(label,detail);marker.bindPopup(popup).openPopup();map.panTo(coord);
}
$('homeBtn').onclick=()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());if(expanded)setExpanded(false);window.scrollTo({top:0,behavior:'smooth'})};document.querySelector('.brand').onclick=e=>{e.preventDefault();$('homeBtn').click()};
['headerSearch','locationBtn'].forEach(id=>$(id).onclick=openSearch);
['aboutBtn','footerAbout'].forEach(id=>$(id).onclick=()=>openDialog('aboutDialog'));
$('settingsBtn').onclick=()=>openDialog('settingsDialog');
$('lightBtn').onclick=()=>setTheme('light');$('darkBtn').onclick=()=>setTheme('dark');$('themeSelect').onchange=e=>setTheme(e.target.value);
$('tempUnit').onchange=e=>{prefs.temp=e.target.value;applyPrefs();if(data)render();else clearForecast()};
$('windUnit').onchange=e=>{prefs.wind=e.target.value;applyPrefs();if(data)render()};
$('geoBtn').onclick=locate;$('retryBtn').onclick=()=>loadWeather();$('refreshBtn').onclick=()=>{$('settingsDialog').close();loadWeather()};
$('favoriteBtn').onclick=()=>{const index=saved.findIndex(p=>key(p)===key(place));if(index>=0)saved.splice(index,1);else saved.push({...place});store('favorites',saved);updateFavorite();renderLists()};
$('cityForm').onsubmit=e=>{e.preventDefault();doSearch($('cityInput').value)};
function setExpanded(value){expanded=value;$('hourlyBtn').textContent=expanded?'Show Less ‹':'Next 24h ›';$('hourlyBtn').setAttribute('aria-expanded',String(expanded));$('hourlyForecast').classList.toggle('expanded',expanded);if(data)renderHourly();else placeholderCards();if(!expanded)$('hourlyForecast').scrollLeft=0}
$('hourlyBtn').onclick=()=>setExpanded(!expanded);
$('dailyForecast').onclick=e=>{const tile=e.target.closest('[data-day]');if(tile)showDay(Number(tile.dataset.day))};
$('exploreBtn').onclick=showMap;$('mapSearchBtn').onclick=openSearch;$('mapMetric').onchange=updateMap;
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){e.preventDefault();openSearch()}});
$('dataMode').value=mode;
$('dataMode').onchange=e=>{mode=e.target.value;setMode(mode);loadWeather(previousPlace())};
applyPrefs();renderLists();loadWeather();
