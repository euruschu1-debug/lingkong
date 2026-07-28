let GestureRecognizer=null,FilesetResolver=null,mediaPipeModulePromise=null,recognizerPromise=null;
let engineType='',legacyHands=null,legacyFrameBusy=false,legacyFirstResult=false;
const IS_SAFARI=/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
const HANDS_VERSION='0.4.1675469240';
const HANDS_SCRIPT_URL=`https://cdn.jsdelivr.net/npm/@mediapipe/hands@${HANDS_VERSION}/hands.js`;
const HANDS_ASSET_ROOT=`https://cdn.jsdelivr.net/npm/@mediapipe/hands@${HANDS_VERSION}`;
const MEDIA_PIPE_MODULE_URLS=[
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/+esm'
];
const MEDIA_PIPE_WASM_URLS=[
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
];
const MEDIA_PIPE_MODEL_URLS=[
  'https://cdn.jsdelivr.net/gh/iliasmahboub/Gestural-Midi-Instrument@main/gesture_recognizer.task',
  'https://raw.githubusercontent.com/iliasmahboub/Gestural-Midi-Instrument/main/gesture_recognizer.task',
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task'
];
function withTimeout(promise,ms,label='操作'){
  let timer;
  return Promise.race([
    promise,
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(`${label}超时`)),ms)})
  ]).finally(()=>clearTimeout(timer));
}

function loadClassicScript(url,globalName){
  if(globalName&&window[globalName])return Promise.resolve(window[globalName]);
  return new Promise((resolve,reject)=>{
    const existing=[...document.scripts].find(script=>script.src===url);
    if(existing){
      if(globalName&&window[globalName])return resolve(window[globalName]);
      existing.addEventListener('load',()=>resolve(globalName?window[globalName]:true),{once:true});
      existing.addEventListener('error',()=>reject(new Error(`脚本加载失败：${url}`)),{once:true});
      return;
    }
    const script=document.createElement('script');
    script.src=url;
    script.async=true;
    script.crossOrigin='anonymous';
    script.onload=()=>resolve(globalName?window[globalName]:true);
    script.onerror=()=>reject(new Error(`脚本加载失败：${url}`));
    document.head.appendChild(script);
  });
}
async function loadMediaPipeModule(){
  if(GestureRecognizer&&FilesetResolver)return true;
  if(mediaPipeModulePromise)return mediaPipeModulePromise;
  mediaPipeModulePromise=(async()=>{
    let lastError=null;
    for(const url of MEDIA_PIPE_MODULE_URLS){
      try{
        const mod=await withTimeout(import(url),15000,'MediaPipe 脚本加载');
        if(!mod?.GestureRecognizer||!mod?.FilesetResolver)throw new Error('模块导出不完整');
        GestureRecognizer=mod.GestureRecognizer;
        FilesetResolver=mod.FilesetResolver;
        log(`MediaPipe 脚本已加载：${new URL(url).hostname}`);
        return true;
      }catch(error){
        lastError=error;
        console.warn('MediaPipe 模块地址加载失败：',url,error);
      }
    }
    throw lastError||new Error('MediaPipe 模块加载失败');
  })();
  try{return await mediaPipeModulePromise}catch(error){mediaPipeModulePromise=null;throw error}
}

const products=[
{icon:'🎧',name:'无线降噪耳机',desc:'沉浸音质 · 轻量佩戴 · 30 小时续航',price:'¥299',old:'¥499',tag:'数码新品'},
{icon:'💡',name:'便携直播补光灯',desc:'三档色温 · 柔光显色 · 轻巧便携',price:'¥129',old:'¥199',tag:'直播好物'},
{icon:'🥤',name:'智能恒温杯',desc:'实时温显 · 长效保温 · 316 不锈钢',price:'¥169',old:'¥259',tag:'冬日新品'},
{icon:'🔋',name:'多功能移动电源',desc:'快充协议 · 自带线 · 可上飞机',price:'¥199',old:'¥299',tag:'出行必备'}
];
const gestures=[
{id:'wave',icon:'👋',name:'挥手',action:'切换下一件商品'},
{id:'heart',icon:'🫶',name:'指尖比心',action:'发放限时优惠券'},
{id:'like',icon:'👍',name:'点赞',action:'增加互动热度'},
{id:'victory',icon:'✌️',name:'剪刀手',action:'开启幸运抽奖'},
{id:'open',icon:'✋',name:'手掌停留',action:'暂停或恢复互动'}
];
const palettes={rainbow:['#ff375f','#ff9f0a','#ffd60a','#30d158','#64d2ff','#0a84ff','#bf5af2','#ff2d55'],candy:['#ff5ca8','#ff8fcf','#9b8cff','#67d5ff','#66f0c2','#ffe66d'],ocean:['#38bdf8','#22d3ee','#2dd4bf','#60a5fa','#818cf8','#c084fc'],sunset:['#ff453a','#ff9f0a','#ffd60a','#ff6b9d','#bf5af2'],snow:['#ffffff','#f7fbff','#eaf6ff','#dbeeff'],ice:['#ffffff','#dff7ff','#a8e8ff','#76d7ff','#b9c8ff'],gold:['#fff3b0','#ffd60a','#ffb703','#ff8c00','#ffffff'],heart:['#ff2d55','#ff6b9d','#ff9fbe','#ffffff'],newyear:['#d7000f','#ff2d20','#ffb000','#ffd966','#fff3c4'],wedding:['#ffffff','#fff7f8','#f7d6dc','#e9c46a'],autumn:['#c44516','#e76f00','#f4a261','#f6bd60'],halloween:['#7b2cbf','#ff7b00','#111111','#35d07f'],tech:['#36c5f0','#0071e3','#7c4dff','#dff8ff']};
let productIndex=0,likes=248000,paused=false,demoMode=false,stream=null,particles=[],activeEffects=[],animId=null;
let recognizer=null,recognitionFrame=null,lastVideoTime=-1,lastInferenceAt=0,inferenceErrors=0,modelLoading=false,wristHistory=[],openPalmSince=0,currentCandidate='',candidateFrames=0,candidateSince=0,lastCandidateAt=0,lastHandSeenAt=0,cameraStarting=false,cameraSession=0,lastEffectListRender=0;
let promptHistory=[];try{promptHistory=JSON.parse(localStorage.getItem('lingkongPromptHistory')||'[]')}catch(error){console.warn('生成历史读取失败，已重置',error);localStorage.removeItem('lingkongPromptHistory')}let pendingRecommendation=null;
const cooldowns={wave:1800,heart:1800,like:1500,victory:2200,open:2600},lastTriggered={wave:0,heart:0,like:0,victory:0,open:0};
const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s),canvas=$('#effectCanvas'),ctx=canvas.getContext('2d');


function showAIInsight(text,duration=3200){const box=$('#aiInsight');$('#aiInsightText').textContent=text;box.classList.remove('hidden');clearTimeout(box._timer);box._timer=setTimeout(()=>box.classList.add('hidden'),duration)}
function sceneDescription(scene){if(scene.clear)return '已移除直播画面中的全部特效';const names=scene.effects.map(e=>effectName(e.effect));const speeds=[...new Set(scene.effects.map(e=>e.speed||'正常速度'))];const durations=Math.max(...scene.effects.map(e=>e.duration||0))/1000;return `${names.join(' · ')} · ${scene.mood?scene.mood+' · ':''}${speeds.join('/')} · ${durations||6} 秒`}
function showSceneSummary(scene){$('#sceneSummaryTitle').textContent=scene.label;$('#sceneSummaryDesc').textContent=sceneDescription(scene);$('#sceneSummary').classList.remove('hidden');clearTimeout(showSceneSummary.timer);showSceneSummary.timer=setTimeout(()=>$('#sceneSummary').classList.add('hidden'),7000)}

function renderGestures(){$('#gestureList').innerHTML=gestures.map(g=>`<div class="gesture-item" data-gesture="${g.id}"><div class="gesture-icon">${g.icon}</div><div><div class="gesture-name">${g.name}</div><div class="gesture-action">${g.action}</div></div></div>`).join('')}
function log(msg){const now=new Date().toLocaleTimeString('zh-CN',{hour12:false});const el=document.createElement('div');el.className='log-item';el.innerHTML=`<time>${now}</time>${msg}`;$('#logList').prepend(el);while($('#logList').children.length>12)$('#logList').lastChild.remove()}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._timer);t._timer=setTimeout(()=>t.classList.add('hidden'),2200)}
function actionPopup(icon,title,desc,eyebrow='手势已识别'){const box=$('#actionPopup');$('#actionPopupIcon').textContent=icon;$('#actionPopupTitle').textContent=title;$('#actionPopupDesc').textContent=desc;$('#actionPopupEyebrow').textContent=eyebrow;box.classList.remove('hidden');clearTimeout(box._timer);box._timer=setTimeout(()=>box.classList.add('hidden'),2600)}
function addComment(text,user=pick(['小橘子','北岛','Lin','小满','阿梨','Momo'])){const wrap=$('#commentStream'),el=document.createElement('div');el.innerHTML=`<b>${user}：</b>${text}`;wrap.appendChild(el);while(wrap.children.length>4)wrap.firstChild.remove()}
function highlightGesture(id){$$('.gesture-item').forEach(e=>e.classList.toggle('active',e.dataset.gesture===id));const g=gestures.find(x=>x.id===id);$('#gestureNow').textContent=g?g.name:'等待动作';clearTimeout(highlightGesture.timer);highlightGesture.timer=setTimeout(()=>{$$('.gesture-item').forEach(e=>e.classList.remove('active'));$('#gestureNow').textContent='等待动作'},1200)}
function showRecommendation(title,desc,preset){pendingRecommendation=preset;$('#recommendTitle').textContent=title;$('#recommendDesc').textContent=desc;$('#recommendCard').classList.remove('hidden');clearTimeout(showRecommendation.timer);showRecommendation.timer=setTimeout(()=>$('#recommendCard').classList.add('hidden'),10000)}
function switchProduct(){if(paused)return toast('互动已暂停');highlightGesture('wave');showAIInsight('检测到挥手，正在准备下一件商品');const card=$('#productCard');actionPopup('👋','识别到挥手','正在切换下一件商品…');card.classList.add('switching');setTimeout(()=>{productIndex=(productIndex+1)%products.length;const p=products[productIndex];$('#productIcon').textContent=p.icon;$('#productName').textContent=p.name;$('#productDesc').textContent=p.desc;$('#productPrice').textContent=p.price;$('#productOldPrice').textContent=p.old;$('#productIndex').textContent=`${productIndex+1}/${products.length}`;card.classList.remove('switching');card.classList.add('entering');setTimeout(()=>card.classList.remove('entering'),500);actionPopup('✨','新品已上架',`${p.name} · ${p.price}`,'操作已完成');toast(`已切换至：${p.name}`);addComment(`主播上新品啦！${p.name}看起来不错`);log(`挥手切换商品：${p.name}`);showRecommendation('为新品添加登场光效',`检测到“${p.tag}”，建议使用金色星屑和柔和聚光。`,'新品登场聚光')},300)}
function showCoupon(){if(paused)return toast('互动已暂停');highlightGesture('heart');showAIInsight('识别到比心，正在匹配直播间福利');actionPopup('🫶','识别到比心','正在发放直播间优惠券…');setTimeout(()=>{$('#coupon').classList.remove('hidden');addEffect('hearts',{palette:palettes.heart,duration:3800,density:'high'});actionPopup('🎟️','优惠券已发放','满 299 减 60 · 全场可用','操作已完成');addComment('谢谢主播！优惠券领到了 ❤️');toast('限时优惠券已发放');log('指尖比心触发：发放限时优惠券');setTimeout(()=>$('#coupon').classList.add('hidden'),3200)},260)}
function addLike(){if(paused)return toast('互动已暂停');highlightGesture('like');showAIInsight('检测到点赞，正在提升互动热度');actionPopup('👍','识别到点赞','正在提升直播互动热度…');const added=Math.floor(Math.random()*900+300);setTimeout(()=>{likes+=added;$('#likeCount').textContent=(likes/10000).toFixed(1)+'万';addEffect('sparkles',{palette:palettes.gold,duration:2000,density:'medium'});actionPopup('🔥','互动热度提升',`新增 ${added} 次点赞`,'操作已完成');addComment('直播间热度冲起来！');toast('点赞互动已触发');log('点赞手势触发：互动热度提升');if(added>750)showRecommendation('当前互动热度很高','建议播放庆祝烟花，放大直播间的高光时刻。','新年成交庆祝')},220)}
function showLottery(){if(paused)return toast('互动已暂停');highlightGesture('victory');showAIInsight('识别到剪刀手，正在启动幸运抽奖');actionPopup('✌️','识别到剪刀手','正在开启幸运抽奖…');setTimeout(()=>{const l=$('#lottery');l.classList.remove('hidden');$('#winnerText').textContent='正在抽取幸运观众…';addEffect('confetti',{palette:palettes.rainbow,duration:4300,density:'high',speed:'fast'});addEffect('fireworks',{palette:palettes.rainbow,duration:3500,density:'medium'});actionPopup('🎁','幸运抽奖已开启','正在从直播间观众中抽取','操作已完成');addComment('抽我抽我！');log('剪刀手触发：开启幸运抽奖');setTimeout(()=>{$('#winnerText').textContent='恭喜 @小橘子 获得幸运礼物！';addComment('啊啊啊我中奖了！','小橘子')},1900);setTimeout(()=>l.classList.add('hidden'),4800)},260)}
function togglePause(){highlightGesture('open');showAIInsight(paused?'检测到手掌，准备恢复互动':'检测到手掌，准备暂停互动');paused=!paused;$('#pauseOverlay').classList.toggle('hidden',!paused);actionPopup('✋',paused?'互动已暂停':'互动已恢复',paused?'再次张开手掌即可恢复':'手势控制已重新启用');toast(paused?'互动已暂停':'互动已恢复');log(paused?'手掌停留：暂停互动':'手掌停留：恢复互动')}
function execute(action){({nextProduct:switchProduct,coupon:showCoupon,like:addLike,lottery:showLottery,pause:togglePause}[action]||(()=>{}))()}


const sceneCatalog={
 festival:[
  {key:'春节',icon:'🧨',name:'春节',desc:'鞭炮 · 灯笼 · 红包'},
  {key:'跨年',icon:'🎆',name:'跨年',desc:'倒计时 · 烟花 · 金屑'},
  {key:'圣诞',icon:'🎄',name:'圣诞',desc:'白雪 · 礼物 · 金光'},
  {key:'万圣节',icon:'🎃',name:'万圣节',desc:'南瓜 · 蝙蝠 · 鬼火'},
  {key:'七夕',icon:'🌹',name:'七夕',desc:'玫瑰 · 爱心 · 星光'},
  {key:'儿童节',icon:'🌈',name:'儿童节',desc:'彩虹 · 泡泡 · 气球'}],
 season:[
  {key:'春天',icon:'🌸',name:'春天',desc:'樱花 · 蝴蝶 · 绿光'},
  {key:'夏天',icon:'🍋',name:'夏天',desc:'泡泡 · 柠檬 · 海风'},
  {key:'秋天',icon:'🍁',name:'秋天',desc:'枫叶 · 暖光 · 微风'},
  {key:'冬天',icon:'❄️',name:'冬天',desc:'白雪 · 冰晶 · 冷光'}],
 commerce:[
  {key:'双十一',icon:'🛍️',name:'双十一',desc:'红包 · 金币 · SALE'},
  {key:'美妆新品',icon:'💄',name:'美妆新品',desc:'金粉 · 柔光 · 聚焦'},
  {key:'科技发布',icon:'📱',name:'科技发布',desc:'扫描 · 电子粒子 · 蓝光'},
  {key:'美食直播',icon:'🍲',name:'美食直播',desc:'蒸汽 · 暖光 · 辣椒'},
  {key:'新品上架',icon:'✨',name:'新品上架',desc:'聚光 · 金屑 · 闪耀'}],
 event:[
  {key:'生日',icon:'🎂',name:'生日',desc:'气球 · 彩带 · 礼花'},
  {key:'婚礼',icon:'💍',name:'婚礼',desc:'花瓣 · 白光 · 金屑'},
  {key:'毕业',icon:'🎓',name:'毕业',desc:'学士帽 · 证书 · 彩带'},
  {key:'演唱会',icon:'🎵',name:'演唱会',desc:'音符 · 激光 · 荧光'},
  {key:'电竞',icon:'⚡',name:'电竞',desc:'闪电 · 蓝紫光 · 粒子'}]
};
const emojiTypes={firecrackers:['🧨','💥'],lanterns:['🏮'],redpackets:['🧧'],gifts:['🎁','🔔'],balloons:['🎈'],petals:['🌸','🌹'],leaves:['🍁','🍂'],bats:['🦇','🎃'],coins:['🪙','💰'],caps:['🎓','📜'],sale:['SALE','券'],tech:['✦','⌁','◇'],steam:['♨','〰'],music:['♪','♫','♬'],rainbows:['🌈'],lightning:['⚡'],food:['🌶️','🍋'],rings:['💍']};
function E(effect,palette,duration=8500,density='medium',speed='normal',scale='mixed'){return{effect,palette,duration,density,speed,scale}}
function scenePackage(label,effects,meta={}){return{label,effects,...meta}}
function renderSceneLibrary(category='festival'){const wrap=$('#sceneGrid');if(!wrap)return;wrap.innerHTML=sceneCatalog[category].map(x=>`<button data-scene="${x.key}"><span>${x.icon}</span><b>${x.name}</b><small>${x.desc}</small></button>`).join('');$$('[data-scene]').forEach(b=>b.onclick=()=>generateScene(b.dataset.scene))}
function generateScene(scene){$('#agentInput').value=`打造${scene}主题直播间`;generateFromText($('#agentInput').value)}

function sceneFromPrompt(text){const t=text.toLowerCase();if(/清空|清除|取消全部/.test(t))return{clear:true,label:'清空全部特效',effects:[]};
 if(/春节|过年|中国新年|新春|年味/.test(t))return scenePackage('热闹春节直播间',[E('firecrackers',palettes.newyear,9000,'high','fast'),E('lanterns',palettes.newyear,11000,'low','slow','large'),E('redpackets',palettes.newyear,9500,'medium','normal'),E('fireworks',palettes.newyear,7000,'medium','fast'),E('sparkles',palettes.gold,10000,'medium')],{glow:true,mood:'喜庆热闹'});
 if(/跨年|倒计时|元旦/.test(t))return scenePackage('跨年倒计时派对',[E('fireworks',palettes.rainbow,8500,'high','fast'),E('confetti',palettes.gold,9000,'high','fast'),E('sparkles',palettes.gold,10000,'medium')],{glow:true,mood:'高光庆祝'});
 if(/圣诞/.test(t))return scenePackage('暖金圣诞直播间',[E('snow',palettes.snow,13000,'medium','slow'),E('gifts',palettes.newyear,10500,'low','slow','large'),E('sparkles',palettes.gold,12000,'medium'),E('confetti',palettes.newyear,7000,'low','slow')],{glow:true,mood:'温暖节日'});
 if(/生日|庆生/.test(t))return scenePackage('生日惊喜派对',[E('balloons',palettes.candy,12000,'medium','slow','large'),E('confetti',palettes.rainbow,9000,'high','normal'),E('fireworks',palettes.rainbow,6500,'medium','fast'),E('sparkles',palettes.gold,9000,'low')],{glow:true,mood:'欢乐惊喜'});
 if(/婚礼|结婚/.test(t))return scenePackage('纯白浪漫婚礼',[E('petals',palettes.wedding,12000,'medium','slow'),E('rings',palettes.gold,8500,'low','slow','large'),E('sparkles',palettes.gold,11000,'low'),E('bubbles',palettes.wedding,9000,'low','slow')],{glow:true,mood:'浪漫典雅'});
 if(/七夕|520|情人节|告白|恋爱|浪漫/.test(t))return scenePackage('浪漫告白时刻',[E('hearts',palettes.heart,10000,'high','slow'),E('petals',palettes.heart,10000,'medium','slow'),E('sparkles',palettes.candy,9500,'low'),E('bubbles',palettes.candy,8500,'low','slow')],{glow:true,mood:'甜蜜浪漫'});
 if(/毕业/.test(t))return scenePackage('毕业高光时刻',[E('caps',palettes.gold,10500,'medium','normal','large'),E('confetti',palettes.rainbow,8500,'medium'),E('sparkles',palettes.gold,10000,'medium')],{glow:true,mood:'青春庆祝'});
 if(/万圣节/.test(t))return scenePackage('万圣奇妙夜',[E('bats',palettes.halloween,12000,'medium','normal','large'),E('bubbles',palettes.halloween,9000,'low','slow'),E('sparkles',palettes.halloween,9500,'medium')],{mood:'神秘趣味'});
 if(/儿童节|童趣/.test(t))return scenePackage('彩虹童趣乐园',[E('rainbows',palettes.rainbow,9000,'low','slow','large'),E('balloons',palettes.candy,11000,'medium','slow','large'),E('bubbles',palettes.candy,10000,'medium','slow'),E('confetti',palettes.rainbow,7000,'low')],{mood:'活泼童趣'});
 if(/春天|春日|樱花/.test(t))return scenePackage('春日花园',[E('petals',palettes.candy,12000,'high','slow'),E('sparkles',['#b7e4c7','#95d5b2','#ffffff'],10000,'low'),E('bubbles',palettes.candy,8500,'low','slow')],{mood:'清新浪漫'});
 if(/夏天|夏日|海边/.test(t))return scenePackage('清凉夏日',[E('bubbles',palettes.ocean,12000,'high','slow'),E('food',palettes.sunset,9500,'low','slow','large'),E('sparkles',palettes.ocean,10000,'medium')],{mood:'清爽活力'});
 if(/秋天|秋日|枫叶/.test(t))return scenePackage('暖橙秋日',[E('leaves',palettes.autumn,12000,'high','slow','large'),E('sparkles',palettes.autumn,10000,'low')],{glow:true,mood:'温暖治愈'});
 if(/冬日|冬天|冰雪/.test(t))return scenePackage('纯净冬日',[E('snow',palettes.snow,13000,'high','slow'),E('sparkles',palettes.ice,11000,'low'),E('bubbles',palettes.ice,9000,'low','slow')],{mood:'清冷纯净'});
 if(/双十一|618|大促|优惠|促销|带货/.test(t))return scenePackage('大促成交氛围',[E('redpackets',palettes.newyear,9500,'high','fast'),E('coins',palettes.gold,10000,'medium','normal'),E('sale',palettes.newyear,8500,'medium','normal','large'),E('confetti',palettes.newyear,7000,'medium','fast')],{glow:true,mood:'紧迫促销'});
 if(/美妆|口红|护肤|香水/.test(t))return scenePackage('高级美妆新品',[E('sparkles',palettes.gold,11000,'medium','slow'),E('petals',palettes.wedding,9000,'low','slow'),E('bubbles',palettes.wedding,8000,'low','slow')],{glow:true,mood:'精致高级'});
 if(/科技|手机|数码|发布会/.test(t))return scenePackage('未来科技发布',[E('tech',palettes.tech,12000,'high','fast'),E('sparkles',palettes.tech,11000,'medium'),E('bubbles',palettes.tech,8500,'low')],{mood:'未来科技'});
 if(/美食|火锅|餐饮|吃播/.test(t))return scenePackage('热气腾腾美食间',[E('steam',['#ffffff','#fff3e0'],12000,'medium','slow','large'),E('food',palettes.sunset,9000,'low','slow','large'),E('sparkles',palettes.gold,8000,'low')],{glow:true,mood:'温暖诱人'});
 if(/演唱会|音乐|舞台/.test(t))return scenePackage('沉浸演唱会舞台',[E('music',palettes.rainbow,11000,'high','normal','large'),E('tech',palettes.tech,10000,'medium','fast'),E('sparkles',palettes.rainbow,9000,'high')],{glow:true,mood:'热烈沉浸'});
 if(/电竞|游戏|胜利/.test(t))return scenePackage('电竞胜利时刻',[E('lightning',palettes.tech,9500,'high','fast','large'),E('tech',palettes.tech,11000,'high','fast'),E('confetti',palettes.tech,7500,'medium','fast')],{glow:true,mood:'高能竞技'});
 if(/新品|登场|聚光/.test(t))return scenePackage('新品登场聚光',[E('sparkles',palettes.gold,8500,'high'),E('confetti',palettes.gold,6500,'low','slow')],{glow:true,mood:'高级聚焦'});
 if(/气氛太冷|活跃|提升.*气氛|热闹一点/.test(t))return scenePackage('互动升温方案',[E('confetti',palettes.rainbow,7500,'medium'),E('hearts',palettes.heart,8500,'medium','slow'),E('sparkles',palettes.gold,9000,'medium')],{glow:true,mood:'活跃热烈'});
 if(/高级|梦幻|氛围感/.test(t))return scenePackage('高级梦幻光境',[E('bubbles',palettes.candy,10500,'low','slow','large'),E('sparkles',palettes.gold,11000,'high','slow'),E('petals',palettes.wedding,8500,'low','slow')],{glow:true,mood:'梦幻高级'});
 const cfg=parsePrompt(text);return{label:effectName(cfg.effect),effects:[cfg],mood:'自定义'} }
function parsePrompt(text){const t=text.toLowerCase();let effect='sparkles';if(/雪|snow/.test(t))effect='snow';else if(/爱心|心形|heart/.test(t))effect='hearts';else if(/烟花|firework/.test(t))effect='fireworks';else if(/彩带|庆祝|成交|confetti/.test(t))effect='confetti';else if(/泡泡|气泡|bubble/.test(t))effect='bubbles';else if(/星|闪|spark|梦幻/.test(t))effect='sparkles';let palette={snow:palettes.snow,hearts:palettes.heart,fireworks:palettes.rainbow,confetti:palettes.rainbow,bubbles:palettes.ice,sparkles:palettes.gold}[effect];if(/粉|糖果|甜/.test(t)&&effect!=='snow')palette=palettes.candy;else if(/蓝|海洋/.test(t))palette=palettes.ocean;else if(/冰/.test(t))palette=palettes.ice;else if(/金|奢华/.test(t)&&effect!=='snow')palette=palettes.gold;else if(/夕阳|暖色|橙|红/.test(t)&&effect!=='snow')palette=palettes.sunset;else if(/五彩|彩虹|缤纷|多彩|斑斓/.test(t)&&effect!=='snow')palette=palettes.rainbow;let duration=8000;const m=t.match(/(\d+)\s*秒/);if(m)duration=Number(m[1])*1000;if(/一直|循环|持续/.test(t)&&!m)duration=15000;const density=/爆满|超多|大量|密集|很多/.test(t)?'high':/少量|少一点|稀疏/.test(t)?'low':'medium';const speed=/缓慢|慢/.test(t)?'slow':/快速|快|爆发/.test(t)?'fast':'normal';const scale=/巨大|超大|大颗|大号/.test(t)?'large':/迷你|细小|小颗|小号/.test(t)?'small':'mixed';return{effect,palette,duration,density,speed,scale}}
function renderEffectList(){const wrap=$('#effectList');if(!activeEffects.length){wrap.innerHTML='<div class="empty">暂未生成特效</div>';return}wrap.innerHTML=activeEffects.map(e=>`<div class="effect-item"><span>${effectName(e.type)} · ${Math.max(0,Math.round((e.end-Date.now())/1000))}秒</span><button data-remove="${e.id}">删除</button></div>`).join('');$$('[data-remove]').forEach(b=>b.onclick=()=>removeEffect(b.dataset.remove))}
function effectName(t){return({snow:'白色雪花',hearts:'粉红爱心雨',fireworks:'烟花',confetti:'庆祝彩带',bubbles:'梦幻泡泡',sparkles:'金色星屑',firecrackers:'新年鞭炮',lanterns:'红灯笼',redpackets:'红包雨',gifts:'圣诞礼物',balloons:'彩色气球',petals:'花瓣雨',leaves:'秋日枫叶',bats:'万圣元素',coins:'金币雨',caps:'毕业元素',sale:'促销标签',tech:'科技粒子',steam:'美食蒸汽',music:'音乐音符',rainbows:'彩虹',lightning:'电竞闪电',food:'场景点缀',rings:'婚礼戒指'})[t]||'场景特效'}
function addEffect(type,opts={}){if(activeEffects.length>=6)removeEffect(activeEffects[0].id);const id=crypto.randomUUID?crypto.randomUUID():Date.now()+Math.random(),duration=opts.duration||8000;activeEffects.push({id,type,end:Date.now()+duration});spawn(type,{...opts,duration,effectId:id});renderEffectList();log(`灵控 AI 生成：${effectName(type)}`);setTimeout(()=>removeEffect(id),duration+120)}
function applyScene(scene){showSceneSummary(scene);if(scene.clear){clearEffects();showAIInsight('画面已清理，直播间恢复简洁状态');return}scene.effects.forEach((e,i)=>setTimeout(()=>addEffect(e.effect,e),i*120));if(scene.glow){$('#ambientGlow').classList.add('on');setTimeout(()=>$('#ambientGlow').classList.remove('on'),7000)}toast(`已生成：${scene.label}`);showAIInsight(`已完成“${scene.label}”场景组合`);actionPopup('✦','灵控 AI 已完成',scene.label,'场景已生成')}
function removeEffect(id){activeEffects=activeEffects.filter(e=>String(e.id)!==String(id));particles=particles.filter(p=>String(p.effectId)!==String(id));renderEffectList()}
function clearEffects(){particles=[];activeEffects=[];renderEffectList();$('#ambientGlow').classList.remove('on');toast('已清空全部特效');log('清空全部直播特效')}
function savePrompt(text){promptHistory.unshift({text,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})});promptHistory=promptHistory.slice(0,8);localStorage.setItem('lingkongPromptHistory',JSON.stringify(promptHistory));renderHistory()}
function renderHistory(){const wrap=$('#promptHistory');if(!promptHistory.length){wrap.innerHTML='<div class="empty">还没有生成记录</div>';return}wrap.innerHTML=promptHistory.map((h,i)=>`<div class="history-item" data-history="${i}"><span>${h.text}</span><time>${h.time}</time></div>`).join('');$$('[data-history]').forEach(el=>el.onclick=()=>{$('#agentInput').value=promptHistory[Number(el.dataset.history)].text;$('#generateBtn').click()})}
async function runThinking(){const panel=$('#thinkingPanel');panel.classList.remove('hidden');const steps=$$('.thinking-step');steps.forEach(s=>s.className='thinking-step');for(let i=0;i<steps.length;i++){steps[i].classList.add('active');await wait(420);steps[i].classList.remove('active');steps[i].classList.add('done')}await wait(260);panel.classList.add('hidden')}
async function generateFromText(text){const btn=$('#generateBtn');btn.disabled=true;btn.textContent='灵控 AI 正在设计…';await runThinking();const scene=sceneFromPrompt(text);applyScene(scene);savePrompt(text);log(`Agent 指令：${text}`);btn.disabled=false;btn.textContent='生成完整场景方案'}

function resizeCanvas(){const r=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.5);if(!r.width||!r.height)return;canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
function rand(a,b){return Math.random()*(b-a)+a}function pick(arr){return arr[Math.floor(Math.random()*arr.length)]}function wait(ms){return new Promise(r=>setTimeout(r,ms))}function sizeRange(scale,n){if(scale==='large')return[n[0]*1.5,n[1]*2.2];if(scale==='small')return[n[0]*.45,n[1]*.75];return[n[0]*.6,n[1]*1.8]}
function spawn(type,opts){const w=canvas.clientWidth,h=canvas.clientHeight;let amount=opts.density==='high'?115:opts.density==='low'?35:68;if(emojiTypes[type])amount=opts.density==='high'?48:opts.density==='low'?14:28;const speed=opts.speed==='fast'?1.8:opts.speed==='slow'?.52:1,palette=opts.palette||palettes.rainbow,effectId=opts.effectId;for(let i=0;i<amount;i++){const sr=sizeRange(opts.scale||'mixed',[5,15]);const base={effectId,type,x:rand(0,w),y:rand(-h*.5,h),vx:rand(-.55,.55)*speed,vy:rand(.5,1.9)*speed,size:rand(...sr),life:rand(90,210),color:pick(palette),rot:rand(0,6.2),spin:rand(-.08,.08),shape:Math.floor(rand(0,4))};if(type==='hearts'){const r=sizeRange(opts.scale||'mixed',[11,24]);Object.assign(base,{y:rand(-h*.35,h*.35),vy:rand(.7,2)*speed,size:rand(...r),vx:rand(-.8,.8),life:rand(100,190)})}if(type==='bubbles'){const r=sizeRange(opts.scale||'mixed',[8,28]);Object.assign(base,{y:rand(h*.68,h+50),vy:-rand(.45,1.55)*speed,size:rand(...r),vx:rand(-.6,.6),life:rand(110,230)})}if(type==='sparkles'){const r=sizeRange(opts.scale||'mixed',[3,11]);Object.assign(base,{x:rand(0,w),y:rand(0,h),vx:rand(-.15,.15),vy:rand(-.15,.15),life:rand(35,100),size:rand(...r)})}if(type==='fireworks'){const centers=[[w*.25,h*.35],[w*.5,h*.28],[w*.72,h*.42]],center=pick(centers),angle=rand(0,Math.PI*2),power=rand(1.3,4.2)*speed;Object.assign(base,{x:center[0]+rand(-28,28),y:center[1]+rand(-28,28),vx:Math.cos(angle)*power,vy:Math.sin(angle)*power,life:rand(45,100),size:rand(2,7)})}if(type==='confetti'){const r=sizeRange(opts.scale||'mixed',[5,13]);Object.assign(base,{y:rand(-140,0),vx:rand(-1.4,1.4),vy:rand(1.1,3.4)*speed,size:rand(...r),life:rand(120,240)})}if(emojiTypes[type]){const r=sizeRange(opts.scale||'mixed',[15,30]);Object.assign(base,{y:type==='balloons'||type==='steam'?rand(h*.7,h+60):rand(-h*.3,h*.35),vx:rand(-.8,.8)*speed,vy:(type==='balloons'||type==='steam'?-rand(.5,1.5):rand(.55,1.65))*speed,size:rand(...r),life:rand(120,240),emoji:pick(emojiTypes[type])})}particles.push(base)}if(particles.length>700)particles.splice(0,particles.length-700);if(!animId)animate()}
function animate(){const w=canvas.clientWidth,h=canvas.clientHeight;ctx.clearRect(0,0,w,h);particles=particles.filter(p=>p.life>0&&p.y<h+90&&p.x>-100&&p.x<w+100);for(const p of particles){p.x+=p.vx;p.y+=p.vy;p.life--;p.rot+=p.spin;ctx.save();ctx.globalAlpha=Math.min(1,p.life/28);ctx.translate(p.x,p.y);ctx.rotate(p.rot);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=p.type==='sparkles'||p.type==='fireworks'?10:2;if(emojiTypes[p.type]){ctx.font=`${p.size}px -apple-system, BlinkMacSystemFont, sans-serif`;ctx.textAlign='center';ctx.fillText(p.emoji||pick(emojiTypes[p.type]),0,0)}else if(p.type==='snow'){ctx.font=`${p.size}px serif`;ctx.fillText(p.shape%2?'❄':'✦',0,0)}else if(p.type==='hearts'){ctx.font=`${p.size}px serif`;ctx.fillText(['❤','♥','💗','♡'][p.shape],0,0)}else if(p.type==='bubbles'){ctx.strokeStyle=p.color;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,p.size,0,Math.PI*2);ctx.stroke();ctx.globalAlpha*=.22;ctx.fill()}else if(p.type==='sparkles'){ctx.font=`${p.size+6}px serif`;ctx.fillText(['✦','✧','★','⋆'][p.shape],0,0)}else if(p.type==='confetti'){if(p.shape%2)ctx.fillRect(-p.size/2,-p.size/2,p.size,p.size*.45);else{ctx.beginPath();ctx.arc(0,0,p.size*.45,0,Math.PI*2);ctx.fill()}}else{ctx.beginPath();ctx.arc(0,0,p.size,0,Math.PI*2);ctx.fill()}ctx.restore()}const now=performance.now();if(now-lastEffectListRender>500){lastEffectListRender=now;renderEffectList()}if(particles.length)animId=requestAnimationFrame(animate);else{animId=null;ctx.clearRect(0,0,w,h)}}

async function loadLegacyHandsEngine(){
  setRecognitionHealth('正在连接轻量手部追踪引擎…','loading');
  $('#statusPill').textContent='正在连接手势引擎';
  await withTimeout(loadClassicScript(HANDS_SCRIPT_URL,'Hands'),12000,'手部追踪脚本加载');
  if(typeof window.Hands!=='function')throw new Error('Hands 构造器未加载');

  const instance=new window.Hands({
    locateFile:file=>`${HANDS_ASSET_ROOT}/${file}`
  });
  instance.setOptions({
    maxNumHands:2,
    modelComplexity:1,
    selfieMode:false,
    minDetectionConfidence:.45,
    minTrackingConfidence:.4
  });
  instance.onResults(results=>{
    legacyFrameBusy=false;
    if(!stream)return;
    if(!legacyFirstResult){
      legacyFirstResult=true;
      $('#statusPill').textContent='实时识别中 · 关键点';
      setRecognitionHealth('手势引擎已就绪，请做动作','ready');
      log('轻量手部关键点引擎已返回首帧结果');
    }
    processRecognition({
      landmarks:results?.multiHandLandmarks||[],
      gestures:[]
    },performance.now());
  });

  legacyHands=instance;
  recognizer=instance;
  engineType='legacy-hands';
  legacyFrameBusy=false;
  legacyFirstResult=false;
  $('#statusPill').textContent='手势引擎已连接 · 正在初始化';
  setRecognitionHealth('手势引擎已连接，正在读取首帧…','loading');
  log('已连接 jsDelivr 手部关键点引擎');
  return recognizer;
}

async function loadTaskVisionEngine(){
  setRecognitionHealth('轻量引擎不可用，正在启用备用识别引擎…','loading');
  $('#statusPill').textContent='正在启用备用引擎';
  await loadMediaPipeModule();
  const vision=await withTimeout(
    FilesetResolver.forVisionTasks(MEDIA_PIPE_WASM_URLS[0]),
    12000,
    '备用引擎 WASM 加载'
  );

  let lastError=null;
  for(const modelUrl of MEDIA_PIPE_MODEL_URLS){
    try{
      setRecognitionHealth('正在加载备用手势模型…','loading');
      const instance=await withTimeout(
        GestureRecognizer.createFromOptions(vision,{
          baseOptions:{modelAssetPath:modelUrl},
          runningMode:'VIDEO',
          numHands:2,
          minHandDetectionConfidence:.45,
          minHandPresenceConfidence:.45,
          minTrackingConfidence:.4
        }),
        16000,
        '备用手势模型初始化'
      );
      recognizer=instance;
      engineType='task-vision';
      $('#statusPill').textContent='实时识别中 · 备用引擎';
      setRecognitionHealth('备用手势引擎已就绪，请做动作','ready');
      log(`备用手势引擎加载成功：${new URL(modelUrl).hostname}`);
      return recognizer;
    }catch(error){
      lastError=error;
      console.warn('备用模型地址失败：',modelUrl,error);
    }
  }
  throw lastError||new Error('备用手势模型加载失败');
}

async function loadRecognizer(forceRetry=false){
  if(recognizer&&!forceRetry)return recognizer;
  if(recognizerPromise&&!forceRetry)return recognizerPromise;

  if(forceRetry){
    try{legacyHands?.close?.()}catch(error){console.warn('关闭旧引擎失败',error)}
    try{recognizer?.close?.()}catch(error){console.warn('关闭旧识别器失败',error)}
    recognizer=null;
    legacyHands=null;
    engineType='';
    legacyFrameBusy=false;
    legacyFirstResult=false;
    recognizerPromise=null;
    mediaPipeModulePromise=null;
    GestureRecognizer=null;
    FilesetResolver=null;
  }

  recognizerPromise=(async()=>{
    modelLoading=true;
    $('#retryGestureBtn')?.classList.add('hidden');
    try{
      try{
        return await loadLegacyHandsEngine();
      }catch(legacyError){
        console.warn('轻量手部引擎连接失败，切换备用引擎',legacyError);
        log(`轻量手部引擎失败：${legacyError?.message||legacyError}`);
      }
      return await loadTaskVisionEngine();
    }catch(error){
      console.error('All gesture engines failed:',error);
      $('#statusPill').textContent=stream?'相机正常 · 手势引擎未连接':'手势引擎未连接';
      setRecognitionHealth('手势引擎连接失败，请点击重新连接','error');
      $('#retryGestureBtn')?.classList.remove('hidden');
      toast('相机正常，但手势引擎连接失败');
      log(`全部手势引擎连接失败：${error?.message||error}`);
      return null;
    }finally{
      modelLoading=false;
    }
  })();

  try{return await recognizerPromise}
  finally{recognizerPromise=null}
}

function dist(a,b){return Math.hypot((a?.x||0)-(b?.x||0),(a?.y||0)-(b?.y||0))}
function clamp01(value){return Math.max(0,Math.min(1,value))}
function jointAngle(a,b,c){
  const ab={x:a.x-b.x,y:a.y-b.y},cb={x:c.x-b.x,y:c.y-b.y};
  const denom=Math.hypot(ab.x,ab.y)*Math.hypot(cb.x,cb.y);
  if(!denom)return 0;
  return Math.acos(Math.max(-1,Math.min(1,(ab.x*cb.x+ab.y*cb.y)/denom)))*180/Math.PI;
}
function palmScale(lm){return Math.max(.035,dist(lm[0],lm[9]))}
function fingerStraightScore(lm,mcp,pip,dip,tip){
  const a1=jointAngle(lm[mcp],lm[pip],lm[dip]);
  const a2=jointAngle(lm[pip],lm[dip],lm[tip]);
  const reach=dist(lm[tip],lm[0])/(dist(lm[pip],lm[0])||.001);
  return clamp01((a1-120)/45)*.45+clamp01((a2-115)/50)*.35+clamp01((reach-1.0)/.22)*.2;
}
function thumbStraightScore(lm){
  const angle=jointAngle(lm[2],lm[3],lm[4]);
  const spread=dist(lm[4],lm[5])/(palmScale(lm)||.001);
  return clamp01((angle-115)/55)*.55+clamp01((spread-.45)/.65)*.45;
}
function handPoseScores(lm){
  const palm=palmScale(lm);
  const index=fingerStraightScore(lm,5,6,7,8);
  const middle=fingerStraightScore(lm,9,10,11,12);
  const ring=fingerStraightScore(lm,13,14,15,16);
  const pinky=fingerStraightScore(lm,17,18,19,20);
  const thumb=thumbStraightScore(lm);
  const folded=(1-index+1-middle+1-ring+1-pinky)/4;
  const thumbUpDirection=clamp01(((lm[0].y-lm[4].y)/palm-.32)/.7);
  const thumbUp=clamp01(thumb*.35+folded*.4+thumbUpDirection*.25);
  const separation=clamp01((dist(lm[8],lm[12])/palm-.18)/.42);
  const victory=clamp01(index*.32+middle*.32+(1-ring)*.16+(1-pinky)*.16+separation*.04);
  const open=clamp01(index*.22+middle*.22+ring*.2+pinky*.2+thumb*.08+
    clamp01((dist(lm[8],lm[20])/palm-.7)/1.1)*.08);
  const pinch=dist(lm[4],lm[8])/palm;
  const curled=(1-middle+1-ring+1-pinky)/3;
  const heart=clamp01(clamp01((.62-pinch)/.42)*.68+curled*.32);
  return{index,middle,ring,pinky,thumb,thumbUp,victory,open,heart,pinch,palm};
}
function isTwoHandHeart(allLandmarks){
  if(!allLandmarks||allLandmarks.length<2)return false;
  const [a,b]=allLandmarks;
  const scale=(palmScale(a)+palmScale(b))/2;
  const indexGap=dist(a[8],b[8])/scale;
  const thumbGap=dist(a[4],b[4])/scale;
  const palmsGap=dist(a[9],b[9])/scale;
  return indexGap<.72&&thumbGap<.8&&palmsGap>.7&&palmsGap<3.5;
}
function palmCenter(lm){
  const ids=[0,5,9,13,17];
  return ids.reduce((acc,id)=>({x:acc.x+lm[id].x/ids.length,y:acc.y+lm[id].y/ids.length}),{x:0,y:0});
}
function detectWave(lm,openScore,now){
  if(openScore<.67||!lm?.length){wristHistory=[];return{detected:false,moving:false,progress:0}}
  const c=palmCenter(lm);
  wristHistory.push({x:c.x,y:c.y,t:now});
  wristHistory=wristHistory.filter(p=>now-p.t<950);
  if(wristHistory.length<4)return{detected:false,moving:false,progress:0};
  const xs=wristHistory.map(p=>p.x);
  const range=Math.max(...xs)-Math.min(...xs);
  let path=0,changes=0,lastDirection=0;
  for(let i=1;i<wristHistory.length;i++){
    const dx=wristHistory[i].x-wristHistory[i-1].x;
    path+=Math.abs(dx);
    const direction=Math.abs(dx)>.004?Math.sign(dx):0;
    if(direction&&lastDirection&&direction!==lastDirection)changes++;
    if(direction)lastDirection=direction;
  }
  const progress=clamp01(Math.max(range/.085,path/.18));
  const moving=range>.025||path>.055;
  return{detected:(range>.065&&path>.12&&(changes>=1||path>.2)),moving,progress};
}
function setRecognitionHealth(text,state=''){
  const el=$('#recognitionHealth');if(!el)return;
  el.textContent=text;el.dataset.state=state;
  const retry=$('#retryGestureBtn');
  if(retry)retry.classList.toggle('hidden',state!=='error');
}
function triggerGesture(id){
  const now=performance.now();
  if(now-lastTriggered[id]<(cooldowns[id]||1600))return false;
  lastTriggered[id]=now;currentCandidate='';candidateFrames=0;candidateSince=0;
  const labels={wave:'挥手',heart:'比心',like:'点赞',victory:'剪刀手',open:'手掌停留'};
  setRecognitionHealth(`已触发：${labels[id]||id}`,'success');
  ({wave:()=>execute('nextProduct'),heart:()=>execute('coupon'),like:()=>execute('like'),victory:()=>execute('lottery'),open:()=>execute('pause')}[id]||(()=>{}))();
  return true;
}
function confirmCandidate(id,confidence,now,holdMs=240){
  if(currentCandidate!==id){
    currentCandidate=id;candidateSince=now;candidateFrames=1;
  }else candidateFrames++;
  lastCandidateAt=now;
  const elapsed=now-candidateSince;
  const labels={heart:'比心',like:'点赞',victory:'剪刀手'};
  $('#gestureNow').textContent=`正在识别${labels[id]||id}`;
  $('#gestureConfidence').textContent=`${Math.round(confidence*100)}%`;
  setRecognitionHealth(`保持动作 ${Math.min(100,Math.round(elapsed/holdMs*100))}%`,'candidate');
  if(elapsed>=holdMs&&candidateFrames>=2)triggerGesture(id);
}
function resetCandidateIfStale(now){
  if(currentCandidate&&now-lastCandidateAt>180){
    currentCandidate='';candidateFrames=0;candidateSince=0;
  }
}
function processRecognition(result,now){
  const all=result?.landmarks||[];
  const lm=all[0];
  const builtin=result?.gestures?.[0]?.[0];
  if(!lm){
    if(now-lastHandSeenAt>450){
      $('#gestureNow').textContent='未检测到手';
      $('#gestureConfidence').textContent='--';
      setRecognitionHealth('请将手掌完整放进画面','idle');
    }
    wristHistory=[];openPalmSince=0;resetCandidateIfStale(now);
    return;
  }
  lastHandSeenAt=now;
  const scores=handPoseScores(lm);
  const builtinName=builtin?.categoryName||'None';
  const builtinScore=builtin?.score||0;
  if(builtinName==='Thumb_Up')scores.thumbUp=Math.max(scores.thumbUp,builtinScore);
  if(builtinName==='Victory')scores.victory=Math.max(scores.victory,builtinScore);
  if(builtinName==='Open_Palm')scores.open=Math.max(scores.open,builtinScore);
  const twoHandHeart=isTwoHandHeart(all);
  if(twoHandHeart)scores.heart=1;

  const wave=detectWave(lm,scores.open,now);
  if(wave.detected){
    $('#gestureNow').textContent='识别到挥手';
    $('#gestureConfidence').textContent=`${Math.round(Math.max(scores.open,wave.progress)*100)}%`;
    wristHistory=[];openPalmSince=0;triggerGesture('wave');return;
  }
  if(wave.moving&&scores.open>.66){
    $('#gestureNow').textContent='正在识别挥手';
    $('#gestureConfidence').textContent=`${Math.round(wave.progress*100)}%`;
    setRecognitionHealth('继续左右挥动手掌','candidate');
    openPalmSince=0;resetCandidateIfStale(now);return;
  }

  const candidates=[
    {id:'heart',score:scores.heart,threshold:twoHandHeart?.68:.7,hold:twoHandHeart?150:260},
    {id:'like',score:scores.thumbUp,threshold:.68,hold:240},
    {id:'victory',score:scores.victory,threshold:.72,hold:230}
  ].sort((a,b)=>b.score-a.score);
  const best=candidates[0];
  if(best.score>=best.threshold){
    openPalmSince=0;
    confirmCandidate(best.id,best.score,now,best.hold);
    return;
  }

  if(scores.open>.76){
    const center=palmCenter(lm);
    const recent=wristHistory.filter(p=>now-p.t<400);
    let movement=0;
    for(let i=1;i<recent.length;i++)movement+=Math.abs(recent[i].x-recent[i-1].x);
    if(movement<.045){
      if(!openPalmSince)openPalmSince=now;
      const held=now-openPalmSince;
      $('#gestureNow').textContent='手掌停留中';
      $('#gestureConfidence').textContent=`${Math.round(scores.open*100)}%`;
      setRecognitionHealth(`保持静止 ${Math.min(100,Math.round(held/2100*100))}%`,'candidate');
      if(held>2100){triggerGesture('open');openPalmSince=now+3500}
      resetCandidateIfStale(now);
      return;
    }
  }
  openPalmSince=0;resetCandidateIfStale(now);
  const top=Math.max(scores.heart,scores.thumbUp,scores.victory,scores.open,builtinScore);
  $('#gestureNow').textContent='检测到手';
  $('#gestureConfidence').textContent=`${Math.round(top*100)}%`;
  setRecognitionHealth('手部追踪正常，请完整展示动作','tracking');
}
function recognitionLoop(){
  if(!stream||!recognizer){recognitionFrame=null;return}
  recognitionFrame=requestAnimationFrame(recognitionLoop);
  const video=$('#video'),now=performance.now();
  if(video.readyState<2||video.currentTime===lastVideoTime)return;

  const interval=engineType==='legacy-hands'?75:55;
  if(now-lastInferenceAt<interval)return;
  lastInferenceAt=now;
  lastVideoTime=video.currentTime;

  if(engineType==='legacy-hands'){
    if(legacyFrameBusy)return;
    legacyFrameBusy=true;
    Promise.resolve(recognizer.send({image:video}))
      .catch(error=>{
        legacyFrameBusy=false;
        inferenceErrors++;
        if(inferenceErrors<=3)console.warn('轻量手势引擎单帧失败',error);
        if(inferenceErrors===3){
          $('#statusPill').textContent='轻量引擎运行异常';
          setRecognitionHealth('轻量引擎异常，正在切换备用引擎…','loading');
          loadRecognizer(true).then(model=>{
            if(model&&stream){
              cancelAnimationFrame(recognitionFrame);
              recognitionLoop();
            }
          });
        }
      });
    return;
  }

  try{
    const timestamp=Math.max(0,Math.round(now));
    const result=recognizer.recognizeForVideo(video,timestamp);
    inferenceErrors=0;
    processRecognition(result,now);
  }catch(error){
    inferenceErrors++;
    if(inferenceErrors<=3)console.warn('备用引擎单帧识别失败',error);
    if(inferenceErrors===3){
      $('#statusPill').textContent='识别运行异常';
      setRecognitionHealth('识别引擎异常，请重新连接','error');
      $('#retryGestureBtn')?.classList.remove('hidden');
      log('连续三帧识别失败，请重新连接手势引擎');
    }
  }
}
async function requestCameraStream(){
  try{
    return await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false});
  }catch(error){
    if(error?.name!=='OverconstrainedError'&&error?.name!=='ConstraintNotSatisfiedError')throw error;
    return navigator.mediaDevices.getUserMedia({video:true,audio:false});
  }
}
function setCameraLoading(loading){
  cameraStarting=loading;
  const top=$('#cameraBtn'),allow=$('#allowCameraBtn');
  top.disabled=loading;allow.disabled=loading;
  if(loading){top.textContent='正在请求权限…';allow.textContent='正在开启…'}
  else{allow.textContent='允许摄像头';if(!stream)top.textContent='开启摄像头'}
}
async function startCamera(){
  if(cameraStarting||stream)return;
  const session=++cameraSession;
  setCameraLoading(true);
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error('当前浏览器不支持摄像头 API'),{name:'NotSupportedError'});
    if(!window.isSecureContext&&!['localhost','127.0.0.1'].includes(location.hostname))throw Object.assign(new Error('需要 HTTPS 或 localhost'),{name:'SecurityError'});
    const newStream=await requestCameraStream();
    if(session!==cameraSession){newStream.getTracks().forEach(track=>track.stop());return}
    stream=newStream;
    window.LingkongCamera?.adoptStream(stream);
    const video=$('#video');
    video.srcObject=stream;
    await withTimeout(video.play(),8000,'摄像头画面启动');
    if(session!==cameraSession)return;
    video.style.display='block';
    $('#cameraPlaceholder').style.display='none';
    $('#cameraBtn').textContent='关闭摄像头';
    $('#cameraStatus').textContent='摄像头正常';
    $('#statusPill').textContent='相机已开启 · 正在加载识别';setRecognitionHealth('相机正常，正在连接手势引擎…','loading');
    $('#permissionModal')?.classList.add('hidden');
    demoMode=false;lastVideoTime=-1;lastInferenceAt=0;inferenceErrors=0;
    toast('摄像头已开启');
    log('摄像头权限已允许，开始加载手势模型');
    loadRecognizer().then(model=>{
      if(session!==cameraSession||!stream)return;
      if(model){
        cancelAnimationFrame(recognitionFrame);
        recognitionLoop();
        setTimeout(()=>{
          if(stream&&engineType==='legacy-hands'&&!legacyFirstResult){
            setRecognitionHealth('引擎已连接但首帧较慢，请保持手掌在画面中','candidate');
          }
        },5000);
      }
    });
  }catch(error){
    console.error('Camera start failed:',error);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    const video=$('#video');video.pause();video.srcObject=null;video.style.display='none';
    $('#cameraPlaceholder').style.display='flex';
    $('#cameraStatus').textContent='摄像头开启失败';
    $('#statusPill').textContent='演示模式';
    const msg=error?.name==='NotAllowedError'?'摄像头权限被拒绝，请在地址栏左侧重新允许。':error?.name==='NotFoundError'?'没有检测到可用摄像头。':error?.name==='NotReadableError'?'摄像头正被其他软件占用，请关闭后重试。':error?.name==='SecurityError'?'请通过 localhost 或 HTTPS 打开网站。':'无法打开摄像头，请刷新后重试。';
    toast(msg);log(`摄像头启动失败：${error?.name||error?.message||error}`);
  }finally{
    if(session===cameraSession)setCameraLoading(false);
  }
}
function stopCamera(){
  cameraSession++;
  cancelAnimationFrame(recognitionFrame);recognitionFrame=null;
  stream?.getTracks().forEach(track=>track.stop());stream=null;window.LingkongCamera?.adoptStream(null);
  const video=$('#video');video.pause();video.srcObject=null;video.style.display='none';
  wristHistory=[];openPalmSince=0;currentCandidate='';candidateFrames=0;candidateSince=0;lastCandidateAt=0;lastHandSeenAt=0;lastVideoTime=-1;lastInferenceAt=0;inferenceErrors=0;legacyFrameBusy=false;
  $('#cameraPlaceholder').style.display='flex';
  $('#cameraBtn').disabled=false;$('#cameraBtn').textContent='开启摄像头';
  $('#allowCameraBtn').disabled=false;$('#allowCameraBtn').textContent='允许摄像头';
  $('#cameraStatus').textContent='摄像头待开启';
  $('#statusPill').textContent='演示模式';
  $('#gestureNow').textContent='等待动作';$('#gestureConfidence').textContent='--';setRecognitionHealth('手势引擎：等待开启','idle');
  log('摄像头与手势识别已关闭');
}

function reportRuntimeError(message,error){
  console.error(message,error);
  const pill=document.querySelector('#statusPill');if(pill)pill.textContent='页面运行异常';
  const logList=document.querySelector('#logList');if(logList){const item=document.createElement('div');item.className='log-item';item.textContent=`运行异常：${error?.message||message}`;logList.prepend(item)}
}
function initApp(){
  try{
    const required=['effectCanvas','allowCameraBtn','skipCameraBtn','cameraBtn','video','cameraPlaceholder','agentInput','generateBtn','logList','recognitionHealth','retryGestureBtn'];
    const missing=required.filter(id=>!document.getElementById(id));
    if(missing.length)throw new Error(`页面元素缺失：${missing.join(', ')}`);
    renderGestures();renderHistory();renderSceneLibrary('festival');resizeCanvas();
    window.addEventListener('resize',resizeCanvas);
    window.LingkongCamera?.register({start:startCamera,stop:stopCamera,toggle:()=>stream?stopCamera():startCamera()});
    window.__lingkongMainReady=true;
    $('#retryGestureBtn').onclick=async()=>{
      if(!stream)return toast('请先开启摄像头');
      $('#retryGestureBtn').classList.add('hidden');
      setRecognitionHealth('正在重新连接手势引擎…','loading');
      const model=await loadRecognizer(true);
      if(model&&stream){cancelAnimationFrame(recognitionFrame);lastVideoTime=-1;recognitionLoop()}
    };
    $('#skipCameraBtn').addEventListener('click',()=>{demoMode=true;toast('已进入演示模式');log('用户暂时跳过摄像头授权')});
    $$('[data-action]').forEach(button=>button.onclick=()=>execute(button.dataset.action));
    $('#generateBtn').onclick=()=>{const text=$('#agentInput').value.trim();if(!text)return toast('请先描述想生成的效果');generateFromText(text)};
    $$('#chips button').forEach(button=>button.onclick=()=>{$('#agentInput').value=button.textContent.replace(/^[^\u4e00-\u9fa5]+/,'').trim();$('#generateBtn').click()});
    $$('#featuredScenes [data-scene]').forEach(button=>button.onclick=()=>generateScene(button.dataset.scene));
    $$('#sceneTabs button').forEach(button=>button.onclick=()=>{$$('#sceneTabs button').forEach(item=>item.classList.toggle('active',item===button));renderSceneLibrary(button.dataset.category)});
    $('#collapseScenesBtn').onclick=()=>{const library=$('#sceneLibrary');library.classList.toggle('hidden');$('#collapseScenesBtn').textContent=library.classList.contains('hidden')?'展开':'收起'};
    $('#applyRecommendBtn').onclick=()=>{if(!pendingRecommendation)return;$('#agentInput').value=pendingRecommendation;$('#recommendCard').classList.add('hidden');$('#generateBtn').click()};
    $('#clearHistoryBtn').onclick=()=>{promptHistory=[];localStorage.removeItem('lingkongPromptHistory');renderHistory()};
    
    $('#demoBtn').onclick=()=>{demoMode=!demoMode;$('#statusPill').textContent=demoMode?'演示模式':stream?'实时识别中':'请开启摄像头';toast(demoMode?'已进入演示模式':'请开启摄像头使用识别模式')};
    window.addEventListener('keydown',event=>{if(['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))return;const map={'1':'nextProduct','2':'coupon','3':'like','4':'lottery','5':'pause','s':'雪花','h':'爱心雨','f':'烟花','c':'彩带','r':'清空全部特效'},action=map[event.key.toLowerCase()];if(!action)return;if(['nextProduct','coupon','like','lottery','pause'].includes(action))execute(action);else generateFromText(action)});
    $('#agentInput').addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key==='Enter')$('#generateBtn').click()});
    log('系统已就绪：摄像头会先打开，手势模型随后加载');

    if(window.__lingkongFallbackStream&&!stream){
      stream=window.__lingkongFallbackStream;
      window.LingkongCamera?.adoptStream(stream);
      const video=$('#video');
      video.srcObject=stream;
      video.style.display='block';
      $('#cameraPlaceholder').style.display='none';
      $('#permissionModal')?.classList.add('hidden');
      $('#cameraBtn').textContent='关闭摄像头';
      $('#cameraStatus').textContent='摄像头正常';
      $('#statusPill').textContent='相机已开启 · 正在加载识别';
      loadRecognizer().then(model=>{if(model&&stream){cancelAnimationFrame(recognitionFrame);recognitionLoop()}});
    }

  }catch(error){reportRuntimeError('初始化失败',error)}
}
window.addEventListener('error',event=>reportRuntimeError('脚本错误',event.error||new Error(event.message)));
window.addEventListener('unhandledrejection',event=>reportRuntimeError('异步运行错误',event.reason));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initApp,{once:true});else initApp();
