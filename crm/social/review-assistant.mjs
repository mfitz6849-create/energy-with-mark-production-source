// Adds plain-English guidance to the existing owner approval workflow.
// Existing approval controls, signatures and backend checks remain unchanged.
const $=selector=>document.querySelector(selector);
const selection=$('#batch-select'),list=$('#variant-list'),button=$('#prepare-batch');
const feedback=$('#batch-feedback'),help=$('#batch-selection-help'),empty=$('#batch-empty');
const status=$('#social-status'),refresh=$('#batch-refresh');
if(selection&&list&&button&&feedback&&help&&empty&&status&&refresh){
 // The old version placed selectable posts inside the Creative Library.
 // Keep the original checkbox IDs and events, but put them by the button.
 selection.appendChild(list);
 function update(){
  const choices=[...selection.querySelectorAll('.batch-item')];
  const checked=choices.filter(x=>x.checked);
  const ready=status.dataset.state==='ok';
  const failure=status.dataset.state==='error';
  if(failure)button.dataset.busy='no';
  const busy=button.dataset.busy==='yes';
  button.disabled=!ready||!checked.length||checked.length>10||busy;
  button.textContent=busy?'Preparing your review…':checked.length?'Prepare '+checked.length+' selected post'+(checked.length===1?'':'s')+' for review':'Choose a post above first';
  if(failure){
   empty.hidden=false;
   empty.querySelector('[data-empty-title]').textContent='The saved posts could not be loaded';
   empty.querySelector('[data-empty-text]').textContent='Try loading them again. Your existing posts and approvals have not been changed.';
   help.textContent='The approval action is unavailable until your saved posts load.';
  }else if(ready&&!choices.length){
   const pending=Boolean($('#batch-list [data-review]'));
   empty.hidden=false;
   empty.querySelector('[data-empty-title]').textContent=pending?'A batch is already waiting for your review':'No finished platform posts ready for approval';
   empty.querySelector('[data-empty-text]').textContent=pending?'Scroll to Existing batches below and choose Review exact batch items.':'Watch and review available videos above. Final posts with platform-specific captions are prepared and approved separately; none are ready yet.';
   help.textContent='There is nothing to select yet. Choose an option below to prepare content.';
  }else{
   empty.hidden=true;
   help.textContent=checked.length?'You have selected '+checked.length+' post'+(checked.length===1?'':'s')+'. Continue to review the exact details.':ready?'Tick the finished posts you want to review (up to 10).':'Checking the saved posts…';
  }
  if(status.dataset.state){
   feedback.textContent=status.textContent||'';
   feedback.dataset.state=status.dataset.state;
   feedback.hidden=false;
  }
 }
 const observation=new MutationObserver(()=>{
  update();
  const message=(status.textContent||'').toLowerCase();
  if(message.includes('exact batch prepared'))$('#batch-list')?.scrollIntoView({block:'start'});
  if(message.includes('exact batch content and manifest loaded'))$('#batch-review')?.scrollIntoView({block:'start'});
 });
 observation.observe(status,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-state']});
 selection.addEventListener('change',event=>{if(event.target.matches('.batch-item'))update();});
 button.addEventListener('click',()=>{if(button.disabled)return;queueMicrotask(()=>{button.dataset.busy='yes';update();});},{capture:true});
 document.addEventListener('ewm-social-updated',()=>{button.dataset.busy='no';update();});
 refresh.addEventListener('click',()=>location.reload());
 button.disabled=true;update();
}