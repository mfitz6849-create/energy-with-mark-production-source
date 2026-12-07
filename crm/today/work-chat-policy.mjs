// The Today API uses chat_url, while planner items may use href.
// Validate both without accepting arbitrary external links.
export function chatTaskHref(job){
 try{
  const u=new URL(String(job?.chat_url||job?.href||""));
  return u.origin==="https://chatgpt.com"&&/^\/c\/[0-9a-f-]{36}$/i.test(u.pathname)&&!u.search&&!u.hash?u.href:null;
 }catch{return null;}
}
