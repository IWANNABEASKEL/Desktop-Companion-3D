const [before,after]=document.querySelectorAll('textarea');
const save=document.querySelector('#save');
document.querySelector('#cancel').onclick=()=>window.close();
draft.get().then(data=>{
  document.querySelector('strong').textContent=data.name;
  before.hidden=!data.source;before.value=data.source;after.value=data.code;
  save.onclick=async()=>{
    save.disabled=true;
    try{document.querySelector('output').textContent=await draft.save(after.value)}
    finally{save.disabled=false}
  };
});