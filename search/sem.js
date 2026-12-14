/* Meaning-based ("semantic") passage search for messages.html.
   Loads transformers.js, the quantized model and the passage vectors from this
   site only, and only when first asked. Data: search/sem/ (see tools/build_semantic.mjs). */
(function(){
  var base=new URL('search/sem/',document.baseURI).href;
  function Sem(){this.ready=false;this.P=null;this.q8=null;this.sc=null;this.fe=null;this.cache={};}
  Sem.prototype.load=function(){
    var self=this;if(this._p)return this._p;
    var t0=performance.now();
    var meta=fetch(base+'passages.json').then(function(r){if(!r.ok)throw new Error('passages '+r.status);return r.json();});
    var vec=fetch(base+'vectors.bin').then(function(r){if(!r.ok)throw new Error('vectors '+r.status);return r.arrayBuffer();});
    var model=import(base+'transformers.bundle.mjs').then(function(T){
      var env=T.env;env.allowRemoteModels=false;env.allowLocalModels=true;env.localModelPath=new URL('models/',base).pathname; // a path, not a full URL: with a full URL v4 skips the tokenizer files
      env.useBrowserCache=true;
      env.backends.onnx.wasm.wasmPaths=base+'ort/';env.backends.onnx.wasm.numThreads=1;
      env.backends.onnx.wasm.proxy=true; // run ONNX Runtime in a worker so typing never stalls
      return meta.then(function(P){return T.pipeline('feature-extraction',P.model,{dtype:P.dtype||'q8',device:'wasm'});});
    });
    this._p=Promise.all([meta,vec,model]).then(function(a){
      var P=a[0],buf=a[1];self.P=P;self.fe=a[2];
      self.q8=new Int8Array(buf,0,P.n*P.dim);self.sc=new Float32Array(buf,P.n*P.dim,P.n);
      self.ready=true;self.loadMs=Math.round(performance.now()-t0);return self;
    });
    return this._p;
  };
  // returns [{i, score, mi, start, dur, c0, c1}] best first
  Sem.prototype.search=function(query,k){
    var self=this,key=query.toLowerCase().trim();
    if(this.cache[key])return Promise.resolve(this.cache[key]);
    var t0=performance.now();
    var fe=this.fe;
    return fe(query,{pooling:'mean',normalize:true}).then(function(o){
      var v=o.data,P=self.P,d=P.dim,n=P.n,q8=self.q8,sc=self.sc,s=new Float32Array(n);
      for(var i=0;i<n;i++){var acc=0,off=i*d;for(var j=0;j<d;j++)acc+=q8[off+j]*v[j];s[i]=acc*sc[i];}
      var idx=[];for(i=0;i<n;i++)idx.push(i);
      idx.sort(function(a,b){return s[b]-s[a];});
      var out=idx.slice(0,k||60).map(function(i){var p=P.p[i];return {i:i,score:s[i],mi:p[0],start:p[1],dur:p[2],c0:p[3],c1:p[4]};});
      out.ms=Math.round(performance.now()-t0);self.cache[key]=out;return out;
    },function(e){self.cache[key]=[];self.error=e;throw e;});
  };
  window.JBSem={Sem:Sem};
})();
