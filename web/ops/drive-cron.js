// Optional dedicated scheduler when the web hosting provider cannot attach Cron Triggers.
// Set CENTRAL_ORIGIN and JOB_RUNNER_SECRET with Wrangler secrets, never in this file.
export default {
 async scheduled(_event, env) {
  const origin=new URL(env.CENTRAL_ORIGIN);
  if(origin.protocol!=='https:')throw Error('CENTRAL_ORIGIN must use HTTPS');
  const response=await fetch(origin.origin+'/api/central/runner',{method:'POST',headers:{Authorization:'Bearer '+env.JOB_RUNNER_SECRET},signal:AbortSignal.timeout(180000)});
  if(!response.ok)throw Error('Central Drive queue returned '+response.status);
 }
};
