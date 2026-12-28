import {lines,cats,periods,types,uid,today,monthEnd,emptyBoard,newGoal,periodStats,status,stats,monthStats,publicBoard,sanitizeBoard,demoBoard,clamp,newWinningLines} from './engine.js';
import * as Cloud from './cloud.js';
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeColor=v=>/^#[0-9a-f]{6}$/i.test(v)?v:'#6c947b';
const pct=v=>Math.max(0,Math.min(100,Number(v)||0));
const storage='ongi-bingo-v1';
const parse=(s,f)=>{try{return JSON.parse(s)||f}catch{return f}};
let savedLocal=null;try{savedLocal=localStorage.getItem(storage)}catch{}
let local=parse(savedLocal,{years:{},year:2027,sample:true,posts:{},reactions:{},comments:{}});
local.years||={};local.posts||={};local.reactions||={};local.comments||={};
let year=Number(local.year)||2027, month=Number(today().slice(5,7)),view='home', group=null, groups=[],user=null, cloudReady=false, cloudError='', syncing=false, pendingWrites=0, hadOwn=false, unsub=null, members=[],boards=[],posts=[],comments=[],reactions=[],board=null, swap=-1, selectedMember=null, openedComments=new Set(), saveQueue=Promise.resolve(), writeError='', toastTimer;
if(year!==Number(today().slice(0,4)))month=1;
function getLocal(y){if(!local.years[y])local.years[y]=local.sample?demoBoard(y):emptyBoard(y);return local.years[y]}
board=getLocal(year);
function localSave(){try{local.year=year;localStorage.setItem(storage,JSON.stringify(local));return true}catch{notify('브라우저 저장 공간이 부족합니다. JSON 백업을 권장합니다.');return false}}
localSave();
const nav=[['home','⌂','홈'],['bingo','▦','내 빙고'],['members','♧','팀원'],['monthly','▤','월별 정산'],['feed','♡','피드'],['report','◔','연간 결산'],['settings','⚙','설정']];
function notify(s){let el=$('#toast');el.textContent=s;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.style.display='none',3300)}
// UI-only celebration state: separate from the board and Firebase records.
const celebrationStorage='ongi-bingo-celebrations-v1';
let celebrationSeen={};
try{const saved=JSON.parse(localStorage.getItem(celebrationStorage)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))celebrationSeen=saved}catch{}
let celebrationOverlay=null,celebrationTimer=0,celebrationFrame=0;
function celebrateBingo(count,total,preview=false){
 if(celebrationOverlay){celebrationOverlay.remove();clearTimeout(celebrationTimer)}
 if(!document.getElementById('bingo-celebration-style')){
   const style=document.createElement('style');style.id='bingo-celebration-style';
   style.textContent=`
   .bingo-celebration{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:transparent;pointer-events:none;z-index:2147483647;box-sizing:border-box}
   .bingo-celebration::backdrop{background:transparent;pointer-events:none}
   .bingo-celebration-card{position:absolute;left:50%;top:clamp(30px,13vh,128px);transform:translateX(-50%);width:max-content;max-width:calc(100% - 36px);box-sizing:border-box;text-align:center;border:1px solid #dce6d8;border-radius:23px;background:#fffefa;color:#344b3b;box-shadow:0 10px 45px #233b3450;padding:21px 25px;animation:bingo-pop 2.65s both}
   .bingo-celebration-card strong{display:block;font-size:clamp(26px,7vw,42px);font-weight:800;line-height:1.15;letter-spacing:.035em;color:var(--celebration-theme,#557b61)}
   .bingo-celebration-card span{display:block;font-size:14px;margin-top:7px;font-weight:600;line-height:1.5}
   .bingo-celebration-piece{position:absolute;display:block;left:0;top:0;will-change:transform,opacity;pointer-events:none}
   @keyframes bingo-pop{0%{opacity:0;transform:translate(-50%,-12px) scale(.84)}12%{opacity:1;transform:translate(-50%,0) scale(1.04)}23%,82%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-8px) scale(.98)}}
   @media(prefers-reduced-motion:reduce){.bingo-celebration-card{animation:none}.bingo-celebration-piece{display:none}}
   `;
   document.head.append(style);
 }
 const overlay=document.createElement('div');overlay.className='bingo-celebration';overlay.style.setProperty('--celebration-theme',safeColor(board.theme));
 const card=document.createElement('div');card.className='bingo-celebration-card';card.setAttribute('role','status');card.setAttribute('aria-live','polite');
 const heading=document.createElement('strong');heading.textContent=total===12&&!preview?'ALL BINGO!':'BINGO!';
 const detail=document.createElement('span');detail.textContent=preview?'빵빠레 효과 미리보기':count+'줄 완성! 축하해요! · 총 '+total+'줄';
 card.append(heading,detail);overlay.append(card);
 // A manual popover sits above the existing native goal dialog without blocking clicks.
 document.body.append(overlay);
 if(typeof overlay.showPopover==='function'){try{overlay.setAttribute('popover','manual');overlay.showPopover()}catch{overlay.removeAttribute('popover');if(modal.open)modal.append(overlay)}}else if(modal.open)modal.append(overlay);
 celebrationOverlay=overlay;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 if(!reduced&&typeof Element.prototype.animate==='function'){
   const w=window.innerWidth,h=window.innerHeight,palette=[safeColor(board.theme),'#e8b66b','#f1a8ad','#95baaf','#acacd8','#7aa7ca','#f4dca4'];
   const particles=Math.min(130,70+count*12);
   for(let j=0;j<particles;j++){
     const piece=document.createElement('i'),fromLeft=j%2===0,size=5+Math.random()*7,x=fromLeft?w*.06:w*.94,y=h*(.48+Math.random()*.2),endX=w*(.05+Math.random()*.9),apexX=x+(endX-x)*.7,apexY=Math.max(-40,y-h*(.42+Math.random()*.55)),endY=h+50,spin=(Math.random()-.5)*1500;
     piece.className='bingo-celebration-piece';piece.setAttribute('aria-hidden','true');piece.style.cssText='width:'+size+'px;height:'+(j%4===0?size:size*.53)+'px;border-radius:'+(j%4===0?'50%':'1.5px')+';background:'+palette[j%palette.length];overlay.append(piece);
     const pos=(xx,yy,r)=>'translate3d('+xx+'px,'+yy+'px,0) rotate('+r+'deg)';
     piece.animate([{transform:pos(x,y,0),opacity:1},{transform:pos(apexX,apexY,spin*.45),offset:.36,opacity:1,easing:'cubic-bezier(.35,0,.75,.7)'},{transform:pos(endX,endY,spin),opacity:0}],{duration:1600+Math.random()*850,delay:Math.random()*100,easing:'linear',fill:'both'});
   }
 }
 celebrationTimer=setTimeout(()=>{overlay.remove();if(celebrationOverlay===overlay)celebrationOverlay=null},2700);
}
function trackBingoCelebration(allow=true){
 if(!board||board.year!==year)return;
 const scope=JSON.stringify(group&&user?['group',user.uid,group.id,year]:['local',year]);
 const current=stats(board,cutoff()).winning;
 const previous=celebrationSeen[scope];
 const newly=Array.isArray(previous)&&previous.every(Array.isArray)?newWinningLines(previous,current):[];
 if(JSON.stringify(previous)!==JSON.stringify(current)){
   celebrationSeen[scope]=current;
   try{localStorage.setItem(celebrationStorage,JSON.stringify(celebrationSeen))}catch{}
 }
 if(allow&&newly.length){cancelAnimationFrame(celebrationFrame);celebrationFrame=requestAnimationFrame(()=>celebrateBingo(newly.length,current.length))}
}
function err(e){console.error(e);notify('오류: '+(e?.message||e))}
function setView(v){view=v;swap=-1;selectedMember=null;render();window.scrollTo({top:0,behavior:'instant'})}
function save({quiet=false,celebrate=true}={}){
  board.updated=new Date().toISOString();
  if(group&&user){
    const gid=group.id,copy=structuredClone(board);hadOwn=true;pendingWrites++;syncing=true;writeError='';
    saveQueue=saveQueue.catch(()=>{}).then(()=>Cloud.saveBoard(gid,copy)).then(()=>{if(!quiet)notify('모임에 저장했어요.')}).catch(e=>{writeError='클라우드 저장 실패: '+e.message;err(e)}).finally(()=>{pendingWrites--;syncing=!!pendingWrites;render()});
  }else{local.years[year]=board;localSave();if(!quiet)notify('저장했어요.')}
  render({celebrate});
}
const isGroup=()=>!!(group&&user);
const memberOf=id=>members.find(m=>m.id===id);
const dateNow=()=>today();
const cutoff=()=>dateNow();
const distinctYears=()=>[...new Set([year,2027,Number(today().slice(0,4)),...Object.keys(local.years).map(Number),year-1,year+1])].filter(y=>y>=2000&&y<=2100).sort((a,b)=>a-b);
function avatar(name,color){return '<span class="ava" style="background:'+safeColor(color)+'35;color:#344b3b">'+esc((name||'나').slice(0,1))+'</span>'}
function primary(action,label,extra=''){return '<button class="primary" data-act="'+action+'" '+extra+'>'+label+'</button>'}
function button(action,label,extra=''){return '<button data-act="'+action+'" '+extra+'>'+label+'</button>'}
function statBox(label,val,suffix,desc=''){return '<div class="stat"><div class="small muted">'+label+'</div><div class="big">'+val+' <span class="suffix">'+suffix+'</span></div>'+(desc?'<div class="tiny muted">'+desc+'</div>':'')+'</div>'}
function statStrip(s){return '<div class="stats">'+statBox('달성 목표',s.done,'/ 25','전체 빙고 25칸')+statBox('완성 빙고',s.bingo,'/ 12줄','가로 · 세로 · 대각선')+statBox('연간 달성률',s.rate??s.done*4,'%','목표 완료 기준')+'</div>'}
function bar(v,color){return '<div class="bar" style="--theme:'+safeColor(color||board.theme)+'"><i style="width:'+pct(v)+'%"></i></div>'}
function title(k,h,desc,action=''){return '<div class="hero"><div><div class="eyebrow">'+k+'</div><h1>'+h+'</h1><p class="subtitle">'+desc+'</p></div>'+action+'</div>'}
function statsFor(b,shared=false){return shared?{done:b.done,bingo:b.bingo,rate:b.done*4,winning:b.winning,statuses:b.goals}:stats(b,cutoff())}
function boardHTML(b,{shared=false,small=false}={}){
  const s=statsFor(b,shared), win=new Set((s.winning||[]).flat());
  const color=safeColor(b.theme), pattern=['dots','grid','plain'].includes(b.pattern)?b.pattern:'dots';
  let cells=b.goals.map((g,i)=>{
    const st=shared?g:s.statuses[i],done=!!st?.done,p=st?.progress||0,cls=done?'done':p>0?'progress':g?'':'empty';
    const label=g?esc(g.title):shared?'—':'+';
    const extra=shared?'data-act="shared-goal" data-id="'+i+'"':swap!==-1?'data-act="swap-to" data-id="'+i+'"':'data-act="goal" data-id="'+i+'" draggable="true" data-drag="'+i+'"';
    return '<button class="cell '+cls+(win.has(i)?' line':'')+(swap===i&&!shared?' swap':'')+'" style="--p:'+pct(p)+'%" '+extra+' aria-label="'+esc(g?g.title:'빈 목표 칸')+'">'+(done?'<span class="check">✓ 완료</span>':'')+'<span class="label">'+label+'</span>'+(g&&!done?'<span class="percentage">'+esc(p)+'%</span>':'')+'</button>'
  }).join('');
  return '<div class="boardwrap pattern-'+pattern+'" style="--theme:'+color+'"><div class="board-heading"><strong>'+b.year+' Bingo</strong><span class="pill">'+esc(b.name)+' · '+s.bingo+' BINGO</span></div><div class="board">'+cells+'</div><div class="legend"><span><i style="background:#fff;border:1px solid #dfe2d7"></i>미달성</span><span><i style="background:'+color+'33"></i>진행 중</span><span><i style="background:'+color+'77"></i>달성</span><span><i style="border:2px solid '+color+'"></i>빙고 줄</span></div></div>';
}
function demoMembers(){
  const data=[['다온','#91a895',[0,1,2,3,4,6,12,18,24]],['이든','#9d9fc4',[0,5,10,15,20,6,8,12,16,24,22,14,4]],['하루','#caa0a6',[1,4,7,12,19,21]]];
  return data.map(([name,theme,done],index)=>{const b=demoBoard(year);b.name=name;b.theme=theme;b.intro='예시 팀원 · 실제 데이터가 아닙니다.';const shared=publicBoard(b);shared.goals=shared.goals.map((g,i)=>({...g,done:done.includes(i),progress:done.includes(i)?100:((i*13+index*11)%81)}));shared.winning=lines.filter(l=>l.every(n=>done.includes(n)));shared.bingo=shared.winning.length;shared.done=done.length;shared.id='sample'+index;shared.monthly=Array.from({length:12},(_,i)=>({rate:i<3?60+((i+index)*11)%40:null,newly:i<3?i+1:0,completed:0,settled:i<3,note:''}));return shared});
}
function allBoards(){
  const mine={...publicBoard(board),id:(isGroup()?user.uid:'local')};
  if(isGroup())return [mine,...members.filter(m=>m.id!==user.uid).map(m=>boards.find(b=>b.id===m.id)||{id:m.id,name:m.name,theme:'#9da99e',year,goals:Array(25).fill(null),done:0,bingo:0,winning:[],monthly:[],intro:'아직 목표를 작성하지 않았어요.'})];
  return [mine,...(local.sample?demoMembers():[])];
}
function memberCard(b){
  const mine=b.id===((isGroup()?user.uid:'local')),win=new Set((b.winning||[]).flat());
  return '<button class="member" data-act="member" data-id="'+esc(b.id)+'" style="--theme:'+safeColor(b.theme)+'"><div class="between"><div class="row">'+avatar(b.name,b.theme)+'<strong>'+esc(b.name)+'</strong>'+(mine?'<span class="pill">나</span>':'')+'</div></div><div class="member-mini">'+b.goals.map((g,i)=>'<div class="'+(g?.done?'on ':'')+(win.has(i)?'win':'')+'"></div>').join('')+'</div><div class="between tiny"><span class="muted">'+Number(b.done||0)+'/25 달성</span><strong>'+Number(b.bingo||0)+' BINGO</strong></div>'+bar(b.done*4,b.theme)+'</button>';
}
function teamPanel(){const bs=allBoards();return '<div class="panel"><div class="between headerline"><h2>우리 모임 빙고</h2>'+button('members','모두 보기 →','class="ghost small"')+'</div>'+(local.sample&&!isGroup()?'<p class="hint" style="margin-bottom:12px">예시 팀원 3명으로 화면을 둘러볼 수 있어요.</p>':'')+'<div class="member-grid">'+bs.map(memberCard).join('')+'</div></div>'}
function recentRecords(){let rows=board.goals.flatMap((g,i)=>g?g.records.map(r=>({...r,title:g.title,i})):[]).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);return rows.length?rows.map(r=>'<div class="list-item"><span class="pill">'+esc(r.date.slice(5))+'</span><div class="grow"><strong class="break">'+esc(r.title)+'</strong><div class="hint">'+esc(r.note||r.amount+'회 기록')+'</div></div><button class="ghost small" data-act="goal" data-id="'+r.i+'">보기</button></div>').join(''):'<div class="empty-state">아직 실천 기록이 없어요.<br>빙고 칸에서 첫 기록을 남겨 보세요.</div>'}
function home(){
 const s=stats(board,cutoff()),bs=allBoards();
 return title('OUR YEARLY PROJECT',year+'년, 함께 채우는 일 년','각자의 목표를 나누고 작은 성취를 응원해요.',primary('bingo','내 빙고 열기 →'))+(local.sample&&!isGroup()?'<div class="banner">예시 모드 · 25개 예시 목표와 가상 팀원이 표시됩니다. '+button('start-real','빈 빙고로 시작','class="small"')+'</div>':'')+statStrip(s)+'<div class="split"><section class="panel"><div class="between headerline"><h2>나의 빙고</h2>'+button('png','PNG 저장','class="small"')+'</div>'+boardHTML(board)+'</section><div class="stack">'+teamPanel()+'<div class="panel"><div class="between headerline"><h2>최근 실천</h2>'+button('monthly','월별 정산 →','class="ghost small"')+'</div>'+recentRecords()+'</div></div></div>';
}
function bingo(){
 const s=stats(board,cutoff());
 return title('MY BINGO','나의 '+year+' 빙고','칸을 눌러 목표를 설정하거나 실천 기록을 추가하세요.',button('png','↧ 빙고 이미지 저장'))+statStrip(s)+'<div class="split"><div class="panel"><div class="between headerline"><h2>목표 빙고판</h2><div class="row">'+button('swap',swap!==-1?'배치 취소':'칸 위치 변경','class="small"')+'</div></div>'+(swap!==-1?'<div class="notice">'+(swap===-2?'교환할 첫 번째 칸을 선택하세요.':'교환할 두 번째 칸을 선택하세요.')+'</div>':'')+boardHTML(board)+'<p class="hint section-gap">설정한 목표 '+s.set+'/25 · PC에서는 칸을 드래그하여 위치를 교환할 수 있습니다.</p></div><div class="panel"><div class="headerline"><h2>목표 목록</h2><p class="hint">진행률과 달성 기준을 확인하세요.</p></div><div class="list">'+board.goals.map((g,i)=>g?'<div class="list-item"><div class="grow"><div class="between"><strong class="break">'+esc(g.title)+'</strong><span class="pill">'+types[g.type]+'</span></div><div class="hint">'+esc(metric(g,s.statuses[i]))+'</div>'+bar(s.statuses[i].progress)+'</div><button data-act="goal" data-id="'+i+'" class="ghost">›</button></div>':'').join('')+'</div>'+(s.set<25?primary('add-goal','＋ 빈 칸에 목표 추가'):'')+'</div></div>';
}
function metric(g,s){if(g.type==='limit'){const periodsNow=periodStats(g,year,cutoff()),current=periodsNow.find(p=>p.start<=cutoff()&&p.end>=cutoff());return '준수 '+s.value+'/'+s.total+'주기'+(current?' · 현재 '+current.amount+'/'+g.target+' '+g.unit+(current.amount>g.target?' (한도 초과)':' 이하'):'')}if(g.type==='repeat')return '연간 '+s.value+'/'+s.needed+'개 필요 주기 · 현재까지 실천율 '+(s.pace===null?'—':s.pace+'%');if(g.type==='once')return s.done?'달성 완료':'아직 미완료';return s.value+' / '+g.target+' '+g.unit}
function memberPage(){
 const bs=allBoards(),b=bs.find(x=>x.id===selectedMember);
 if(b)return title('MEMBER BINGO',esc(b.name)+'의 빙고',esc(b.intro||'팀원의 공유 목표를 확인해요.'),button('members','← 팀원 목록'))+statStrip({done:b.done,bingo:b.bingo,rate:b.done*4})+'<div class="split"><div class="panel">'+boardHTML(b,{shared:true})+'</div><div class="panel"><h2 class="headerline">공유 목표</h2>'+b.goals.filter(Boolean).map(g=>'<div class="list-item"><div class="grow"><strong class="break">'+esc(g.title)+'</strong><div class="hint">'+(g.type?types[g.type]+' · ':'')+esc(g.category||'')+'</div>'+bar(g.progress,b.theme)+'</div><span class="pill">'+(g.done?'완료':esc(g.progress)+'%')+'</span></div>').join('')+'<p class="hint section-gap">비공개 목표는 빈 칸으로 표시되며 공유 통계에 포함되지 않습니다.</p></div></div>';
 return title('MEMBERS','우리 모임의 빙고','서로 다른 목표, 같은 일 년.',isGroup()?button('group-manage','모임 관리'):button('groups','모임 연결'))+(local.sample&&!isGroup()?'<div class="banner">가상 팀원 예시 화면입니다. Firebase 연결 후 실제 팀원의 빙고가 나타납니다.</div>':'')+'<div class="stats">'+statBox('참여 인원',bs.length,'명')+statBox('평균 달성률',Math.round(bs.reduce((n,b)=>n+b.done*4,0)/bs.length),'%')+statBox('함께 완성한 빙고',bs.reduce((n,b)=>n+b.bingo,0),'줄')+'</div><div class="panel"><div class="member-grid">'+bs.map(memberCard).join('')+'</div></div>';
}
function monthly(){
 const m=monthStats(board,month,cutoff()),review=board.reviews[month]||{};
 const monthButtons=Array.from({length:12},(_,i)=>'<button class="'+(i+1===month?'selected':'')+'" data-act="month" data-id="'+(i+1)+'">'+(i+1)+'월<span class="dot">'+(board.reviews[i+1]?.settled?'✓ 완료':'·')+'</span></button>').join('');
 const bs=allBoards();
 return title('MONTHLY REVIEW',year+'년 '+month+'월 정산','이번 달 실천을 기록하고, 한 달의 나를 돌아보세요.')+'<div class="panel headerline"><div class="between"><h2>월 선택</h2><span class="pill">'+(review.settled?'정산 완료':'미정산')+'</span></div><div class="month-grid">'+monthButtons+'</div></div><div class="stats">'+statBox('주기별 목표 준수율',m.rate===null?'—':m.rate,'%',m.repeatHit+'/'+m.repeatTotal+' 종료 주기')+statBox('이번 달 신규 달성',m.newly,'개')+statBox('월말 누적 달성',today()<year+'-'+String(month).padStart(2,'0')+'-01'?'—':m.completed,'/25')+'</div><div class="split"><div class="panel"><div class="between headerline"><h2>이번 달 목표 기록</h2><span class="hint">기록을 눌러 수정</span></div>'+m.rows.map(r=>'<div class="list-item"><div class="grow"><strong class="break">'+esc(r.g.title)+'</strong><div class="hint">'+(['repeat','limit'].includes(r.g.type)?(r.g.type==='limit'?'준수 ':'종료 주기 ')+r.periodHit+'/'+r.periodCount+(r.g.type==='limit'?' · 이번 달 기록 '+r.amount+' '+esc(r.g.unit):''):r.g.type==='once'?(r.status.done?'완료':'미완료'):'이번 달 +'+r.amount+' '+esc(r.g.unit)+' · 누적 '+r.status.value+'/'+r.g.target)+'</div></div><button data-act="goal" data-id="'+r.i+'">기록</button></div>').join('')+(!m.rows.length?'<div class="empty-state">목표를 먼저 등록해 주세요.</div>':'')+'</div><div class="stack"><section class="panel"><h2 class="headerline">나의 월간 회고</h2><form id="review-form" class="fields"><label class="field">이번 달의 기록<textarea name="note" maxlength="3000" placeholder="잘한 점, 아쉬운 점, 다음 달에 하고 싶은 것...">'+esc(review.note||'')+'</textarea></label><label class="checklabel"><input type="checkbox" name="share" '+(review.share?'checked':'')+'> 팀원에게 회고 공개</label><label class="checklabel"><input type="checkbox" name="settled" '+(review.settled?'checked':'')+'> 이 달의 정산 완료</label><button class="primary" type="submit">회고 저장</button></form><div class="hint section-gap">반복·제한 목표의 2주·주 단위는 주기 종료일이 해당 월에 속할 때 정산돼요.</div></section><section class="panel"><h2 class="headerline">팀원 정산 현황</h2>'+bs.map(b=>{const x=b.monthly?.[month-1]||{};return '<div class="list-item">'+avatar(b.name,b.theme)+'<div class="grow"><div class="between"><strong>'+esc(b.name)+'</strong><span class="pill '+(x.settled?'':'warn')+'">'+(x.settled?'정산 완료':'미정산')+'</span></div><span class="hint">주기별 준수율 '+(x.rate==null?'—':x.rate+'%')+' · 신규 '+(x.newly||0)+'개</span>'+(x.note?'<p class="note small">'+esc(x.note)+'</p>':'')+'</div></div>'}).join('')+'</section></div></div>';
}
function groupReport(){
 const bs=allBoards(),total=bs.reduce((n,b)=>n+b.done,0),bingos=bs.reduce((n,b)=>n+b.bingo,0);
 return '<section class="panel section-gap"><div class="between headerline"><h2>우리 모임 연간 결산</h2><span class="pill">'+bs.length+'명</span></div><div class="stats">'+statBox('공유된 달성 목표',total,'개')+statBox('완성 빙고 합계',bingos,'줄')+statBox('평균 달성률',Math.round(total/(25*bs.length)*100),'%')+'</div><div class="list">'+bs.map(b=>'<div class="list-item">'+avatar(b.name,b.theme)+'<div class="grow"><div class="between"><strong>'+esc(b.name)+'</strong><span class="hint">'+b.done+'/25 · '+b.bingo+'줄</span></div>'+bar(b.done*4,b.theme)+'</div></div>').join('')+'</div><p class="hint section-gap">팀원이 공개한 목표를 기준으로 계산됩니다.</p></section>';
}
function report(){
 const s=stats(board,cutoff()),months=Array.from({length:12},(_,i)=>monthStats(board,i+1,cutoff())),sorted=board.goals.map((g,i)=>g?{g,s:s.statuses[i]}:null).filter(Boolean).sort((a,b)=>b.s.progress-a.s.progress);
 return title('YEAR IN REVIEW',year+'년의 작은 성취들','12월 31일까지의 실천이 쌓여 연말 결산이 완성됩니다.',button('png','↧ 빙고 PNG 저장'))+statStrip(s)+'<div class="split"><section class="panel"><div class="report-ring" style="--p:'+s.rate+'%"><div><strong>'+s.rate+'%</strong><span class="tiny muted">목표 달성률</span></div></div><h2 style="text-align:center">연간 진행 현황</h2><p class="hint" style="text-align:center;margin-top:6px">'+s.done+'개 달성 · '+s.bingo+'줄 빙고 · '+(25-s.done)+'칸 남음</p><div class="divider"></div><h2>월별 주기별 목표 준수율</h2><div class="chart">'+months.map((m,i)=>'<div class="chart-col"><span>'+ (m.rate===null?'—':m.rate+'%')+'</span><div class="chart-bar" style="height:'+ (m.rate===null?0:pct(m.rate)*1.3) +'px;opacity:'+(m.rate===null?.2:1)+'"></div><span>'+(i+1)+'월</span></div>').join('')+'</div><div class="divider"></div><h2>월별 신규 목표 달성</h2><div class="chart">'+months.map((m,i)=>'<div class="chart-col"><span>'+m.newly+'</span><div class="chart-bar" style="height:'+Math.max(2,m.newly/Math.max(1,...months.map(x=>x.newly))*125)+'px"></div><span>'+(i+1)+'월</span></div>').join('')+'</div></section><div class="stack"><section class="panel"><h2 class="headerline">목표별 결산</h2>'+sorted.map(({g,s})=>'<div class="list-item"><div class="grow"><strong class="break">'+esc(g.title)+'</strong><div class="hint">'+esc(metric(g,s))+'</div>'+bar(s.progress)+'</div><span class="pill">'+s.progress+'%</span></div>').join('')+(!sorted.length?'<div class="empty-state">아직 목표가 없어요.</div>':'')+'</section><section class="panel"><h2 class="headerline">연도별 아카이브</h2><div class="row">'+distinctYears().map(y=>'<button data-act="year" data-id="'+y+'" '+(y===year?'class="primary"':'')+'>'+y+'</button>').join('')+'</div><p class="hint section-gap">연도를 바꾸면 해당 연도의 독립적인 빙고판이 열립니다.</p></section></div></div>'+groupReport();
}
function currentFeed(){return isGroup()?posts:(local.posts[year]||[])}
function getComments(){return isGroup()?comments:(local.comments[year]||[])}
function getReactions(){return isGroup()?reactions:(local.reactions[year]||[])}
function feed(){
 const mine=(isGroup()?user.uid:'local'),data=[...currentFeed()].sort((a,b)=>b.created-a.created);
 return title('ACTIVITY FEED','우리의 작은 성취들','서로의 실천에 응원을 남겨요.')+(!isGroup()?'<div class="banner">현재는 브라우저 안에서만 기록됩니다. 실제 팀원과 공유하려면 모임을 연결해 주세요.</div>':'')+'<div class="split"><div class="stack"><div class="panel"><form id="post-form" class="fields"><label class="field">새로운 기록<textarea name="text" maxlength="3000" required placeholder="오늘의 작은 성취를 나눠 보세요."></textarea></label><div class="between"><select name="kind" class="inline-input"><option>일상</option><option>실천 기록</option><option>목표 달성</option><option>빙고 완성</option><option>월별 정산</option></select><button type="submit" class="primary">글 남기기</button></div></form></div>'+data.map(p=>{const rs=getReactions().filter(r=>r.postId===p.id),liked=rs.some(r=>r.author===mine),cs=getComments().filter(c=>c.postId===p.id).sort((a,b)=>a.created-b.created),open=openedComments.has(p.id);return '<article class="feed-card"><div class="feed-meta">'+avatar(memberOf(p.author)?.name||p.name)+'<div class="grow"><strong>'+esc(memberOf(p.author)?.name||p.name)+'</strong><div class="hint">'+new Date(p.created).toLocaleDateString('ko-KR')+' · '+esc(p.kind)+'</div></div>'+(mine===p.author||group?.owner===mine?'<button class="ghost danger small" data-act="delete-post" data-id="'+esc(p.id)+'">삭제</button>':'')+'</div><p class="note">'+esc(p.text)+'</p><div class="feed-actions"><button data-act="react" data-id="'+esc(p.id)+'" style="'+(liked?'color:#b95368':'')+'">'+(liked?'♥':'♡')+' '+rs.length+'</button><button data-act="comments" data-id="'+esc(p.id)+'">댓글 '+cs.length+'</button></div>'+(open?'<div class="stack">'+cs.map(c=>'<div class="comment"><div class="between"><strong class="small">'+esc(memberOf(c.author)?.name||c.name)+'</strong>'+(mine===c.author||group?.owner===mine?'<button class="ghost danger small" data-act="delete-comment" data-id="'+esc(c.id)+'">삭제</button>':'')+'</div><p class="note small">'+esc(c.text)+'</p></div>').join('')+'<form data-comment="'+esc(p.id)+'" class="row"><input class="grow" name="text" maxlength="1000" required placeholder="응원 댓글..."><button type="submit">등록</button></form></div>':'')+'</article>'}).join('')+(!data.length?'<div class="empty-state">첫 성취를 나눠 보세요!</div>':'')+'</div><div class="panel"><h2 class="headerline">함께하는 사람들</h2>'+allBoards().map(b=>'<div class="list-item">'+avatar(b.name,b.theme)+'<div class="grow"><strong>'+esc(b.name)+'</strong><div class="hint">'+b.done+'개 달성 · '+b.bingo+'줄</div></div></div>').join('')+'</div></div>';
}
function settings(){return title('SETTINGS','나만의 빙고 꾸미기','개인 디자인과 데이터, 모임을 관리하세요.')+'<div class="split"><div class="panel"><h2 class="headerline">프로필 · 디자인</h2><form id="profile-form" class="fields"><label class="field">닉네임<input name="name" maxlength="40" required value="'+esc(board.name)+'"></label><label class="field">한 줄 소개<input name="intro" maxlength="200" value="'+esc(board.intro)+'"></label><div class="form-row"><label class="field">테마 색상<input type="color" name="theme" value="'+safeColor(board.theme)+'"></label><label class="field">배경 무늬<select name="pattern">'+['dots','grid','plain'].map(p=>'<option value="'+p+'" '+(board.pattern===p?'selected':'')+'>'+({dots:'도트',grid:'격자',plain:'없음'}[p])+'</option>').join('')+'</select></label></div><button type="submit" class="primary">저장</button></form><div class="divider"></div><h2 class="headerline">미리보기</h2>'+boardHTML(board)+'<div class="row section-gap">'+button('preview-celebration','빵빠레 효과 미리보기')+'</div></div><div class="stack"><div class="panel"><h2 class="headerline">모임 · 계정</h2><p class="hint">'+(isGroup()?'현재 모임: '+esc(group.name):Cloud.configured?'로그인 후 모임을 연결할 수 있어요.':'Firebase 설정 전 · 오프라인 로컬 모드')+'</p><div class="row section-gap">'+button('groups',isGroup()?'모임 전환 / 참여':'모임 연결')+(isGroup()?button('group-manage','모임 관리'):'')+(user?button('logout','로그아웃'):'')+'</div></div><div class="panel"><h2 class="headerline">데이터 관리</h2><div class="stack">'+button('export','현재 연도 JSON 백업')+button('import','JSON 불러오기')+button('png','빙고판 PNG 저장')+button('carry','다음 해로 미달성 목표 이월')+button('clear','현재 연도 모든 목표 비우기','class="danger"')+(!isGroup()?button('sample',local.sample?'예시 팀원 숨기기':'예시 팀원 표시'):'')+'</div><p class="hint section-gap">JSON에는 개인 기록과 비공개 목표도 포함됩니다. 다른 사람에게 공유하지 않도록 주의하세요.</p></div></div></div>'}
function render({celebrate=true}={}){
 let navHTML=nav.map(([v,i,n])=>'<button data-act="'+v+'" class="'+(view===v?'active':'')+'"><span class="navicon">'+i+'</span>'+n+'</button>').join('');
 let mobileNav=nav.map(([v,i,n])=>'<button data-act="'+v+'" class="'+(view===v?'active':'')+'"><span class="navicon">'+i+'</span>'+n+'</button>').join('');
 let body=({home,bingo,members:memberPage,monthly,feed,report,settings}[view]||home)();
 app.innerHTML='<div class="app"><aside class="side"><div class="brand"><div class="mark">✳</div><div><strong>온기</strong><span>우리의 연간 빙고</span></div></div><div class="group-tag"><span class="tiny muted">'+(isGroup()?'MY GROUP':local.sample?'DEMO GROUP':'PERSONAL SPACE')+'</span><strong>'+esc(group?.name||(local.sample?'우리의 작은 모임':'나의 빙고'))+'</strong><button data-act="groups" class="ghost small" style="padding:3px 0">모임 연결 / 전환 ↗</button></div><nav class="nav">'+navHTML+'</nav><div class="side-bottom"><div class="hint">'+(isGroup()?syncing?'저장 중…':writeError?'저장 실패':'● 모임 연결됨':'● 브라우저 자동저장')+'</div><button data-act="settings" class="row">'+avatar(board.name,board.theme)+'<span class="grow" style="text-align:left">'+esc(board.name)+'</span></button></div></aside><main class="content"><header class="top"><div class="crumb">'+esc(group?.name||'온기')+' / '+nav.find(n=>n[0]===view)?.[2]+'</div><div class="top-actions"><select id="year-select" aria-label="목표 연도">'+distinctYears().map(y=>'<option '+(year===y?'selected':'')+'>'+y+'</option>').join('')+'</select>'+button('groups',isGroup()?'모임':'모임 연결')+avatar(board.name,board.theme)+'</div></header>'+(writeError?'<div class="banner">'+esc(writeError)+' '+button('retry','다시 저장')+'</div>':'')+body+'</main><nav class="mobile-nav" style="grid-template-columns:repeat(7,1fr)">'+mobileNav+'</nav></div>';
 trackBingoCelebration(celebrate);
}
function openModal(title,body){
 modal.innerHTML='<div class="modal-body"><div class="between"><h2>'+title+'</h2><button class="ghost icon-btn" data-act="close" aria-label="닫기">✕</button></div>'+body+'</div>';
 if(!modal.open)modal.showModal();
}
function close(){if(modal.open)modal.close()}
const opt=(value,name,selected)=>'<option value="'+esc(value)+'" '+(value===selected?'selected':'')+'>'+esc(name)+'</option>';
const opts=(obj,selected)=>Object.entries(obj).map(([v,n])=>opt(v,n,selected)).join('');
function goalForm(i){
 const g=board.goals[i]||newGoal(),isNew=!board.goals[i];
 openModal(isNew?'목표 추가':'목표 설정 수정','<form id="goal-form" data-id="'+i+'" class="fields"><label class="field">목표 이름<input name="title" required maxlength="80" value="'+esc(g.title)+'" placeholder="예: 책 20권 읽기"></label><div class="form-row"><label class="field">목표 유형<select name="type" id="goal-type">'+opts(types,g.type)+'</select></label><label class="field">카테고리<select name="category">'+cats.map(c=>opt(c,c,g.category)).join('')+'</select></label></div><div class="form-row" id="target-fields"><label class="field" id="target-label">목표 수량<input name="target" type="number" min="0.001" max="1000000000000" step="any" required value="'+g.target+'"></label><label class="field">단위<input name="unit" maxlength="12" value="'+esc(g.unit)+'" placeholder="권, 회, 시간, 원"></label></div><div id="repeat-fields" class="fields"><label class="field"><span id="period-label">반복 주기</span><select name="period">'+opts({...periods,year:'연간'},g.period)+'</select></label><label class="field" id="threshold-fields">연간 달성 인정 기준 (%)<input name="threshold" type="number" min="1" max="100" step="1" value="'+g.threshold+'"></label><p class="hint" id="period-hint">전체 주기 중 설정한 비율을 성공하면 목표가 달성됩니다. 주 시작은 1월 1일 기준입니다.</p></div><label class="field">공개 범위<select name="visibility">'+opts({all:'목표 이름과 진행률 공개',progress:'제목 숨기고 달성률만 공개',private:'완전히 비공개'},g.visibility)+'</select></label><label class="field">목표 설명 (개인용)<textarea maxlength="1000" name="description" placeholder="어떤 방식으로 실천할지 자유롭게 기록">'+esc(g.description)+'</textarea></label>'+(!isNew&&g.records.length?'<p class="hint">목표 기준을 바꾸면 기존 기록으로 진행률을 다시 계산합니다.</p>':'')+'<button type="submit" class="primary">목표 저장</button></form>');
 updateGoalFields();
}
function updateGoalFields(){
 let type=$('#goal-type')?.value;if(!type)return;
 $('#target-fields').classList.toggle('hide',type==='once');$('#repeat-fields').classList.toggle('hide',!['repeat','limit'].includes(type));
 const limit=type==='limit',period=modal.querySelector('[name=period]'),annual=period.querySelector('[value=year]');annual.disabled=!limit;annual.hidden=!limit;if(!limit&&period.value==='year')period.value='month';
 $('#threshold-fields').classList.toggle('hide',limit);$('#threshold-fields input').disabled=limit;$('#period-label').textContent=limit?'제한 주기':'반복 주기';$('#period-hint').textContent=limit?'각 주기가 종료될 때 기록 합계가 한도 이하면 성공입니다. 모든 주기를 준수해야 달성됩니다. 한도 0도 설정할 수 있습니다.':'전체 주기 중 설정한 비율을 성공하면 목표가 달성됩니다. 주 시작은 1월 1일 기준입니다.';
 $('#target-fields input').required=type!=='once';$('#target-fields input').disabled=type==='once';
 $('#target-fields input').min=limit?'0':'0.001';
 $('#target-label').firstChild.textContent=limit?'한 주기당 허용 한도 (이하)':type==='repeat'?'한 주기당 목표 수량':'연간 목표 수량';
}
function defaultRecordDate(){
 const t=today();
 if(view==='monthly'){
   const start=year+'-'+String(month).padStart(2,'0')+'-01',end=monthEnd(year,month);
   return t<start?start:t>end?end:t;
 }
 return t<year+'-01-01'?year+'-01-01':t>year+'-12-31'?year+'-12-31':t;
}
function goalModal(i){
 const g=board.goals[i];if(!g){goalForm(i);return}
 const s=status(g,year,cutoff()),ps=['repeat','limit'].includes(g.type)?periodStats(g,year,cutoff()):[];
 const recordList=[...g.records].sort((a,b)=>b.date.localeCompare(a.date)).map(r=>'<div class="list-item"><div class="grow"><div class="between"><span class="small muted">'+esc(r.date)+'</span><strong>'+esc(r.amount)+' '+esc(g.unit)+'</strong></div>'+(r.note?'<p class="note small">'+esc(r.note)+'</p>':'')+'</div><button class="ghost danger" data-act="delete-record" data-id="'+i+'" data-record="'+esc(r.id)+'">삭제</button></div>').join('');
 let pRows=ps.filter(p=>view==='monthly'?(g.type==='limit'?p.start<=monthEnd(year,month)&&p.end>=year+'-'+String(month).padStart(2,'0')+'-01':p.end.slice(5,7)===String(month).padStart(2,'0')):true).map(p=>'<div class="period-row"><div><strong>'+p.start.slice(5)+' ~ '+p.end.slice(5)+'</strong><div class="hint">'+(p.waived?'휴식 제외':p.closed?(p.hit?'✓ 성공':g.type==='limit'?'한도 초과':'미달성'):g.type==='limit'&&p.amount>g.target?'한도 초과':p.start>cutoff()?'예정':'진행 중')+'</div></div><span>'+p.amount+'/'+g.target+(g.type==='limit'?' 이하':'')+'</span>'+(g.type==='repeat'?'<button data-act="waive" data-id="'+i+'" data-key="'+p.key+'">'+(p.waived?'복원':'휴식 제외')+'</button>':'')+'</div>').join('');
 openModal(esc(g.title),'<div class="tagrow"><span class="pill">'+types[g.type]+'</span><span class="pill">'+esc(g.category)+'</span><span class="pill">'+({all:'공개',progress:'현황만 공개',private:'비공개'}[g.visibility])+'</span></div>'+(g.description?'<p class="note muted small">'+esc(g.description)+'</p>':'')+'<div class="between"><div><strong style="font-size:27px;color:var(--accent)">'+s.progress+'%</strong><p class="hint">'+esc(metric(g,s))+'</p></div>'+button('edit-goal','목표 수정','data-id="'+i+'"')+'</div>'+bar(s.progress)+'<div class="divider"></div><h3>'+(g.type==='limit'?'사용량 기록 추가':'실천 기록 추가')+'</h3><form id="record-form" data-id="'+i+'" class="fields"><div class="form-row"><label class="field">날짜<input type="date" name="date" min="'+year+'-01-01" max="'+(today()<year+'-12-31'?today():year+'-12-31')+'" required value="'+defaultRecordDate()+'"></label>'+(g.type==='once'?'<label class="field">완료 처리<select name="amount"><option value="1">달성 완료</option></select></label>':'<label class="field">'+(g.type==='limit'?'사용량':'수량')+' ('+esc(g.unit)+')<input name="amount" type="number" step="any" min="0.001" max="1000000000000" value="1" required></label>')+'</div><label class="field">메모 (개인용)<textarea name="note" maxlength="1000" placeholder="기록한 내용이나 소감"></textarea></label><label class="checklabel"><input type="checkbox" name="share" '+(g.visibility==='all'?'':'disabled')+'> 이 실천을 활동 피드에 공유</label><button type="submit" class="primary" '+(today()<year+'-01-01'?'disabled':'')+'>기록 추가</button>'+(today()<year+'-01-01'?'<p class="hint">아직 '+year+'년이 시작되지 않았어요. 연도가 시작되면 기록할 수 있습니다.</p>':'')+'</form>'+(['repeat','limit'].includes(g.type)?'<div class="divider"></div><h3>주기별 '+(g.type==='limit'?'제한':'실천')+' 현황'+(view==='monthly'?' · '+month+'월':'')+'</h3><p class="hint">'+(g.type==='limit'?'사용량을 기록하지 않은 날은 0으로 계산됩니다. 종료 주기의 합계가 한도 이하여야 성공합니다.':'쉴 수밖에 없었던 주기는 휴식 제외로 설정할 수 있어요. 달성 기준이 다시 계산됩니다.')+'</p><div class="period-scroll">'+(pRows||'<p class="hint">이 달에 종료되는 주기가 없습니다.</p>')+'</div>':'')+'<div class="divider"></div><h3>내 기록 ('+g.records.length+'개)</h3><div class="record-scroll">'+(recordList||'<p class="hint">아직 기록이 없습니다.</p>')+'</div><div class="between"><button data-act="delete-goal" data-id="'+i+'" class="danger">목표 삭제</button><button data-act="close">닫기</button></div>');
}
function sharedGoal(i){
 const b=allBoards().find(x=>x.id===selectedMember),g=b?.goals[i];if(!g){notify('공개된 목표가 없습니다.');return}
 openModal(esc(g.title),'<p class="hint">'+esc(b.name)+' · '+esc(g.category||'목표 현황')+'</p><strong style="font-size:26px">'+esc(g.progress)+'%</strong>'+bar(g.progress,b.theme)+'<p>'+ (g.done?'✓ 달성 완료':'진행 중')+'</p><button data-act="close">닫기</button>');
}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function png(){
 const b=board,s=stats(b,cutoff()),c=document.createElement('canvas'),x=c.getContext('2d');c.width=1600;c.height=1810;
 const theme=safeColor(b.theme),win=new Set(s.winning.flat());x.fillStyle='#faf9f2';x.fillRect(0,0,c.width,c.height);
 function text(t,xx,yy,size,color='#34483a',weight='600',align='center'){x.font=weight+' '+size+'px Pretendard, "Malgun Gothic", sans-serif';x.fillStyle=color;x.textAlign=align;x.textBaseline='middle';x.fillText(t,xx,yy)}
 function rect(xx,yy,w,h,r,fill,stroke){x.beginPath();x.roundRect(xx,yy,w,h,r);x.fillStyle=fill;x.fill();if(stroke){x.strokeStyle=stroke;x.lineWidth=4;x.stroke()}}
 text('온기 · '+b.year+' BINGO',800,96,66,theme,'700');text(b.name+'의 신년목표 | '+s.done+'/25 달성 · '+s.bingo+' BINGO · '+s.rate+'%',800,166,32);
 const side=274,gap=12,start=91,top=230;
 for(let i=0;i<25;i++){
   const a=s.statuses[i],g=b.goals[i],xx=start+(i%5)*(side+gap),yy=top+Math.floor(i/5)*(side+gap);
   rect(xx,yy,side,side,18,'#fffefa',win.has(i)?theme:'#dfe5d9');
   if(a.done){x.save();x.globalAlpha=.35;rect(xx+3,yy+3,side-6,side-6,15,theme);x.restore()}
   else if(a.progress){x.save();x.beginPath();x.roundRect(xx+3,yy+3,side-6,side-6,15);x.clip();x.globalAlpha=.15;x.fillStyle=theme;x.fillRect(xx,yy+side*(1-pct(a.progress)/100),side,side*pct(a.progress)/100);x.restore()}
   if(!g){text('—',xx+side/2,yy+side/2,42,'#abb4a8');continue}
   x.font='600 30px Pretendard,"Malgun Gothic",sans-serif';const ls=[];let l='';
   for(const ch of g.title){if(x.measureText(l+ch).width>side-34&&l){ls.push(l);l=ch}else l+=ch}if(l)ls.push(l);
   const first=ls.slice(0,4);if(ls.length>4)first[3]=first[3].slice(0,-1)+'…';
   first.forEach((v,j)=>text(v,xx+side/2,yy+side/2+(j-(first.length-1)/2)*38-8,30));
   text(a.done?'✓ 완료':a.progress+'%',xx+side/2,yy+side-30,24,a.done?theme:'#758175');
 }
 text('기준일 '+today()+' · 온기',800,1743,27,'#758175');
 c.toBlob(blob=>blob?download(blob,'ongi-bingo-'+year+'.png'):notify('이미지를 저장할 수 없습니다.'),'image/png');
}
async function addPost(text,kind){
 if(isGroup())await Cloud.post(group.id,year,text,kind,board.name);else{
   (local.posts[year]||=[]).push({id:uid(),author:'local',name:board.name,text,kind,created:Date.now()});localSave();render();
 }
}
function showGroups(){
 if(!Cloud.configured){
   openModal('모임 연결','<div class="banner">아직 Firebase 정보가 설정되지 않았습니다.</div><p class="note">실제 팀원과 공유하려면 ZIP에 포함된 설치 안내에 따라 Firebase 웹 앱 설정을 연결해 주세요. 연결 전에는 개별 브라우저의 로컬 저장만 가능합니다.</p><button data-act="close">확인</button>');return;
 }
 if(!cloudReady){openModal('모임 연결','<p class="hint">'+esc(cloudError||'Firebase 연결을 확인하는 중입니다.')+'</p><button data-act="close">닫기</button>');return}
 if(!user){openModal('로그인 · 가입','<form id="auth-form" class="fields"><label class="field">이메일<input type="email" name="email" required autocomplete="email"></label><label class="field">비밀번호<input type="password" name="password" required minlength="6" autocomplete="current-password"></label><div class="form-row"><button class="primary" name="mode" value="login" type="submit">로그인</button><button name="mode" value="signup" type="submit">회원가입</button></div><button type="button" data-act="password-reset">비밀번호 재설정 메일 받기</button></form><button data-act="google">Google 계정으로 로그인</button><p class="hint">Firebase 콘솔에서 활성화된 로그인 방식만 사용할 수 있습니다.</p>');return}
 const invite=new URL(location.href).searchParams.get('invite')||'';
 openModal('모임 선택','<p class="hint">'+esc(user.email||'로그인됨')+'</p>'+(groups.length?'<div class="stack">'+groups.map(g=>'<button data-act="switch-group" data-id="'+esc(g.id)+'" class="'+(group?.id===g.id?'primary':'')+'">'+esc(g.name)+(group?.id===g.id?' · 접속 중':'')+'</button>').join('')+'</div>':'<p class="hint">참여한 모임이 아직 없어요.</p>')+'<div class="divider"></div><h3>새 모임 만들기</h3><form id="create-group-form" class="fields"><label class="field">모임 이름<input name="name" maxlength="60" required placeholder="우리의 2027 빙고"></label><label class="field">닉네임<input name="nick" maxlength="40" required value="'+esc(board.name)+'"></label><button type="submit" class="primary">모임 생성</button></form><div class="divider"></div><h3>초대 코드로 모임 참여</h3><form id="join-group-form" class="fields"><label class="field">초대 코드<input name="invite" required maxlength="40" value="'+esc(invite)+'" placeholder="32자리 초대 코드"></label><label class="field">닉네임<input name="nick" maxlength="40" required value="'+esc(board.name)+'"></label><button type="submit">모임 참여</button></form><div class="row">'+button('local-mode','로컬 빙고로 전환')+button('logout','로그아웃')+'</div>');
}
function groupManage(){
 if(!isGroup()){showGroups();return}
 const owner=group.owner===user.uid;
 openModal('모임 관리','<p class="hint">모임원만 빙고판과 피드를 열람할 수 있어요.</p><strong>'+esc(group.name)+'</strong><label class="field">초대 코드<div class="mono-code">'+esc(group.invite)+'</div></label><div class="row">'+button('copy-invite','초대 링크 복사')+(owner?button('rotate-invite','코드 재발급'):'')+'</div>'+(owner?'<form id="rename-group-form" class="fields"><label class="field">모임 이름 변경<input name="name" required maxlength="60" value="'+esc(group.name)+'"></label><button type="submit">이름 변경</button></form>':'')+'<div class="divider"></div><h3>모임원 '+members.length+'명</h3>'+members.map(m=>'<div class="between">'+avatar(m.name)+'<span class="grow">'+esc(m.name)+(m.id===group.owner?' · 모임장':'')+'</span>'+(owner&&m.id!==user.uid?'<button data-act="remove-member" data-id="'+esc(m.id)+'" class="danger small">내보내기</button>':'')+'</div>').join('')+(!owner?button('leave-group','모임 탈퇴','class="danger"'):''));
}
function unsubscribe(){if(unsub)unsub();unsub=null}
async function refreshGroups(){if(user)groups=await Cloud.groupList();else groups=[]}
async function switchGroup(gid,nick){
 await saveQueue.catch(()=>{});unsubscribe();await refreshGroups();
 const g=groups.find(x=>x.id===gid);if(!g)throw Error('모임을 찾을 수 없거나 접근 권한이 없습니다.');
 const own=await Cloud.getOwn(gid,year);
 group=g;members=[];boards=[];posts=[];comments=[];reactions=[];writeError='';selectedMember=null;
 hadOwn=!!own;board=own?sanitizeBoard(own):emptyBoard(year,nick||user.email?.split('@')[0]||'나');
 unsub=Cloud.subscribe(gid,year,(kind,data,pending)=>{
   if(group?.id!==gid)return;
   if(kind==='group'&&data){group=data;groups=groups.map(x=>x.id===gid?data:x)}
   else if(kind==='members')members=data;
   else if(kind==='boards')boards=data;
   else if(kind==='posts')posts=data;
   else if(kind==='comments')comments=data;
   else if(kind==='reactions')reactions=data;
   else if(kind==='own'&&data&&!pending&&!pendingWrites){board=sanitizeBoard(data);hadOwn=true}
   if(!['TEXTAREA','INPUT','SELECT'].includes(document.activeElement?.tagName))render();
 },e=>{console.error(e);cloudError=e.message;writeError='모임 연결 오류: '+e.message;render()});
 close();render();
 if(!hadOwn||board.updated.slice(0,10)!==today())save({quiet:true});
}
async function localMode(){await saveQueue.catch(()=>{});unsubscribe();group=null;board=getLocal(year);writeError='';selectedMember=null;close();render()}
async function changeYear(v){await saveQueue.catch(()=>{});year=Number(v);month=year===Number(today().slice(0,4))?Number(today().slice(5,7)):1;selectedMember=null;swap=-1;local.year=year;localSave();if(isGroup()){const gid=group.id,nick=board.name;await switchGroup(gid,nick)}else{board=getLocal(year);render()}}
async function onAuth(u){user=u;cloudReady=true;try{if(u){await refreshGroups();if(new URL(location.href).searchParams.has('invite')||modal.open)showGroups();else if(groups.length===1&&!group)await switchGroup(groups[0].id)}else if(group)await localMode();render()}catch(e){err(e)}}
function copyText(s){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(s).then(()=>notify('복사했어요.')).catch(()=>prompt('텍스트를 복사하세요.',s));else prompt('텍스트를 복사하세요.',s)}
function confirmClear(){if(confirm('현재 연도의 모든 목표와 기록을 삭제할까요? JSON 백업을 먼저 권장합니다.')){board.goals=Array(25).fill(null);board.reviews={};save()}}
function swapCells(i,j){if(i===j)return;[board.goals[i],board.goals[j]]=[board.goals[j],board.goals[i]];swap=-1;save({celebrate:false})}
async function handleAction(a,el){
 const id=el.dataset.id,i=Number(id),mine=(isGroup()?user.uid:'local');
 if(nav.some(n=>n[0]===a)){setView(a);return}
 switch(a){
 case 'close':close();break;
 case 'preview-celebration':celebrateBingo(1,1,true);break;
 case 'goal':goalModal(i);break;
 case 'edit-goal':goalForm(i);break;
 case 'shared-goal':sharedGoal(i);break;
 case 'add-goal':{const n=board.goals.indexOf(null);if(n>=0)goalForm(n);else notify('25칸을 모두 사용하고 있어요.');break}
 case 'delete-goal':if(confirm('목표와 모든 기록을 삭제할까요?')){board.goals[i]=null;close();save()}break;
 case 'delete-record':if(confirm('이 실천 기록을 삭제할까요?')){const g=board.goals[i];g.records=g.records.filter(r=>r.id!==el.dataset.record);save();goalModal(i)}break;
 case 'waive':{const g=board.goals[i],k=el.dataset.key;g.waived=g.waived.includes(k)?g.waived.filter(v=>v!==k):[...g.waived,k];save();goalModal(i);break}
 case 'swap':swap=swap===-1?-2:-1;render();if(swap===-2)notify('교환할 첫 번째 칸을 눌러 주세요.');break;
 case 'swap-to':if(swap===-2){swap=i;render()}else swapCells(swap,i);break;
 case 'member':if(id===mine){setView('bingo')}else{selectedMember=id;view='members';render();window.scrollTo(0,0)}break;
 case 'month':month=i;render();break;
 case 'year':await changeYear(i);break;
 case 'png':await document.fonts.ready;png();break;
 case 'export':download(new Blob([JSON.stringify(board,null,2)],{type:'application/json'}),'ongi-bingo-'+year+'.json');break;
 case 'import':{const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.onchange=async()=>{try{const b=sanitizeBoard(JSON.parse(await input.files[0].text()));if(!confirm(b.year+'년 빙고를 불러옵니다. 해당 연도 기존 데이터가 덮어쓰기됩니다. 계속할까요?'))return;if(b.year!==year)await changeYear(b.year);board=b;save({celebrate:false});notify('백업을 불러왔어요.')}catch(e){err(e)}};input.click();break}
 case 'clear':confirmClear();break;
 case 'start-real':if(confirm('예시 목표를 지우고 빈 빙고판으로 시작할까요?')){local.sample=false;board=emptyBoard(year,board.name);save();setView('bingo')}break;
 case 'sample':local.sample=!local.sample;localSave();render();break;
 case 'carry':{if(year===2100){notify('지원하는 연도 범위를 초과합니다.');break}const old=structuredClone(board),next=year+1,name=board.name;const current=isGroup()?await Cloud.getOwn(group.id,next):local.years[next];if(current?.goals?.some(Boolean)&&!confirm(next+'년 빙고에 목표가 있습니다. 덮어쓸까요?'))break;await changeYear(next);board=emptyBoard(next,name);board.theme=old.theme;board.pattern=old.pattern;board.goals=old.goals.map(g=>g&&!status(g,old.year,cutoff()).done?{...g,id:uid(),records:[],waived:[]}:null);save({celebrate:false});break}
 case 'groups':if(user)await refreshGroups();showGroups();break;
 case 'group-manage':groupManage();break;
 case 'switch-group':await switchGroup(id);break;
 case 'local-mode':await localMode();break;
 case 'logout':await localMode();await Cloud.logout();user=null;close();render();break;
 case 'google':await Cloud.googleLogin();break;
 case 'password-reset':{const e=modal.querySelector('[name=email]')?.value;if(!e)throw Error('이메일을 입력하세요.');await Cloud.resetPassword(e);notify('비밀번호 재설정 메일을 보냈어요.');break}
 case 'copy-invite':{const u=new URL(location.href);u.search='';u.searchParams.set('invite',group.invite);copyText(u.href);break}
 case 'rotate-invite':if(confirm('기존 초대 코드를 무효화할까요?')){await Cloud.rotateInvite(group.id,group.invite);await refreshGroups();group=groups.find(g=>g.id===group.id)||group;groupManage();notify('새 코드를 발급했어요.')}break;
 case 'remove-member':if(confirm('모임원을 내보낼까요? 기존 초대 코드는 별도로 재발급하는 것을 권장합니다.')){await Cloud.removeMember(group.id,id);groupManage()}break;
 case 'leave-group':if(confirm('이 모임에서 탈퇴할까요?')){await Cloud.leaveGroup(group.id);await localMode();await refreshGroups();notify('모임에서 탈퇴했습니다.')}break;
 case 'retry':save();break;
 case 'comments':openedComments.has(id)?openedComments.delete(id):openedComments.add(id);render();break;
 case 'react':{const active=getReactions().some(r=>r.postId===id&&r.author===mine);if(isGroup())await Cloud.react(group.id,year,id,active);else{local.reactions[year]=active?(local.reactions[year]||[]).filter(r=>!(r.postId===id&&r.author===mine)):[...(local.reactions[year]||[]),{postId:id,author:mine}];localSave();render()}break}
 case 'delete-post':if(confirm('게시글을 삭제할까요?')){if(isGroup())await Cloud.deletePost(group.id,year,id);else{local.posts[year]=(local.posts[year]||[]).filter(p=>p.id!==id);localSave();render()}}break;
 case 'delete-comment':if(confirm('댓글을 삭제할까요?')){if(isGroup())await Cloud.deleteComment(group.id,year,id);else{local.comments[year]=(local.comments[year]||[]).filter(c=>c.id!==id);localSave();render()}}break;
 }
}
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el)return;e.preventDefault();handleAction(el.dataset.act,el).catch(err)});
document.addEventListener('change',e=>{if(e.target.id==='year-select')changeYear(e.target.value).catch(err);if(e.target.id==='goal-type')updateGoalFields()});
document.addEventListener('dragstart',e=>{const t=e.target.closest('[data-drag]');if(t)e.dataTransfer.setData('text/plain',t.dataset.drag)});
document.addEventListener('dragover',e=>{if(e.target.closest('[data-drag]'))e.preventDefault()});
document.addEventListener('drop',e=>{const t=e.target.closest('[data-drag]');if(t){e.preventDefault();const i=Number(e.dataTransfer.getData('text/plain')),j=Number(t.dataset.drag);if(Number.isInteger(i)&&i>=0&&i<25)swapCells(i,j)}});
document.addEventListener('submit',async e=>{
 e.preventDefault();let f=e.target,fd=new FormData(f),v=k=>String(fd.get(k)||''),id=Number(f.dataset.id),submit=e.submitter;if(submit)submit.disabled=true;
 try{
  switch(f.id){
   case 'goal-form':{
    const old=board.goals[id],type=v('type'),g=old||newGoal(),target=type==='once'?1:Number(v('target'));
    if(!v('title').trim()||!Number.isFinite(target)||(type==='limit'?target<0:target<=0)||target>1e12)throw Error('목표 이름과 수량을 확인하세요.');
    const resetWaive=old&&(old.type!==type||old.period!==v('period'));
    board.goals[id]={...g,title:v('title').trim(),type,category:v('category'),target,unit:type==='once'?'회':v('unit').trim()||'회',period:v('period'),threshold:type==='limit'?100:clamp(Number(v('threshold'))||100,1,100),visibility:v('visibility'),description:v('description'),waived:resetWaive?[]:g.waived};
    close();save();break;
   }
   case 'record-form':{
    let g=board.goals[id],date=v('date'),amount=Number(v('amount')),old=stats(board,cutoff());
    if(!date||date<year+'-01-01'||date>year+'-12-31'||date>today()||!Number.isFinite(amount)||amount<=0)throw Error('실천 날짜와 수량을 확인하세요.');
    if(g.type==='once'&&g.records.length){notify('이미 완료 기록이 있어요. 수정하려면 기존 기록을 삭제하세요.');return}
    g.records.push({id:uid(),date,amount,note:v('note')});let now=stats(board,cutoff());save();goalModal(id);
    if(fd.has('share')&&g.visibility==='all'){const kind=!old.statuses[id].done&&now.statuses[id].done?'목표 달성':'실천 기록';await addPost(g.title+' · '+amount+g.unit+' 기록 ('+date+')',kind);if(now.bingo>old.bingo&&g.visibility==='all')await addPost('새로운 빙고가 완성되었어요!','빙고 완성')}
    break;
   }
   case 'review-form':{
    const wasSettled=!!board.reviews[month]?.settled;board.reviews[month]={note:v('note'),share:fd.has('share'),settled:fd.has('settled')};save();if(isGroup()&&!wasSettled&&fd.has('settled')&&fd.has('share'))await addPost(year+'년 '+month+'월 정산을 완료했어요.'+(v('note').trim()?'\n'+v('note').trim().slice(0,2800):''),'월별 정산');break;
   }
   case 'profile-form':{board.name=v('name').trim()||'나';board.intro=v('intro');board.theme=safeColor(v('theme'));board.pattern=v('pattern');save();break}
   case 'post-form':{if(!v('text').trim())return;await addPost(v('text').trim(),v('kind'));f.reset();notify('피드에 게시했어요.');break}
   case 'auth-form':{await Cloud.login(v('email'),v('password'),e.submitter?.value==='signup');notify('로그인되었습니다.');break}
   case 'create-group-form':{const gid=await Cloud.createGroup(v('name').trim(),v('nick').trim());await switchGroup(gid,v('nick').trim());notify('모임을 만들었어요.');break}
   case 'join-group-form':{const gid=await Cloud.joinGroup(v('invite'),v('nick').trim());await switchGroup(gid,v('nick').trim());let u=new URL(location.href);u.searchParams.delete('invite');history.replaceState(null,'',u);notify('모임에 참여했어요.');break}
   case 'rename-group-form':{await Cloud.renameGroup(group.id,v('name'));notify('모임 이름을 변경했어요.');close();break}
   default:if(f.dataset.comment){if(!v('text').trim())return;const p=f.dataset.comment;if(isGroup())await Cloud.comment(group.id,year,p,v('text').trim(),board.name);else{(local.comments[year]||=[]).push({id:uid(),postId:p,author:'local',name:board.name,text:v('text').trim(),created:Date.now()});localSave();render()}f.reset()}
  }
 }catch(e){err(e)}finally{if(submit)submit.disabled=false}
});
render();
let lastCelebrationDate=today();
function checkCelebrationDate(){const t=today();if(t!==lastCelebrationDate&&!document.hidden){lastCelebrationDate=t;if(!modal.open)render();else trackBingoCelebration()}}
document.addEventListener('visibilitychange',checkCelebrationDate);setInterval(checkCelebrationDate,60000);
if(Cloud.configured)Cloud.init(onAuth).catch(e=>{cloudError=e.message;err(e)});
