/* Transcript search for brojamesbell.com/messages.html. Uses vendored MiniSearch (MIT). */
(function(root){
'use strict';
var NUMS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
var ORDN={first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10,eleventh:11,twelfth:12,thirteenth:13,fourteenth:14,fifteenth:15,sixteenth:16,seventeenth:17,eighteenth:18,nineteenth:19,twentieth:20,thirtieth:30};
function w2n(s){
  s=String(s).toLowerCase().trim();
  if(/^\d+$/.test(s))return parseInt(s,10);
  var m=s.match(/^(\d+)(?:st|nd|rd|th)$/);if(m)return parseInt(m[1],10);
  var t=0,ws=s.replace(/-/g,' ').split(/\s+/),ok=false;
  for(var i=0;i<ws.length;i++){var w=ws[i];
    if(NUMS[w]){t+=NUMS[w];ok=true}else if(ORDN[w]){t+=ORDN[w];ok=true}else if(w==='hundred'){t=(t||1)*100;ok=true}else if(w!=='and'&&w!=='a')return null;}
  return ok?t:null;
}
function stem(t){t=t.replace(/'/g,'');if(t.length>3&&t.charAt(t.length-1)==='s'&&t.charAt(t.length-2)!=='s')t=t.slice(0,-1);return t;}
function words(s){return s.toLowerCase().match(/[a-z0-9']+/g)||[];}
function processTerm(t){t=stem(t);return(t.length<2&&!/\d/.test(t))?null:t;}
function normText(s){return ' '+s.toLowerCase().replace(/'/g,'').replace(/[^a-z0-9]+/g,' ').trim()+' ';}
function lev(a,b,max){
  if(Math.abs(a.length-b.length)>max)return max+1;
  var prev=[],cur=[],i,j;for(j=0;j<=b.length;j++)prev[j]=j;
  for(i=1;i<=a.length;i++){cur[0]=i;var best=cur[0];
    for(j=1;j<=b.length;j++){cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a.charAt(i-1)===b.charAt(j-1)?0:1));if(cur[j]<best)best=cur[j];}
    if(best>max)return max+1;var tmp=prev;prev=cur;cur=tmp;}
  return prev[b.length];
}
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

function Engine(data,MiniSearch){
  this.d=data;this.MS=MiniSearch;this.nt=new Array(data.c.length);this.ms=null;
}
Engine.prototype.build=function(onProgress){
  var self=this,d=this.d,MS=this.MS;
  this.ms=new MS({fields:['t'],idField:'id',storeFields:[],tokenize:function(s){return words(s)},processTerm:processTerm,searchOptions:{}});
  var n=d.c.length,i=0,step=2500;
  return new Promise(function(res){
    (function next(){
      var end=Math.min(n,i+step),docs=[];
      for(;i<end;i++){docs.push({id:i,t:d.c[i][2]});}
      self.ms.addAll(docs);
      if(onProgress)onProgress(i/n);
      if(i<n)setTimeout(next,0);else res();
    })();
  });
};
Engine.prototype.near=function(text,terms,fz){
  var ws=words(text).map(processTerm),n=terms.length,pos=[],i,j,win=6+3*n;
  var lastT=n-1,P=[];
  for(i=0;i<ws.length;i++){var w=ws[i];if(!w)continue;
    for(j=0;j<n;j++){var q=terms[j];
      if(w===q||(j===lastT&&q.length>=3&&w.indexOf(q)===0)||(fz[q]&&lev(w,q,Math.round(q.length*0.2)||1)<=(Math.round(q.length*0.2)||1)))P.push([i,j]);}}
  var cnt={},have=0,l=0;
  for(var r=0;r<P.length;r++){
    if(!cnt[P[r][1]]){cnt[P[r][1]]=0;have++}cnt[P[r][1]]++;
    while(P[r][0]-P[l][0]>win){cnt[P[l][1]]--;if(!cnt[P[l][1]])have--;l++;}
    if(have===n)return true;}
  return false;
};
Engine.prototype.text=function(i){return this.nt[i]||(this.nt[i]=normText(this.d.c[i][2]));};
Engine.prototype.parseRef=function(q){
  var s=q.toLowerCase().replace(/[.]/g,' ').replace(/\s+/g,' ').trim();
  if(!s||/"/.test(s))return null;
  var m=s.match(/^(?:(?:(first|second|third|1st|2nd|3rd|iii|ii|i)\s+|([123])\s*))?([a-z]+(?: of [a-z]+)?)\s*(?:(?:chapter|ch)\s*)?([a-z0-9 -]+?)(?:\s*(?::|,|\bverses?\b|\bvs\b|\bv\b)\s*(\d{1,3}|[a-z -]+?))?(?:\s*-\s*\d+)?$/);
  if(!m)return null;
  var pre={first:'1','1st':'1',second:'2','2nd':'2',third:'3','3rd':'3',i:'1',ii:'2',iii:'3'}[m[1]]||m[2]||'';
  var name=m[3],key=this.d.b[(pre?pre+' ':'')+name]||(pre?null:this.d.b[name]);
  if(!key)return null;
  var ch=w2n(m[4]);if(!ch||ch>176)return null;
  var vs=m[5]?w2n(m[5]):null;
  return{key:key,ch:ch,v:vs,label:this.d.bn[key]+' '+ch+(vs?':'+vs:'')};
};
Engine.prototype.searchRef=function(ref){
  var r=this.d.r,out=[],seen={},i,a;
  if(ref.v){a=r[ref.key+' '+ref.ch+':'+ref.v]||[];for(i=0;i<a.length;i++){seen[a[i]]=1;out.push({ci:a[i],score:10});}}
  a=r[ref.key+' '+ref.ch]||[];
  for(i=0;i<a.length;i++)if(!seen[a[i]])out.push({ci:a[i],score:ref.v?1:5});
  return out;
};
Engine.prototype.search=function(q){
  q=q.trim();
  var out={kind:'none',hits:[],terms:[],phrases:[],fuzzy:{},ref:null};
  if(q.replace(/["\s]/g,'').length<2)return out;
  var ref=this.parseRef(q);
  if(ref){var rh=this.searchRef(ref);if(rh.length){out.kind='ref';out.ref=ref;out.hits=rh;out.verseHits=rh.filter(function(h){return h.score>=10;}).length;return out;}}
  var phrases=[],rest=q.replace(/"([^"]+)"/g,function(_,p){phrases.push(p);return ' ';}).replace(/"/g,' ');
  var terms=words(rest).map(processTerm).filter(Boolean),nt=this.nt,i;
  var ph=phrases.map(function(p){return normText(p);}).filter(function(p){return p.trim().length>1;});
  out.phrases=ph.map(function(p){return p.trim();});
  var cand=null;
  if(terms.length){
    var ms=this.ms,exactSearch=function(t){return ms.search(t,{prefix:false,fuzzy:false}).length>0;};
    var lastIdx=terms.length-1,hasQuote=ph.length>0;
    var opts=function(fz){return{combineWith:'AND',prefix:function(t,ix,all){return ix===lastIdx&&t.length>=3&&!fz;},fuzzy:function(t){return fz&&fz[t]?0.2:false;}};};
    var res=ms.search(terms.join(' '),opts(null));
    if(!res.length){
      var fz={},any=false;
      terms.forEach(function(t){if(t.length>=4&&!exactSearch(t)){fz[t]=1;any=true;}});
      if(any){res=ms.search(terms.join(' '),opts(fz));out.fuzzy=fz;}
    }
    out.terms=terms;
    cand=res.map(function(r){return{ci:r.id,score:r.score};});
  }
  var hits;
  if(ph.length){
    var src=cand?cand.map(function(c){return c.ci;}):null,self=this;
    var all=src||(function(){var a=[];for(var k=0;k<self.d.c.length;k++)a.push(k);return a;})();
    var sc=cand?{}:null;if(cand)cand.forEach(function(c){sc[c.ci]=c.score;});
    hits=[];
    for(i=0;i<all.length;i++){var ci=all[i],tx=this.text(ci),ok=true;
      for(var p=0;p<ph.length;p++)if(tx.indexOf(ph[p])<0){ok=false;break;}
      if(ok)hits.push({ci:ci,score:(sc?sc[ci]:0)+10});}
  }else{
    hits=cand||[];
    if(terms.length>1){
      var self2=this,fzm=out.fuzzy,lastT=terms.length-1;
      hits=hits.filter(function(h){return self2.near(self2.d.c[h.ci][2],terms,fzm);});
    }
    if(terms.length>1){var joined=' '+terms.join(' ')+' ';
      hits.forEach(function(h){var tx=' '+words(this.d.c[h.ci][2]).map(processTerm).filter(Boolean).join(' ')+' ';if(tx.indexOf(joined)>=0)h.score*=1.8;},this);}
  }
  out.hits=hits;out.kind=hits.length?(ph.length?'phrase':'terms'):'none';
  return out;
};
// group chunk hits by message, choose up to 3 distinct snippets
Engine.prototype.group=function(res,maxSnips){
  maxSnips=maxSnips||3;var by={},d=this.d;
  res.hits.forEach(function(h){var c=d.c[h.ci],m=by[c[0]]||(by[c[0]]={mi:c[0],score:0,list:[]});m.list.push({ci:h.ci,t:c[1],score:h.score});});
  var out=[];
  Object.keys(by).forEach(function(k){
    var m=by[k];m.list.sort(function(a,b){return b.score-a.score;});
    var pick=[];
    m.list.forEach(function(x){if(pick.length>=maxSnips)return;if(pick.every(function(p){return Math.abs(p.t-x.t)>=25;}))pick.push(x);});
    m.total=m.list.length;m.score=m.list[0].score+Math.min(m.list.length,10)*0.05*m.list[0].score;
    pick.sort(function(a,b){return a.t-b.t;});m.snips=pick;delete m.list;out.push(m);
  });
  out.sort(function(a,b){return b.score-a.score;});
  return out;
};
Engine.prototype.highlight=function(text,res){
  var parts=[],re=/[A-Za-z0-9']+/g,m,last=0,toks=[];
  while((m=re.exec(text)))toks.push({s:m.index,e:m.index+m[0].length,p:processTerm(m[0].toLowerCase())});
  var mark=new Array(toks.length),i,j;
  if(res.kind==='ref'){
    var bk=res.ref.key,names=Object.keys(this.d.b).filter(function(a){return this.d.b[a]===bk&&a.length>2;},this);
    var nm=names.map(function(a){return a.replace(/^[123] /,'');}).filter(function(a,ix,ar){return ar.indexOf(a)===ix;});
    if(bk==='ps')nm.push('psalms');
    for(i=0;i<toks.length;i++){var lw=text.slice(toks[i].s,toks[i].e).toLowerCase();
      if(nm.indexOf(lw)>=0){mark[i]=1;var k=0;for(j=i+1;j<toks.length&&k<4;j++,k++){var t=text.slice(toks[j].s,toks[j].e).toLowerCase();
        if(/^\d+(st|nd|rd|th)?$/.test(t)||NUMS[t]||ORDN[t]){mark[j]=1;}else if(t==='chapter'||t==='verse'||t==='and'||t==='in'||t==='the'){continue;}else break;}}}
  }else{
    var tm=res.terms||[],fz=res.fuzzy||{},last_=tm.length-1;
    var pw=[];(res.phrases||[]).forEach(function(p){pw=pw.concat(p.split(' ').map(processTerm).filter(Boolean));});
    for(i=0;i<toks.length;i++){var p=toks[i].p;if(!p)continue;
      if(pw.indexOf(p)>=0){mark[i]=1;continue;}
      for(j=0;j<tm.length;j++){var q=tm[j];
        if(p===q||(j===last_&&q.length>=3&&p.indexOf(q)===0)||(fz[q]&&lev(p,q,Math.round(q.length*0.2)||1)<=(Math.round(q.length*0.2)||1))){mark[i]=1;break;}}}
  }
  var firstTok=-1;for(i=0;i<mark.length;i++)if(mark[i]){firstTok=i;break;}
  this.lastFrac=(firstTok>=0&&toks.length)?toks[firstTok].s/Math.max(1,text.length):0;
  var html='';last=0;
  for(i=0;i<toks.length;i++){if(!mark[i])continue;var s=toks[i].s,e=toks[i].e;
    while(i+1<toks.length&&mark[i+1]&&/^[\s,.:;'-]{0,3}$/.test(text.slice(e,toks[i+1].s))){e=toks[i+1].e;i++;}
    html+=esc(text.slice(last,s))+'<mark>'+esc(text.slice(s,e))+'</mark>';last=e;}
  return html+esc(text.slice(last));
};
var api={Engine:Engine,w2n:w2n,stem:stem,processTerm:processTerm,normText:normText};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JBSearch=api;
})(typeof window!=='undefined'?window:globalThis);
