/* Simple on-page question finder. Search stays in the visitor's browser. */
(() => {
 const root=document.querySelector(".ewm-k9");if(!root)return;
 const shell=root.querySelector("#knowledge-search"),input=root.querySelector("#knowledge-search-input"),status=root.querySelector("#knowledge-search-status"),empty=root.querySelector("#knowledge-no-results");
 const groups=Array.from(root.querySelectorAll(".ewm-k9-group"));
 if(!shell||!input||!status||!empty||!groups.length)return;
 shell.hidden=false;
 const total=groups.reduce((n,g)=>n+g.querySelectorAll("details").length,0);
 function update(){
  const q=input.value.trim().toLocaleLowerCase("en-AU");let visible=0;
  groups.forEach(group=>{
   const category=group.querySelector("h3")?.textContent?.toLocaleLowerCase("en-AU")||"";
   let count=0;
   group.querySelectorAll("details").forEach(detail=>{
    const match=!q||category.includes(q)||detail.textContent.toLocaleLowerCase("en-AU").includes(q);
    detail.hidden=!match;if(match)count++;
   });
   group.hidden=count===0;visible+=count;
  });
  empty.hidden=visible>0;
  status.textContent=q?visible+" matching "+(visible===1?"answer":"answers"):"Browse all "+total+" answers";
 }
 input.addEventListener("input",update);update();
})();
