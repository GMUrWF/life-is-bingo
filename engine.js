export const lines=[...Array.from({length:5},(_,r)=>Array.from({length:5},(_,c)=>r*5+c)),...Array.from({length:5},(_,c)=>Array.from({length:5},(_,r)=>r*5+c)),[0,6,12,18,24],[4,8,12,16,20]];
export const cats=['생활','독서','공부','건강','취미','재정','여행','관계','기타'];
export const periods={'day':'매일','week':'매주','fortnight':'2주마다','month':'매월','quarter':'3개월마다'};
export const types={repeat:'반복형',count:'누적형',once:'완료형',limit:'제한형'};
export const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const dateString=d=>d.toISOString().slice(0,10);
const date=s=>new Date(s+'T00:00:00Z');
const dayAdd=(d,n)=>new Date(d.getTime()+n*86400000);
export const monthEnd=(year,m)=>dateString(new Date(Date.UTC(year,m,0)));
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const emptyBoard=(year,name='나')=>({version:1,year,name,theme:'#6c947b',pattern:'dots',goals:Array(25).fill(null),reviews:{},intro:'',updated:''});
export function newGoal(title='',type='count'){return {id:uid(),title,type,category:'생활',target:1,unit:'회',period:'month',threshold:100,visibility:'all',description:'',records:[],waived:[]}}
export function periodList(g,y){
  if(!['repeat','limit'].includes(g.type))return [];
  const end=date(y+'-12-31'),start=date(y+'-01-01'), out=[];
  if(g.period==='month'||g.period==='quarter'||(g.type==='limit'&&g.period==='year')){
    let step=g.period==='year'?12:g.period==='quarter'?3:1;
    for(let m=0;m<12;m+=step){
      const a=new Date(Date.UTC(y,m,1)),b=new Date(Date.UTC(y,m+step,0));
      out.push({key:dateString(a),start:dateString(a),end:dateString(b)});
    }
  }else{
    const step={day:1,week:7,fortnight:14}[g.period]||7;
    for(let a=start;a<=end;a=dayAdd(a,step)){
      let b=dayAdd(a,step-1);
      // Only complete intervals are required: 52 weeks or 26 fortnights in a year.
      if(b>end){if(g.type==='limit')b=end;else break;}
      out.push({key:dateString(a),start:dateString(a),end:dateString(b)});
    }
  }
  return out;
}
export function sumRecords(g,a,b){return (g.records||[]).filter(r=>r.date>=a&&r.date<=b).reduce((n,r)=>n+Number(r.amount||0),0)}
export function periodStats(g,y,cutoff=y+'-12-31'){
  const closedThrough=g.type==='limit'&&cutoff===today()?dateString(dayAdd(date(cutoff),-1)):cutoff;
  return periodList(g,y).map(p=>{
    const waived=g.type==='repeat'&&(g.waived||[]).includes(p.key),closed=p.end<=closedThrough,amount=sumRecords(g,p.start,p.end<cutoff?p.end:cutoff);
    return {...p,waived,closed,amount,hit:g.type==='limit'?closed&&amount<=g.target:amount>=g.target};
  });
}
export function status(g,y,cutoff=today()){
  if(!g)return {done:false,progress:0,value:0,total:0,pace:null};
  cutoff=clampDate(cutoff,y);
  if(g.type==='repeat'||g.type==='limit'){
    const ps=periodStats(g,y,cutoff).filter(p=>!p.waived), hits=ps.filter(p=>p.closed&&p.hit).length, closed=ps.filter(p=>p.closed).length;
    const needed=g.type==='limit'?ps.length:Math.ceil(ps.length*g.threshold/100),progress=needed?Math.min(hits>=needed?100:99,Math.round(100*hits/needed)):0;
    return {done:needed>0&&hits>=needed,progress,value:hits,total:ps.length,needed,pace:closed?Math.round(hits/closed*100):null,closed};
  }
  const value=sumRecords(g,y+'-01-01',cutoff),total=g.type==='once'?1:g.target;
  return {done:value>=total,progress:Math.round(value/total*100),value,total,pace:null};
}
export function clampDate(s,y){return s<y+'-01-01'?'0000-01-01':s>y+'-12-31'?y+'-12-31':s}
export function stats(board,cutoff=today()){
  const statuses=board.goals.map(g=>status(g,board.year,cutoff)),done=statuses.filter(s=>s.done).length;
  const winning=lines.filter(l=>l.every(n=>statuses[n].done));
  return {statuses,done,winning,bingo:winning.length,rate:Math.round(done/25*100),set:board.goals.filter(Boolean).length};
}
export function newWinningLines(previous,current){
  const seen=new Set((previous||[]).map(line=>line.join(',')));
  return (current||[]).filter(line=>!seen.has(line.join(',')));
}
export function monthStats(board,m,cutoff=monthEnd(board.year,m)){
  const y=board.year,end=monthEnd(y,m),start=y+'-'+String(m).padStart(2,'0')+'-01',actualEnd=end<cutoff?end:cutoff;
  const before=dateString(dayAdd(date(start),-1));
  let repeatTotal=0,repeatHit=0;
  const rows=board.goals.map((g,i)=>{
    if(!g)return null;
    const a=status(g,y,before),b=status(g,y,actualEnd);
    const ps=['repeat','limit'].includes(g.type)?periodStats(g,y,actualEnd).filter(p=>p.end>=start&&p.closed&&!p.waived):[];
    const hit=ps.filter(p=>p.hit).length;
    repeatTotal+=ps.length;repeatHit+=hit;
    return {i,g,status:b,newly:!a.done&&b.done,amount:sumRecords(g,start,actualEnd),periodCount:ps.length,periodHit:hit};
  }).filter(Boolean);
  return {rows,repeatTotal,repeatHit,rate:repeatTotal?Math.round(repeatHit/repeatTotal*100):null,newly:rows.filter(r=>r.newly).length,completed:stats(board,actualEnd).done,review:board.reviews[String(m)]||null};
}
export function publicBoard(board){
  const goals=board.goals.map(g=>{if(!g||g.visibility==='private')return null;const st=status(g,board.year);return g.visibility==='progress'?{title:'비공개 목표',category:'',type:'',done:st.done,progress:st.progress}:{title:g.title,category:g.category,type:g.type,done:st.done,progress:st.progress}});
  const winning=lines.filter(l=>l.every(i=>goals[i]?.done));
  const safe={...board,goals:board.goals.map(g=>g&&g.visibility!=='private'?g:null)};
  const monthly=Array.from({length:12},(_,i)=>{const m=monthStats(safe,i+1,today());return {rate:m.rate,newly:m.newly,completed:m.completed,settled:!!m.review?.settled,note:m.review?.share?m.review.note:''}});
  return {name:board.name,theme:board.theme,pattern:board.pattern,intro:board.intro,year:board.year,goals,done:goals.filter(g=>g?.done).length,bingo:winning.length,winning,monthly,updated:board.updated||''};
}
export function sanitizeBoard(b){
  if(!b||!Number.isInteger(b.year)||b.year<2000||b.year>2100||!Array.isArray(b.goals)||b.goals.length!==25)throw Error('빙고 백업 형식이 올바르지 않습니다.');
  const clean=emptyBoard(b.year,String(b.name||'나').slice(0,40));
  clean.theme=/^#[0-9a-f]{6}$/i.test(b.theme)?b.theme:clean.theme;clean.pattern=['dots','grid','plain'].includes(b.pattern)?b.pattern:clean.pattern;clean.intro=String(b.intro||'').slice(0,200);
  clean.goals=b.goals.map(g=>{
    if(!g)return null;
    if(!Object.hasOwn(types,g.type))throw Error('목표 유형이 올바르지 않습니다.');
    const target=Number(g.target);
    if(!Number.isFinite(target)||(g.type==='limit'?target<0:target<=0)||target>1e12)throw Error('목표 횟수가 올바르지 않습니다.');
    return {...newGoal(String(g.title||'목표').slice(0,80),g.type),id:String(g.id||uid()),category:cats.includes(g.category)?g.category:'기타',target,unit:String(g.unit||'회').slice(0,12),period:Object.hasOwn(periods,g.period)||(g.type==='limit'&&g.period==='year')?g.period:'month',threshold:clamp(Number(g.threshold)||100,1,100),visibility:['all','progress','private'].includes(g.visibility)?g.visibility:'all',description:String(g.description||'').slice(0,1000),records:(Array.isArray(g.records)?g.records:[]).filter(r=>typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date>=b.year+'-01-01'&&r.date<=b.year+'-12-31'&&Number.isFinite(Number(r.amount))&&Number(r.amount)>0).map(r=>({id:String(r.id||uid()),date:r.date,amount:Number(r.amount),note:String(r.note||'').slice(0,1000)})),waived:(Array.isArray(g.waived)?g.waived:[]).filter(x=>typeof x==='string')};
  });
  for(let m=1;m<=12;m++){let r=b.reviews?.[m];if(r)clean.reviews[m]={note:String(r.note||'').slice(0,3000),settled:!!r.settled,share:!!r.share}}
  clean.updated=String(b.updated||'');return clean;
}
export function demoBoard(y){
  const b=emptyBoard(y,'나');b.intro='작은 목표를 하나씩 채워가는 중.';
  const items=[['책 20권 읽기','count',20,'권','독서'],['2주에 1번 글쓰기','repeat',1,'편','취미','fortnight'],['자격증 공부 100시간','count',100,'시간','공부'],['전시회 3회','count',3,'회','취미'],['매월 저축하기','repeat',1,'회','재정','month'],['일기 50편 쓰기','count',50,'편','생활'],['영화 12편 보기','count',12,'편','취미'],['새로운 취미 도전','once',1,'회','취미'],['여행 2회','count',2,'회','여행'],['주 2회 운동','repeat',2,'회','건강','week'],['책장 정리','once',1,'회','생활'],['매월 문화생활','repeat',1,'회','취미','month'],['나에게 선물','once',1,'회','생활'],['홈페이지 꾸미기','once',1,'회','취미'],['공부 기록 30회','count',30,'회','공부'],['독서 100시간','count',100,'시간','독서'],['건강검진 받기','once',1,'회','건강'],['새로운 요리 5개','count',5,'개','생활'],['친구와 여행','once',1,'회','관계'],['충동구매 월 3회 이하','limit',3,'회','재정','month'],['작품 5개 완성','count',5,'개','취미'],['공연 관람','once',1,'회','취미'],['물건 30개 비우기','count',30,'개','생활'],['생활 습관 기록','repeat',1,'회','생활','week'],['연말 회고','once',1,'회','생활']];
  b.goals=items.map(([title,type,target,unit,category,period],i)=>({...newGoal(title,type),target,unit,category,period:period||'month',threshold:type==='repeat'?80:100}));
  return b;
}
