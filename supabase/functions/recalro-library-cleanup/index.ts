// Scheduled cleanup for Recalro's private Library only.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
const BUCKET="recalro-library-private";
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async req=>{
  if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
  const secret=req.headers.get("x-library-cleanup-secret")||"";
  if(!/^[0-9a-f]{64}$/.test(secret))return reply(403,{error:"Forbidden"});
  const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)return reply(503,{error:"Cleanup configuration missing"});
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.rpc("recalro_library_cleanup_plan",{p_secret:secret});
  if(error)return reply(error.code==="42501"?403:500,{error:error.code==="42501"?"Forbidden":"Cleanup plan failed"});
  const paths=Array.isArray(data?.orphans)?data.orphans.filter((p:unknown)=>typeof p==="string"&&/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/.test(p)).slice(0,100):[];
  let removed=0;
  if(paths.length){
    const r=await db.storage.from(BUCKET).remove(paths);
    if(r.error)return reply(500,{error:"Orphan deletion failed",recovered:data.recovered,cleared:data.cleared});
    removed=r.data?.length||0;
  }
  return reply(200,{recovered:data.recovered,cleared:data.cleared,removed});
});
