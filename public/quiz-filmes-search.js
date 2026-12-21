export function normalize(value) {
  return String(value||"").normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
}
function distance(a,b) {
  // Damerau-Levenshtein (allow a nearby transposed pair of letters).
  const d=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
  for(let i=0;i<=a.length;i++)d[i][0]=i;
  for(let j=0;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}
export function createSearch(catalog) {
  const entries=catalog.map(f=>({f,terms:[...new Set([f.title,...(f.aliases||[]),f.title+" "+f.year].map(normalize).filter(Boolean))]}));
  function evaluate(raw) {
    const q=normalize(raw);
    if(!q)return [];
    return entries.map(({f,terms})=>{
      let best=0, exact=false, typo=false;
      for(const t of terms){
        if(q===t){exact=true;best=1000;continue}
        if(t.startsWith(q))best=Math.max(best,700+q.length/Math.max(t.length,1)*50);
        else if(q.length>=3&&t.includes(q))best=Math.max(best,550+q.length/Math.max(t.length,1)*50);
        if(q.length>=4){
          const max=Math.max(q.length,t.length), tolerance=q.length<6?1:q.length<12?2:Math.min(5,Math.floor(q.length*.19));
          if(Math.abs(q.length-t.length)<=tolerance){
            const dist=distance(q,t);if(dist<=tolerance && /\d/.test(q)===/\d/.test(t) && (q.match(/\d+/g)||[]).join() === (t.match(/\d+/g)||[]).join()){
              typo=true; best=Math.max(best,830-dist*16+(1-dist/max)*10);
            }
          }
          // Minor mistakes even while typing a longer title.
          if(t.length>q.length+1 && distance(q,t.slice(0,q.length))<=1)best=Math.max(best,480);
        }
      }
      return {f,best,exact,typo};
    }).filter(x=>x.best>0).sort((a,b)=>b.best-a.best||a.f.title.localeCompare(b.f.title,"pt-BR"));
  }
  return {
    suggest:q=>evaluate(q).slice(0,8).map(x=>x.f),
    resolve:q=>{
      const hits=evaluate(q);const exact=hits.filter(x=>x.exact);
      if(exact.length===1)return exact[0].f;
      if(exact.length>1)return null;
      const typo=hits.filter(x=>x.typo);
      if(typo.length&&(!typo[1]||typo[0].best-typo[1].best>=14))return typo[0].f;
      return null;
    }
  };
}
