import test from 'node:test';
import assert from 'node:assert/strict';
import {temp,speed,compass,clock,dateLabel,weatherInfo,adaptDashboard,getWeather,getAir,searchPlaces,KATHMANDU} from '../js/weather.js';
const d={mode:'demo',source:'Synthetic',location:{timezone:'Asia/Kathmandu'},current:{time:'2026-12-24T12:30',temperature:24,visibility:10,surface_pressure:864,weather_code:2},hourly:Array.from({length:24},(_,i)=>({time:'2026-12-24T13:00',temperature:25,weather_code:2})),daily:Array.from({length:7},()=>({date:'2026-12-24',max_temperature:27,min_temperature:16,precipitation_sum:3,max_wind_speed:13}))};
test('temperature conversion and missing values',()=>{assert.equal(temp(24,'F'),'75°F');assert.equal(temp(null),'—')});
test('wind units and direction',()=>{assert.equal(speed(12,'mph'),'7 mph');assert.equal(compass(315),'NW')});
test('local clock and dates',()=>{assert.equal(clock('2026-12-24T17:32'),'5:32 PM');assert.equal(dateLabel('2026-12-24',{weekday:'short'}),'Thu')});
test('weather codes',()=>{assert.equal(weatherInfo(0,0).icon,'clear-night');assert.equal(weatherInfo(97).icon,'storm')});
test('normalized FastAPI contract becomes original renderer contract',()=>{let a=adaptDashboard(d);assert.equal(a.sample,true);assert.equal(a.current.temperature_2m,24);assert.equal(a.current.visibility_km,10);assert.equal(a.hourly.time.length,24);assert.equal(a.daily.time.length,7);assert.equal(a.daily.precipitation_sum[0],3)});
test('same origin weather, AQI and search; errors never produce demo data',async()=>{
 const original=globalThis.fetch,urls=[];
 try{globalThis.fetch=async url=>{urls.push(url);return {ok:true,json:async()=>url.pathname.endsWith('air-quality')?{us_aqi:34}:url.pathname.endsWith('locations')?{results:[{name:'Itahari',country:'Nepal'}]}:d}};
 assert.equal((await getWeather(KATHMANDU,undefined,'demo')).current.temperature_2m,24);
 assert.equal(urls[0].pathname,'/api/v1/weather/dashboard');assert.equal(urls[0].searchParams.get('mode'),'demo');
 assert.equal(await getAir(KATHMANDU,undefined,'live'),34);assert.equal((await searchPlaces('Itahari',undefined,'demo'))[0].country,'Nepal');
 assert.ok(urls.every(url=>url.origin==='http://127.0.0.1:8000'));
 globalThis.fetch=async()=>({ok:false,status:503,json:async()=>({detail:'Weather unavailable'})});
 await assert.rejects(getWeather(KATHMANDU,undefined,'live'),/Weather unavailable/);
 }finally{globalThis.fetch=original}
});
