process.env.PORT=18099; process.env.DATA_FILE='/tmp/claude-0/test_ratings.json';
try{require('fs').unlinkSync(process.env.DATA_FILE)}catch(e){}
const {server,E}=require('./server.js'); server.listen(18099);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function cli(tok,stand,kind){return new Promise(res=>{const ws=new WebSocket('ws://localhost:18099');const c={ws,msgs:[],tok};ws.onopen=()=>{ws.send(JSON.stringify({t:'queue',kind,name:'P'+tok.slice(-2),stand,token:tok}));res(c)};ws.onmessage=e=>{const d=JSON.parse(e.data);c.msgs.push(d);if(d.t==='match'){c.match=d}};c.send=o=>ws.send(JSON.stringify(o));c.last=t=>[...c.msgs].reverse().find(m=>m.t===t)})}
let ok=0,bad=0;const T=(n,c)=>{if(c)ok++;else{bad++;console.log('FAIL',n)}};
(async()=>{
  const a=await cli('tokenAAAA1','omen','ranked'), b=await cli('tokenBBBB2','steel_comet','ranked'); await sleep(300);
  T('match both',a.match&&b.match&&a.match.you!==b.match.you);
  a.send({t:'ready'});b.send({t:'ready'});await sleep(200);
  const W=a.match.you===0?a:b, B=a.match.you===0?b:a;
  // illegal: black moves first
  B.send({t:'act',k:'move',f:E.nameSq('e7'),to:E.nameSq('e5')});await sleep(100);
  T('not your turn ignored',!W.msgs.some(m=>m.t==='act'));
  // illegal move by white
  W.send({t:'act',k:'move',f:E.nameSq('e2'),to:E.nameSq('e5')});await sleep(100);
  T('illegal => error',!!W.last('error'));
  const mv=(c,f,t)=>{c.send({t:'act',k:'move',f:E.nameSq(f),to:E.nameSq(t)})};
  mv(W,'f2','f3');await sleep(60);mv(B,'e7','e5');await sleep(60);mv(W,'g2','g4');await sleep(60);mv(B,'d8','h4');await sleep(200);
  const ov=W.last('over');T('mate detected',ov&&ov.winner===B.match.you&&ov.reason==='мат'||ov&&ov.winner===B.match.you);
  console.log(ov);
  T('elo +8/-8',ov.ratings[B.match.you]===208&&ov.ratings[W.match.you]===192);
  // ability: must be own stand and charged => rejected when not ready
  const c=await cli('tokenCCCC3','chronos','casual'), d=await cli('tokenDDDD4','nova_fuse','casual');await sleep(300);
  c.send({t:'ready'});d.send({t:'ready'});await sleep(100);
  const Wc=c.match.you===0?c:d;
  Wc.send({t:'act',k:'abil',stand:Wc===c?'chronos':'nova_fuse',opt:{sq:27}});await sleep(100);
  T('uncharged ability rejected',!!Wc.last('error'));
  Wc.send({t:'resign'});await sleep(100);
  const o2=c.last('over');T('resign',o2&&o2.winner===(1-Wc.match.you));T('casual no elo',o2.delta[0]===0&&o2.delta[1]===0);
  // decline path
  const e=await cli('tokenEEEE5','omen','ranked'), f=await cli('tokenFFFF6','omen','ranked');await sleep(300);
  e.send({t:'ready'});f.send({t:'decline'});await sleep(200);
  T('decline cancels ready peer',e.last('over')&&e.last('over').reason==='cancelled');
  // self-pair prevented
  const g1=await cli('tokenGGGG7','omen','casual'), g2=await cli('tokenGGGG7','omen','casual');await sleep(300);
  T('no self match',!g1.match&&!g2.match);
  const st=await (await fetch('http://localhost:18099/stats')).json();console.log(st);
  // bad token
  console.log('ok',ok,'bad',bad);process.exit(0);
})();
