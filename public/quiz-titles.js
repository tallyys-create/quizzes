// Lightweight shared text-fitting. It never truncates names or separates letters.
// Prefer a single line if it is still legible; otherwise balance complete words.
const rules = [
  {selector:"#reveal-title,#series,#stinger-title",min:19,ratio:.68,lines:2,single:true},
  {selector:".card-name,.film-choice span,.character-option-name,#choices .quiet small,.stinger-face span,#suggestions li span",min:10,ratio:.80,lines:3,single:false}
];
const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
let pending=false;
function fit(){
  pending=false;
  if(!ctx)return;
  const entries=rules.flatMap(rule=>Array.from(document.querySelectorAll(rule.selector),el=>({rule,el})))
    .filter(({el})=>el.getClientRects().length&&el.textContent.trim());
  // Reset to the stylesheet-defined size, so titles grow again after resize or
  // when a shorter name replaces a long one. Do all resets before layout reads.
  for(const {el} of entries)el.style.removeProperty("font-size");
  const jobs=[];
  for(const {el,rule} of entries){
    const css=getComputedStyle(el),base=parseFloat(css.fontSize);
    const available=el.clientWidth-parseFloat(css.paddingLeft||0)-parseFloat(css.paddingRight||0);
    if(!available||!base)continue;
    const title=el.textContent.trim().replace(/\s+/g," "),words=title.split(" ");
    const min=Math.min(base,Math.max(rule.min,base*rule.ratio));
    const measure=(str,size)=>{
      ctx.font=css.fontWeight+" "+size+"px "+css.fontFamily;
      const spacing=parseFloat(css.letterSpacing)||0;
      return ctx.measureText(str).width+Math.max(0,str.length-1)*spacing*(size/base);
    };
    const countLines=size=>{
      let line="",n=1;
      for(const word of words){
        if(measure(word,size)>available)return Infinity;
        const test=line?line+" "+word:word;
        if(line&&measure(test,size)>available){n++;line=word}else line=test;
      }
      return n;
    };
    let size=base;
    if(rule.single&&measure(title,base)>available&&measure(title,min)<=available){
      let lo=min,hi=base;
      for(let i=0;i<8;i++){const mid=(lo+hi)/2; if(measure(title,mid)<=available-1)lo=mid;else hi=mid}
      size=lo;
    }else{
      while(size>min&&countLines(size)>rule.lines)size=Math.max(min,size-1);
      // Rare long individual words (e.g. a compound name) remain unbroken.
      while(size>9&&words.some(w=>measure(w,size)>available))size-=.5;
    }
    if(size<base-.2)jobs.push([el,size]);
  }
  for(const [el,size] of jobs)el.style.fontSize=size.toFixed(2)+"px";
}
function schedule(){if(!pending){pending=true;requestAnimationFrame(fit)}}
new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","class"]});
window.addEventListener("resize",schedule,{passive:true});
document.fonts?.ready.then(schedule).catch(()=>{});
schedule();
