import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherTheme,localPhase,imageBucket,publicPlace,selectPage,validateImage,findLocationImage,createBackgroundController} from '../js/background.js';
const kath={name:'Kathmandu',country:'Nepal',latitude:27.7172,longitude:85.324};
const tokyo={name:'Tokyo',country:'Japan',latitude:35.6762,longitude:139.6503};
const page=(p,image='Example city panorama.jpg')=>({title:p.name,pageimage:image,coordinates:[{lat:p.latitude,lon:p.longitude}]});
const image=(file='city.jpg')=>({thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/'+file,descriptionurl:'https://commons.wikimedia.org/wiki/File:'+file,mime:'image/jpeg',width:2400,height:1400,extmetadata:{Artist:{value:'Example photographer'},LicenseShortName:{value:'CC BY-SA 4.0'},LicenseUrl:{value:'https://creativecommons.org/licenses/by-sa/4.0/'}}});
const response=pages=>({ok:true,json:async()=>({query:{pages}})});
const tick=()=>new Promise(r=>setTimeout(r,10));
test('all weather codes map to an illustrative visual treatment',()=>{
 for(const [code,style] of [[0,'sunny'],[1,'sunny'],[2,'partly'],[3,'overcast'],[45,'fog'],[51,'rain'],[65,'heavy-rain'],[95,'storm'],[73,'snow'],[null,'unknown']])assert.equal(weatherTheme(code),style)
});
test('local phase respects source local clock, sunrise/sunset, and is_day',()=>{
 const f=(time,is_day)=>({current:{time:'2024-08-01T'+time,is_day},daily:{sunrise:['2024-08-01T06:00'],sunset:['2024-08-01T18:30']}});
 assert.equal(localPhase(f('05:45',0)),'sunrise');assert.equal(localPhase(f('12:00',1)),'day');assert.equal(localPhase(f('18:50',0)),'sunset');assert.equal(localPhase(f('23:10',0)),'night');assert.equal(localPhase(null),'unknown');
});
test('all ten target widths and high-DPR buckets capped at 2560',()=>{
 assert.deepEqual([320,360,390,430,768,1024,1366,1920,2560,3840].map(w=>imageBucket(w,1)),[640,640,640,640,1024,1024,1600,2560,2560,2560]);
 assert.equal(imageBucket(390,2),1024);assert.equal(imageBucket(390,3),1024)
});
test('identically named distant locations and name/flag mismatches are rejected',()=>{
 assert.equal(selectPage(kath,[{...page(kath),coordinates:[{lat:50,lon:-20}]}]),null);assert.equal(selectPage(kath,[page(tokyo)]),null);assert.equal(selectPage(kath,[page(kath,'Flag of Kathmandu.png')]),null);assert.ok(selectPage(kath,[page(kath)]));
});
test('only eligible licensed landscape images and safe source URLs admitted',()=>{
 assert.equal(validateImage(image()).license,'CC BY-SA 4.0');assert.equal(validateImage({...image(),thumburl:'https://example.com/pic.jpg'}),null);
 assert.equal(validateImage({...image(),extmetadata:{LicenseShortName:{value:'All rights reserved'}}}),null);assert.equal(validateImage({...image(),height:3000}),null)
});
test('public city lookup uses no coordinates in external query; private locations skip it',async()=>{
 let called=[];const fake=async url=>{called.push(url);return called.length===1?response([page(kath)]):response([{imageinfo:[image()]}])};
 assert.ok(await findLocationImage(kath,640,undefined,fake));assert.equal(called.length,2);
 for(const url of called){assert.ok(!url.toString().includes('27.7172'));assert.ok(!url.toString().includes('85.324'))}
 assert.equal(await findLocationImage({name:'My location',country:'',latitude:27,longitude:85},640,undefined,fake),null);assert.equal(called.length,2);assert.equal(publicPlace({name:'Map location',country:''}),false)
});
function fakeDOM(){
 const layers=[{style:{},classList:{toggle(){}}},{style:{},classList:{toggle(){}}}];
 const credit={replaceChildren(){this.textContent=''},append(...v){this.children=(this.children||[]).concat(v)},textContent:''};
 const doc={body:{dataset:{}},querySelectorAll:()=>layers,getElementById:()=>credit,createTextNode:x=>x,createElement:()=>({})};
 return {doc,layers,credit};
}
class FakeImage{set src(v){if(v)queueMicrotask(()=>this.onload?.())}}
test('rapid city switches cannot overwrite the newest image, even if fetch ignores cancellation',async()=>{
 const {doc,layers}=fakeDOM();let release;
 const fetcher=async url=>{
  if(url.hostname==='en.wikipedia.org'){
   if(url.searchParams.get('gsrsearch').startsWith('Kathmandu'))return await new Promise(r=>release=()=>r(response([page(kath,'Kathmandu.jpg')])));
   return response([page(tokyo,'Tokyo.jpg')]);
  }
  return response([{imageinfo:[image(url.searchParams.get('titles').includes('Tokyo')?'tokyo.jpg':'kathmandu.jpg')]}]);
 };
 const b=createBackgroundController(doc,{fetcher,ImageCtor:FakeImage,viewport:()=>({width:390,dpr:1})});
 b.select(kath);b.select(tokyo);await tick();assert.match(layers[0].style.backgroundImage,/tokyo.jpg/);release();await tick();assert.match(layers[0].style.backgroundImage,/tokyo.jpg/);b.dispose();
});
test('unavailable imagery leaves regional or generic fallback; local data still changes treatment',async()=>{
 const {doc,layers,credit}=fakeDOM();const b=createBackgroundController(doc,{fetcher:async()=>{throw Error('offline')},ImageCtor:FakeImage,viewport:()=>({width:320,dpr:1})});
 b.select({...kath,id:22});await tick();assert.match(layers[0].style.backgroundImage,/himalaya-small.webp/);
 b.weather({current:{weather_code:65,time:'2026-12-24T23:00',is_day:0}});assert.equal(doc.body.dataset.weather,'heavy-rain');assert.equal(doc.body.dataset.time,'night');
 b.select({...tokyo,id:22});await tick();assert.equal(layers[0].style.backgroundImage,'none');assert.match(credit.textContent,/location photo unavailable/);b.dispose();
});
