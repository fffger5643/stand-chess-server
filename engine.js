/* ===== Движок: шахматы + правила способностей стендов ===== */
const E = (() => {
'use strict';
const P=1,N=2,B=3,R=4,Q=5,K=6;
const col=p=>p>8?1:0, typ=p=>p&7, mk=(c,t)=>c*8+t;
const DR=[-1,1,0,0,-1,-1,1,1], DF=[0,0,-1,1,-1,1,-1,1];
const RAYS=[],KN=[],KG=[];
for(let s=0;s<64;s++){
  const r=s>>3,f=s&7; RAYS[s]=[];
  for(let d=0;d<8;d++){const a=[];let rr=r+DR[d],ff=f+DF[d];while(rr>=0&&rr<8&&ff>=0&&ff<8){a.push(rr*8+ff);rr+=DR[d];ff+=DF[d];}RAYS[s].push(a);}
  KG[s]=[];for(let d=0;d<8;d++){const rr=r+DR[d],ff=f+DF[d];if(rr>=0&&rr<8&&ff>=0&&ff<8)KG[s].push(rr*8+ff);}
  KN[s]=[];for(const [a,c] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){const rr=r+a,ff=f+c;if(rr>=0&&rr<8&&ff>=0&&ff<8)KN[s].push(rr*8+ff);}
}
const FILES='abcdefgh';
const sqName=s=>FILES[s&7]+(8-(s>>3));
const nameSq=n=>(8-(+n[1]))*8+FILES.indexOf(n[0]);
const cheb=(a,b)=>Math.max(Math.abs((a>>3)-(b>>3)),Math.abs((a&7)-(b&7)));
const CR=[{k:[63,61],q:[56,59]},{k:[7,5],q:[0,3]}];
const VAL=[0,100,320,330,500,900,0];
const MATE=100000;
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function emptyPos(){return {b:new Int8Array(64),turn:0,castle:0,ep:-1,half:0,full:1,frozen:new Int8Array(64),fkind:new Int8Array(64),seq:null,lost:[[],[]],ban:null,charge:[0,0],used:false,last:null,rewind:null,rewind2:null,force:null,omenFx:[0,0],mine:null,boom:null,noMate:false,lastUsed:false};}
function clone(p){return {b:p.b.slice(),turn:p.turn,castle:p.castle,ep:p.ep,half:p.half,full:p.full,frozen:p.frozen.slice(),fkind:p.fkind.slice(),seq:p.seq,lost:[p.lost[0].slice(),p.lost[1].slice()],ban:p.ban,charge:[p.charge[0],p.charge[1]],used:p.used,last:p.last,rewind:p.rewind,rewind2:p.rewind2,force:p.force,omenFx:[p.omenFx[0],p.omenFx[1]],mine:p.mine,boom:p.boom,noMate:p.noMate,lastUsed:p.lastUsed};}
function snap(p){const c=clone(p);c.rewind=null;c.rewind2=null;c.seq=null;return c;}
function fromFEN(fen){
  const p=emptyPos(),[pl,tr,ca,ep,hm,fm]=fen.split(' ');
  const map={p:1,n:2,b:3,r:4,q:5,k:6};
  pl.split('/').forEach((row,r)=>{let f=0;for(const ch of row){if(/\d/.test(ch))f+=+ch;else{const lo=ch.toLowerCase();p.b[r*8+f]=mk(ch===lo?1:0,map[lo]);f++;}}});
  p.turn=tr==='b'?1:0;
  p.castle=(ca.includes('K')?1:0)|(ca.includes('Q')?2:0)|(ca.includes('k')?4:0)|(ca.includes('q')?8:0);
  p.ep=ep&&ep!=='-'?nameSq(ep):-1;p.half=+hm||0;p.full=+fm||1;return p;
}
function toFEN(p){
  const L=' pnbrqk';let s='';
  for(let r=0;r<8;r++){let e=0;for(let f=0;f<8;f++){const v=p.b[r*8+f];if(!v)e++;else{if(e){s+=e;e=0;}const ch=L[typ(v)];s+=col(v)?ch:ch.toUpperCase();}}if(e)s+=e;if(r<7)s+='/';}
  let c='';const b=p.b;
  if((p.castle&1)&&b[60]===mk(0,K)&&b[63]===mk(0,R))c+='K';
  if((p.castle&2)&&b[60]===mk(0,K)&&b[56]===mk(0,R))c+='Q';
  if((p.castle&4)&&b[4]===mk(1,K)&&b[7]===mk(1,R))c+='k';
  if((p.castle&8)&&b[4]===mk(1,K)&&b[0]===mk(1,R))c+='q';
  let ep='-';
  if(p.ep>=0){const me=p.turn,r=p.ep>>3,f=p.ep&7,pr=me===0?r+1:r-1;
    if(pr>=0&&pr<8&&((f>0&&b[pr*8+f-1]===mk(me,P))||(f<7&&b[pr*8+f+1]===mk(me,P))))ep=sqName(p.ep);}
  return `${s} ${p.turn?'b':'w'} ${c||'-'} ${ep} ${p.half} ${p.full}`;
}
function findKing(b,c){const k=mk(c,K);for(let i=0;i<64;i++)if(b[i]===k)return i;return -1;}

function attacked(b,sq,by){
  const r=sq>>3,f=sq&7,pr=by===0?r+1:r-1;
  if(pr>=0&&pr<8){const pc=mk(by,P);if(f>0&&b[pr*8+f-1]===pc)return true;if(f<7&&b[pr*8+f+1]===pc)return true;}
  const kn=mk(by,N);for(const s of KN[sq])if(b[s]===kn)return true;
  const kg=mk(by,K);for(const s of KG[sq])if(b[s]===kg)return true;
  for(let d=0;d<8;d++){const ray=RAYS[sq][d];for(let i=0;i<ray.length;i++){const p=b[ray[i]];if(p){if(col(p)===by){const t=typ(p);if(t===Q||(d<4?t===R:t===B))return true;}break;}}}
  return false;
}
function inCheck(pos,c){c=c===undefined?pos.turn:c;const k=findKing(pos.b,c);return k>=0&&attacked(pos.b,k,1-c);}

function genPseudo(pos,capsOnly){
  const b=pos.b,me=pos.turn,out=[],s=pos.seq,opp=1-me;
  const push=(f,t,extra)=>{const cp=b[t];out.push(Object.assign({f,t,pr:0,cap:cp,ep:false,castle:null},extra));};
  for(let sq=0;sq<64;sq++){
    const p=b[sq];if(!p||col(p)!==me)continue;
    if(pos.frozen[sq]>0)continue;
    let t=typ(p);
    if(s){if(s.only==='king'&&t!==K)continue;if(s.only==='sq'&&sq!==s.sq)continue;if(s.override&&sq===s.sq)t=s.override;}
    const r=sq>>3,f=sq&7;
    if(t===P){
      const dr=me===0?-1:1,start=me===0?6:1,last=me===0?0:7,r1=r+dr;
      if(r1<0||r1>7)continue;
      const addP=(to,cp)=>{ if((to>>3)===last){for(const pr of [Q,R,B,N])out.push({f:sq,t:to,pr,cap:cp,ep:false,castle:null});} else if(!capsOnly)out.push({f:sq,t:to,pr:0,cap:cp,ep:false,castle:null}); else if(cp)out.push({f:sq,t:to,pr:0,cap:cp,ep:false,castle:null});};
      const fw=r1*8+f;
      if(!b[fw]){addP(fw,0);if(r===start&&!b[fw+dr*8]&&!capsOnly)out.push({f:sq,t:fw+dr*8,pr:0,cap:0,ep:false,castle:null,dbl:true});
        else if(r===start&&!b[fw+dr*8]&&capsOnly){}}
      for(const df of [-1,1]){const ff=f+df;if(ff<0||ff>7)continue;const to=r1*8+ff,tp=b[to];
        if(tp&&col(tp)===opp&&typ(tp)!==K)addP(to,tp);
        else if(!tp&&pos.ep===to&&b[r*8+ff]===mk(opp,P))out.push({f:sq,t:to,pr:0,cap:mk(opp,P),ep:true,castle:null});}
    } else if(t===N){
      for(const to of KN[sq]){const tp=b[to];if(tp&&(col(tp)===me||typ(tp)===K))continue;if(capsOnly&&!tp)continue;push(sq,to);}
    } else if(t===K){
      for(const to of KG[sq]){const tp=b[to];if(tp&&(col(tp)===me||typ(tp)===K))continue;if(capsOnly&&!tp)continue;push(sq,to);}
      if(!capsOnly&&!(s&&s.override)){
        const home=me===0?60:4;
        if(sq===home&&!attacked(b,home,opp)){
          const ks=me===0?1:4,qs=me===0?2:8;
          if((pos.castle&ks)&&b[home+3]===mk(me,R)&&!b[home+1]&&!b[home+2]&&!attacked(b,home+1,opp)&&!attacked(b,home+2,opp))out.push({f:sq,t:home+2,pr:0,cap:0,ep:false,castle:'k'});
          if((pos.castle&qs)&&b[home-4]===mk(me,R)&&!b[home-1]&&!b[home-2]&&!b[home-3]&&!attacked(b,home-1,opp)&&!attacked(b,home-2,opp))out.push({f:sq,t:home-2,pr:0,cap:0,ep:false,castle:'q'});
        }
      }
    } else {
      const d0=t===B?4:0,d1=t===R?4:8;
      for(let d=d0;d<d1;d++){const ray=RAYS[sq][d];for(let i=0;i<ray.length;i++){const to=ray[i],tp=b[to];
        if(tp){if(col(tp)===opp&&typ(tp)!==K&&!(s&&s.noQ&&sq===s.sq&&typ(tp)===Q))push(sq,to);break;}
        if(!capsOnly)push(sq,to);}}
    }
  }
  return out;
}
function legalMoves(pos,capsOnly,raw){
  let ps=genPseudo(pos,capsOnly);
  const b=pos.b,me=pos.turn,opp=1-me,res=[];
  const ksq0=findKing(b,me),ban=pos.ban&&pos.ban.side===me?pos.ban:null;
  for(const mv of ps){
    if(ban&&ban.f===mv.f&&ban.t===mv.t)continue;
    const f=mv.f,t=mv.t,pf=b[f],pt=b[t];let epSq=-1,epP=0,rf=-1,rt=-1,rpf=0,rpt=0;
    b[t]=mv.pr?mk(me,mv.pr):pf;b[f]=0;
    if(mv.ep){epSq=(f>>3)*8+(t&7);epP=b[epSq];b[epSq]=0;}
    if(mv.castle){const c=CR[me][mv.castle];rf=c[0];rt=c[1];rpf=b[rf];rpt=b[rt];b[rt]=rpf;b[rf]=0;}
    const ks=typ(pf)===K&&!(pos.seq&&pos.seq.override&&pos.seq.sq===f)?t:ksq0;
    const bad=ks>=0&&attacked(b,ks,opp);
    b[f]=pf;b[t]=pt;if(epSq>=0)b[epSq]=epP;if(rf>=0){b[rf]=rpf;b[rt]=rpt;}
    if(!bad)res.push(mv);
  }
  let out=res;
  if(pos.force&&pos.force.side===me&&!capsOnly){const fs=pos.force.sq,fp=b[fs];if(fp&&col(fp)===me){const fm=res.filter(m=>m.f===fs);if(fm.length)out=fm;}}
  /* способность и ход не могут вместе поставить мат (если все ходы матовые, ограничение снимается) */
  if(pos.noMate&&!raw&&!capsOnly&&out.length>1){const f=out.filter(m=>!givesMate(pos,m));if(f.length)return f;}
  return out;
}
function givesMate(pos,mv){
  const n=applyMove(pos,mv);if(n.turn===pos.turn||!inCheck(n))return false;
  return legalMoves(n,false,true).length===0;
}
function detonate(n){
  const m=n.mine,me=m.side,opp=1-me,rem=[],codes=[],r=m.sq>>3,f=m.sq&7;
  for(let dr=-2;dr<=2;dr++)for(let df=-2;df<=2;df++){
    const inside=Math.abs(dr)<=1&&Math.abs(df)<=1;
    if(!inside)continue;const rr=r+dr,ff=f+df;if(rr<0||rr>7||ff<0||ff>7)continue;
    const s=rr*8+ff,p=n.b[s];if(p&&typ(p)!==K){rem.push(s);codes.push(p);removePiece(n,s);}   /* взрыв задевает и свои, и чужие фигуры (кроме королей) */
  }
  n.boom={sq:m.sq,removed:rem,codes,side:me};n.mine=null;
}
function finishTurn(n,side){
  n.boom=null;n.lastUsed=n.used;n.noMate=false;
  n.seq=null;n.used=false;n.turn=1-side;
  if(n.omenFx[side]>0){n.omenFx=[n.omenFx[0],n.omenFx[1]];n.omenFx[side]--;if(n.omenFx[side]===0)n.charge[side]=1;}
  else n.charge[side]=Math.min(8,n.charge[side]+1);
  if(n.mine&&n.mine.side!==side)detonate(n);
  if(n.force&&n.force.side===side){n.force=n.force.left>1?{side:n.force.side,sq:n.force.sq,left:n.force.left-1}:null;}
  for(let i=0;i<64;i++)if(n.frozen[i]>0&&n.b[i]&&col(n.b[i])===side)n.frozen[i]--;
  if(n.ban&&n.ban.side===side)n.ban=null;
  if(side===1)n.full++;
}
function applyMove(pos,mv){
  const n=clone(pos),me=pos.turn,b=n.b,pc=b[mv.f],t=typ(pc);
  b[mv.f]=0;
  if(mv.cap){n.lost[col(mv.cap)].push(typ(mv.cap));}
  if(mv.ep){const es=(mv.f>>3)*8+(mv.t&7);b[es]=0;n.frozen[es]=0;if(n.force&&n.force.sq===es)n.force=null;}   // снятая на проходе пешка уносит с собой заморозку
  b[mv.t]=mv.pr?mk(me,mv.pr):pc;
  n.frozen[mv.f]=0;n.frozen[mv.t]=0;
  if(mv.castle){const c=CR[me][mv.castle];b[c[1]]=b[c[0]];b[c[0]]=0;}
  if(t===K)n.castle&=me===0?~3:~12;
  for(const s of [mv.f,mv.t]){if(s===63)n.castle&=~1;if(s===56)n.castle&=~2;if(s===7)n.castle&=~4;if(s===0)n.castle&=~8;}
  n.ep=mv.dbl?(mv.f+mv.t)>>1:-1;
  n.half=(t===P||mv.cap)?0:n.half+1;
  n.last={side:me,f:mv.f,t:mv.t};
  if(n.force){if(n.force.side===me&&mv.f===n.force.sq)n.force={side:n.force.side,sq:mv.t,left:n.force.left};else if(n.force.side!==me&&mv.t===n.force.sq)n.force=null;}
  let ends=true;
  if(pos.seq){
    const s=Object.assign({},pos.seq);s.done++;s.left--;if(s.only==='sq')s.sq=mv.t;
    const chk=attacked(b,findKing(b,1-me),me);
    ends=s.left<=0||(s.stopCap&&!!mv.cap)||(s.stopChk&&chk);
    n.seq=ends?null:s;
  }
  if(ends)finishTurn(n,me);else n.ep=-1;
  return n;
}
function endSeq(pos){const n=clone(pos);finishTurn(n,pos.turn);return n;}
function insufficient(pos){
  let minors=0;for(let i=0;i<64;i++){const p=pos.b[i];if(!p)continue;const t=typ(p);if(t===P||t===R||t===Q)return false;if(t===N||t===B)minors++;}
  return minors<=1;
}
function status(pos){
  if(pos.seq&&pos.seq.done>0)return {over:false};
  const mv=legalMoves(pos,false,true);
  if(mv.length){if(insufficient(pos))return {over:true,draw:'недостаточно материала'};if(pos.half>=100)return {over:true,draw:'правило 50 ходов'};return {over:false};}
  if(inCheck(pos)){
    return {over:true,winner:1-pos.turn,reason:'мат'};
  }
  return {over:true,draw:'пат'};
}
function attackersOf(b,sq,by){
  const out=[],r=sq>>3,f=sq&7,pr=by===0?r+1:r-1;
  if(pr>=0&&pr<8){const pc=mk(by,P);if(f>0&&b[pr*8+f-1]===pc)out.push(pr*8+f-1);if(f<7&&b[pr*8+f+1]===pc)out.push(pr*8+f+1);}
  const kn=mk(by,N);for(const s of KN[sq])if(b[s]===kn)out.push(s);
  for(let d=0;d<8;d++){for(const s of RAYS[sq][d]){const p=b[s];if(p){if(col(p)===by){const t=typ(p);if(t===Q||(d<4?t===R:t===B))out.push(s);}break;}}}
  return out;
}
function passTurn(pos){const n=clone(pos);finishTurn(n,pos.turn);return n;}
/* псевдолегальные ходы стороны (для премувов): без проверки шаха */
function pseudo(pos,side){const c=clone(pos);c.turn=side;c.seq=null;c.ep=-1;c.frozen=new Int8Array(64);return genPseudo(c);}
/* ---- нотация ---- */
function san(pos,mv){
  const p=pos.b[mv.f],t=typ(p);let s='';
  if(mv.castle)s=mv.castle==='k'?'O-O':'O-O-O';
  else{
    const cap=!!mv.cap;
    if(t===P){if(cap)s+=FILES[mv.f&7]+'x';s+=sqName(mv.t);if(mv.pr)s+='='+' PNBRQK'[mv.pr];}
    else{
      s+=' PNBRQK'[t];
      const others=legalMoves(pos).filter(m=>m.t===mv.t&&m.f!==mv.f&&typ(pos.b[m.f])===t);
      if(others.length){if(!others.some(m=>(m.f&7)===(mv.f&7)))s+=FILES[mv.f&7];else if(!others.some(m=>(m.f>>3)===(mv.f>>3)))s+=8-(mv.f>>3);else s+=sqName(mv.f);}
      if(cap)s+='x';s+=sqName(mv.t);
    }
  }
  const n=applyMove(pos,mv);
  if(attacked(n.b,findKing(n.b,1-pos.turn),pos.turn)){const st=n.turn!==pos.turn?status(n):{over:false};s+=st.over&&st.winner===pos.turn?'#':'+';}
  return s;
}
const uci=mv=>sqName(mv.f)+sqName(mv.t)+(mv.pr?' pnbrqk'[mv.pr]:'');
function fromUci(pos,str){return legalMoves(pos).find(m=>uci(m)===str)||null;}

/* ---- оценка и поиск (запасной бот и оценка способностей) ---- */
let SIMPLE=false;
function evaluate(pos){
  let s=0,npw=0,npb=0,kw=-1,kb=-1;const b=pos.b;
  for(let sq=0;sq<64;sq++){
    const p=b[sq];if(!p)continue;const c=col(p),t=typ(p),r=sq>>3,f=sq&7;let v=VAL[t];
    const rr=c===0?7-r:r;
    if(SIMPLE){}
    else if(t===P)v+=rr*rr*2+((f>=2&&f<=5)?rr*3:0);
    else if(t===N||t===B)v+=14-(Math.abs(f-3.5)+Math.abs(r-3.5))*4;
    else if(t===K){if(c===0)kw=sq;else kb=sq;}
    if(t!==P&&t!==K){if(c===0)npw+=VAL[t];else npb+=VAL[t];}
    if(pos.frozen[sq]>0)v*=0.6;
    s+=c===0?v:-v;
  }
  const cd=k=>Math.abs((k>>3)-3.5)+Math.abs((k&7)-3.5);
  if(kw>=0&&kb>=0){
    const kd=Math.abs((kw>>3)-(kb>>3))+Math.abs((kw&7)-(kb&7));
    if(npb===0&&npw>=300)s+=cd(kb)*14-kd*5;
    if(npw===0&&npb>=300)s-=cd(kw)*14-kd*5;
  }
  return pos.turn===0?s:-s;
}
let NODES=0,BUDGET=1e9;
function orderScore(mv,pos){let s=0;if(mv.cap)s+=10*VAL[typ(mv.cap)]-VAL[typ(pos.b[mv.f])]+1000;if(mv.pr)s+=800;return s;}
function qsearch(pos,alpha,beta,qd){
  NODES++;
  const stand=evaluate(pos);if(qd<=0||NODES>BUDGET)return stand;
  if(stand>=beta)return stand;if(stand>alpha)alpha=stand;
  const mv=legalMoves(pos,true).sort((a,b)=>orderScore(b,pos)-orderScore(a,pos));
  for(const m of mv){const c=applyMove(pos,m);const sc=c.turn===pos.turn?qsearch(c,alpha,beta,qd-1):-qsearch(c,-beta,-alpha,qd-1);
    if(sc>=beta)return sc;if(sc>alpha)alpha=sc;}
  return alpha;
}
function search(pos,depth,alpha,beta,ply){
  NODES++;
  let mv=legalMoves(pos);
  if(!mv.length){
    if(pos.seq&&pos.seq.done>0)return -search(endSeq(pos),depth,-beta,-alpha,ply+1);
    return inCheck(pos)?-MATE+ply:0;
  }
  if(depth<=0){if(!pos.seq)return qsearch(pos,alpha,beta,3);return evaluate(pos);}
  if(NODES>BUDGET)return evaluate(pos);
  mv.sort((a,b)=>orderScore(b,pos)-orderScore(a,pos));
  if(pos.seq&&mv.length>10)mv=mv.slice(0,10);
  let best=-Infinity;
  for(const m of mv){
    const c=applyMove(pos,m),same=c.turn===pos.turn;
    const sc=same?search(c,depth,alpha,beta,ply+1):-search(c,depth-1,-beta,-alpha,ply+1);
    if(sc>best)best=sc;if(sc>alpha)alpha=sc;if(alpha>=beta)break;
  }
  return best;
}
function rootScores(pos,depth,budget){
  NODES=0;BUDGET=budget||1e9;
  const mv=legalMoves(pos);const out=[];
  mv.sort((a,b)=>orderScore(b,pos)-orderScore(a,pos));
  for(const m of mv){const c=applyMove(pos,m),same=c.turn===pos.turn;
    out.push({mv:m,score:same?search(c,depth,-Infinity,Infinity,1):-search(c,depth-1,-Infinity,Infinity,1)});}
  return out;
}
function evalPos(pos,depth,budget){NODES=0;BUDGET=budget;return search(pos,depth,-Infinity,Infinity,0);}
/* уровни 1–8: глубина 1…4, без позиционных таблиц на 1–2, доля случайных ходов у слабых */
const LV={depth:[1,1,2,2,2,3,3,3,4,4,4,4],noise:[340,260,190,140,100,65,40,22,10,4,0,0],budget:[3000,5000,9000,15000,22000,32000,45000,60000,80000,95000,110000,130000],random:[.50,.38,.25,.15,.08,.04,0,0,0,0,0,0],simple:[true,true,true,false,false,false,false,false,false,false,false,false]};
function engineMove(pos,level){
  const L=Math.max(1,Math.min(12,level))-1;
  const lm=legalMoves(pos);if(!lm.length)return null;
  if(!pos.seq&&Math.random()<LV.random[L])return lm[(Math.random()*lm.length)|0];
  SIMPLE=LV.simple[L];
  let sc;try{sc=rootScores(pos,LV.depth[L],LV.budget[L]);}finally{SIMPLE=false;}
  if(!sc.length)return null;
  let best=null,bs=-Infinity;
  for(const x of sc){const v=x.score+(Math.random()+Math.random()+Math.random()-1.5)*LV.noise[L]*1.4;if(v>bs){bs=v;best=x.mv;}}
  return best;
}

/* ---- способности ---- */
function removePiece(n,sq){const p=n.b[sq];if(!p)return;n.lost[col(p)].push(typ(p));n.b[sq]=0;n.frozen[sq]=0;if(n.force&&n.force.sq===sq)n.force=null;}
function hasMoves(pos){return legalMoves(pos,false,true).length>0;}
function withSeq(pos,me,seq){const n=clone(pos);n.seq=Object.assign({done:0},seq);n.used=true;n.noMate=true;n.charge[me]=0;return n;}
function plain(pos,me,free){const n=clone(pos);n.used=true;n.noMate=!free;n.charge[me]=0;return n;}
function seqOK(pos,me,seq){return hasMoves(withSeq(pos,me,seq));}
function enemyCanMove(n,me){const t=clone(n);t.turn=1-me;t.seq=null;t.ep=-1;t.ban=null;t.force=null;t.noMate=false;return legalMoves(t,false,true).length>0;}
function tuskTargets(pos,me){
  const k=findKing(pos.b,me),set=new Set();
  for(let d=0;d<8;d++)for(const s of RAYS[k][d]){const p=pos.b[s];if(p&&col(p)!==me&&typ(p)!==K&&typ(p)!==Q&&!pos.frozen[s])set.add(s);}
  for(let s=0;s<64;s++){const p=pos.b[s];if(p&&col(p)!==me&&typ(p)!==K&&typ(p)!==Q&&!pos.frozen[s]&&cheb(s,k)<=2)set.add(s);}
  return [...set];
}
function zoneOf(c,rad){const out=[],r=c>>3,f=c&7;for(let dr=-rad;dr<=rad;dr++)for(let df=-rad;df<=rad;df++){const rr=r+dr,ff=f+df;if(rr>=0&&rr<8&&ff>=0&&ff<8)out.push(rr*8+ff);}return out;}
/* Стенды (внутренние id): chronos, astral_striker, omen, verdant_genesis, zero_rewind, nova_fuse, seraph_gate, vortex_bind, rift_step, steel_comet */
/* кого вернёт VERDANT GENESIS: последняя потерянная фигура, кроме ферзя и ладьи (пешка / конь / слон) */
function reviveType(pos,me){const l=pos.lost[me];for(let i=l.length-1;i>=0;i--){const t=l[i];if(t===P||t===N||t===B)return t;}return 0;}
const A={
  /* CHRONOS: купол стазиса 3×3 с центром в ЛЮБОЙ клетке доски. Замораживает только ВРАЖЕСКИЕ фигуры в зоне (не королей) на 1 ход:
     они оттаивают после ближайшего хода соперника. Свои фигуры не затрагиваются. Ход не тратится. */
  chronos:{
    options(pos,me){
      const out=[];
      for(let c=0;c<64;c++){
        let enemy=false;
        for(const s of zoneOf(c,1)){const p=pos.b[s];if(p&&typ(p)!==K&&col(p)!==me){enemy=true;break;}}
        if(!enemy)continue;
        const n=clone(pos);for(const s of zoneOf(c,1)){const p=n.b[s];if(p&&typ(p)!==K&&col(p)!==me)n.frozen[s]=1;}
        if(!hasMoves(n)||!enemyCanMove(n,me))continue;
        out.push({sq:c,enemy:true});
      }
      return out;},
    apply(pos,me,o){
      const n=plain(pos,me),k=findKing(n.b,me),fz=[],codes=[];
      for(const s of zoneOf(o.sq,1)){const p=n.b[s];if(p&&typ(p)!==K&&col(p)!==me){n.frozen[s]=1;n.fkind[s]=1;fz.push(s);codes.push(p);}}
      return {pos:n,ev:{kind:'chronos',sq:o.sq,king:k,zone:zoneOf(o.sq,1),frozen:fz,codes}};}
  },
  /* ASTRAL STRIKER: нормальный — вражеская пешка в радиусе 3 от короля */
  astral_striker:{
    options(pos,me){const k=findKing(pos.b,me),out=[];for(let s=0;s<64;s++){const p=pos.b[s];if(!p||col(p)===me)continue;const t=typ(p);if(t===K)continue;if(t!==P&&t!==N&&t!==B)continue;if(cheb(s,k)<=2)out.push({sq:s});}
      return out;},
    apply(pos,me,o){
      const n=plain(pos,me),k=findKing(n.b,me);const removed=[o.sq];
      for(const s of removed)removePiece(n,s);
      return {pos:n,ev:{kind:'astral_striker',sq:removed[0],king:k,removed,codes:removed.map(q=>pos.b[q])}};}
  },
  /* OMEN: подсказка сильнейшего хода (считает приложение). Ход не тратится. */
  omen:{
    options(pos,me){return hasMoves(pos)?[{}]:[];},
    apply(pos,me){const n=plain(pos,me,true);n.omenFx[me]=3;return {pos:n,ev:{kind:'omen',king:findKing(pos.b,me),hint:true}};}
  },
  /* VERDANT GENESIS: воскресить потерянную пешку или лёгкую фигуру рядом с королём  */
  verdant_genesis:{
    options(pos,me){
      const k=findKing(pos.b,me),out=[],rad=1;
      const have=reviveType(pos,me)?[reviveType(pos,me)]:[];
      for(const t of have)for(let s=0;s<64;s++){if(pos.b[s]||s===k||cheb(s,k)>rad)continue;if(t===P&&((s>>3)===0||(s>>3)===7))continue;
        const n=clone(pos);n.b[s]=mk(me,t);if(!hasMoves(n))continue;out.push({t,sq:s});}
      return out;},
    apply(pos,me,o){const n=plain(pos,me);n.b[o.sq]=mk(me,o.t);const i=n.lost[me].indexOf(o.t);if(i>=0)n.lost[me].splice(i,1);return {pos:n,ev:{kind:'verdant_genesis',sq:o.sq,king:findKing(n.b,me),t:o.t,pc:mk(me,o.t)}};}
  },
  /* ZERO REWIND: отменяет последний ход врага; враг не может его повторить. Нельзя откатывать ход, где врагом использована способность. */
  zero_rewind:{
    options(pos,me){return pos.rewind&&pos.rewind.turn===1-me&&pos.last&&pos.last.side===1-me&&!pos.lastUsed?[{}]:[];},
    apply(pos,me){
      const opp=1-me;let base=pos.rewind;
      const n=clone(base);
      n.turn=me;n.ep=-1;n.seq=null;n.rewind=null;n.rewind2=null;n.used=true;n.noMate=true;n.lastUsed=false;
      n.charge=[pos.charge[0],pos.charge[1]];n.charge[me]=0;
      n.ban={side:opp,f:pos.last.f,t:pos.last.t};
      n.omenFx=[pos.omenFx[0],pos.omenFx[1]];n.force=pos.force;n.mine=base.mine;n.boom=null;
      n.last=null;
      return {pos:n,ev:{kind:'zero_rewind',from:pos.last.t,to:pos.last.f,pc:n.b[pos.last.f],king:findKing(n.b,me)}};
    }
  },
  /* NOVA FUSE: мина в радиусе 3 от короля; взрыв в конце следующего хода врага */
  nova_fuse:{
    options(pos,me){const k=findKing(pos.b,me),out=[];for(let s=0;s<64;s++)if(cheb(s,k)<=3&&s!==k)out.push({sq:s});return out;},
    apply(pos,me,o){const n=plain(pos,me);n.mine={side:me,sq:o.sq};return {pos:n,ev:{kind:'nova_fuse',sq:o.sq,king:findKing(n.b,me)}};}
  },
  /* SERAPH GATE: король и своя фигура меняются местами (не ферзь, в радиусе 4 */
  seraph_gate:{
    options(pos,me){
      const k=findKing(pos.b,me),out=[],opp=1-me;
      for(let s=0;s<64;s++){const p=pos.b[s];if(!p||col(p)!==me||typ(p)===K||s===k)continue;
        if(typ(p)===Q||cheb(s,k)>4)continue;
        if(typ(p)===P&&((k>>3)===0||(k>>3)===7))continue;
        const b2=pos.b.slice();b2[k]=p;b2[s]=mk(me,K);if(attacked(b2,s,opp))continue;
        const n=clone(pos);n.b=b2;if(!hasMoves(n))continue;out.push({sq:s});}
      return out;},
    apply(pos,me,o){const n=plain(pos,me),k=findKing(n.b,me),p=n.b[o.sq];n.b[k]=p;n.b[o.sq]=mk(me,K);n.frozen[k]=0;n.frozen[o.sq]=0;n.castle&=me===0?~3:~12;n.ep=-1;
      return {pos:n,ev:{kind:'seraph_gate',from:k,to:o.sq,king:o.sq,pcFrom:mk(me,K),pcTo:p}};}
  },
  /* VORTEX BIND: заморозка вражеской фигуры (не король, не ферзь) на 2 хода врага */
  vortex_bind:{
    options(pos,me){
      return tuskTargets(pos,me).map(sq=>({sq}));},
    apply(pos,me,o){
      const n=plain(pos,me);
      n.frozen[o.sq]=2;n.fkind[o.sq]=2;
      return {pos:n,ev:{kind:'vortex_bind',sq:o.sq,targets:[o.sq],king:findKing(n.b,me)}};}
  },
  /* RIFT STEP: король прыгает по линии до 4 клеток сквозь фигуры (без взятий) */
  rift_step:{
    options(pos,me){
      const k=findKing(pos.b,me),out=[];
      const test=(s,cap)=>{const q=pos.b[s];if(q&&!(cap&&col(q)!==me&&typ(q)===P))return;const b2=pos.b.slice();b2[k]=0;b2[s]=mk(me,K);if(attacked(b2,s,1-me))return;const n=clone(pos);n.b=b2;if(q)n.b[s]=mk(me,K);if(!hasMoves(n))return;out.push({sq:s});};
      for(let d=0;d<8;d++){const ray=RAYS[k][d];for(let i=0;i<Math.min(4,ray.length);i++)test(ray[i],false);}
      return out;},
    apply(pos,me,o){
      const n=plain(pos,me),k=findKing(n.b,me);let cap=-1;
      if(n.b[o.sq]){cap=o.sq;removePiece(n,o.sq);}
      n.b[k]=0;n.b[o.sq]=mk(me,K);n.castle&=me===0?~3:~12;n.ep=-1;
      return {pos:n,ev:{kind:'rift_step',from:k,to:o.sq,king:o.sq,cap,pc:mk(me,K)}};
    }
  },
  /* STEEL COMET: конь/слон/ладья делает один ход как ферзь (но не берёт ферзя) */
  steel_comet:{
    options(pos,me){
      const out=[];for(let s=0;s<64;s++){const p=pos.b[s];if(!p||col(p)!==me)continue;const t=typ(p);if(t!==N&&t!==B)continue;
        if(seqOK(pos,me,{kind:'comet',left:1,only:'sq',sq:s,override:Q,noQ:true,stopCap:false,stopChk:false}))out.push({sq:s});}
      return out;},
    apply(pos,me,o){return {pos:withSeq(pos,me,{kind:'comet',left:1,only:'sq',sq:o.sq,override:Q,noQ:true,stopCap:false,stopChk:false}),ev:{kind:'steel_comet',sq:o.sq,king:findKing(pos.b,me)}};}
  }
};
const NEED={chronos:6,astral_striker:5,omen:6,verdant_genesis:6,zero_rewind:7,nova_fuse:7,seraph_gate:6,vortex_bind:5,rift_step:5,steel_comet:7};
function need(stand){return NEED[stand]||5;}
function ready(pos,me,n){return pos.turn===me&&!pos.used&&!pos.seq&&pos.charge[me]>=(n||5);}
function abilityOptions(pos,stand){
  const me=pos.turn;if(!A[stand]||!ready(pos,me,need(stand)))return [];
  return A[stand].options(pos,me);
}
function applyAbility(pos,stand,opt){const r=A[stand].apply(pos,pos.turn,opt||{});return r;}

/* ---- решение бота о способности ---- */
function mineValue(pos,me,sq){let v=0;for(const s of zoneOf(sq,1)){const dr=Math.abs((s>>3)-(sq>>3)),df=Math.abs((s&7)-(sq&7));const p=pos.b[s];if(p&&typ(p)!==K)v+=(col(p)!==me?1:-1.15)*VAL[typ(p)];}return v;}
function botAbility(pos,stand,level){
  const opts=abilityOptions(pos,stand);if(!opts.length)return null;
  const L=Math.max(1,Math.min(12,level)),AB=[.15,.25,.35,.45,.55,.65,.75,.85,.90,.95,1,1][L-1];
  /* уровни 1–3: случайный момент и случайная цель (вероятность по таблице), дальше — осознанно с вероятностью AB */
  if(L<=3)return Math.random()<AB?{opt:opts[(Math.random()*opts.length)|0],gain:0,random:true}:null;
  const me=pos.turn;
  /* NOVA FUSE: мина отложена, оцениваем зону по ценности врагов (враг успеет часть увести) */
  if(stand==='nova_fuse'){
    let best=null,bv=-1;for(const o of opts){const v=mineValue(pos,me,o.sq);if(v>bv){bv=v;best=o;}}
    const need_=L>=6?250:150;
    return best&&bv>=need_&&Math.random()<AB?{opt:best,gain:bv}:null;
  }
  const d=L>=5?2:1,bud=3500+L*900;
  const base=evalPos(pos,d,bud);
  let best=null,bs=-Infinity;
  let cand=opts;
  if(stand==='chronos'){   /* выгодный квадрат 3×3: заморозить как можно больше ценных вражеских фигур */
    const h=o=>{let v=0;for(const s of zoneOf(o.sq,1)){const p=pos.b[s];if(p&&typ(p)!==K&&col(p)!==me)v+=VAL[typ(p)];}return v;};
    cand=opts.map(o=>({o,h:h(o)+Math.random()*8})).sort((a,b)=>b.h-a.h).slice(0,12).map(x=>x.o);
  }else if(opts.length>14)cand=opts.slice().sort(()=>Math.random()-0.5).slice(0,14);
  for(const o of cand){
    const r=applyAbility(pos,stand,o);const n=r.pos;
    let sc;
    if(!legalMoves(n).length&&!(n.seq&&n.seq.done>0)){sc=inCheck(n)?-MATE:0;}
    else sc=n.turn===pos.turn?evalPos(n,d,bud):-evalPos(n,d,bud);
    if(sc>bs){bs=sc;best=o;}
  }
  if(best===null)return null;
  const gain=bs-base;
  /* уровни 6–8: применяют только при реальной тактической выгоде (≥ ~пешка и больше) */
  const need_=L===4?20:L===5?60:L===6?100:L===7?130:150;
  const chaotic=L<=5&&Math.random()<(0.06+0.02*(8-L));
  if((gain>=need_&&Math.random()<AB)||(chaotic&&gain>-60&&bs>-MATE/2))return {opt:best,gain};
  return null;
}

return {P,N,B,R,Q,K,col,typ,mk,sqName,nameSq,cheb,RAYS,KG,KN,VAL,START,emptyPos,clone,snap,fromFEN,toFEN,findKing,attacked,inCheck,
  legalMoves,applyMove,endSeq,status,passTurn,san,uci,fromUci,evaluate,rootScores,engineMove,evalPos,abilityOptions,applyAbility,botAbility,ready,need,NEED,MATE,LV,pseudo,zoneOf,reviveType};
})();
if(typeof module!=='undefined')module.exports=E;
