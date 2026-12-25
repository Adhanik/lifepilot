#!/usr/bin/env python3
"""Local disposable TLS PostgreSQL/container acceptance. No published ports or real accounts."""
import json,os,pathlib,secrets,shutil,subprocess,tempfile,time
root=pathlib.Path(__file__).resolve().parents[1]
os.chdir(root)
def run(*args,**kw):
    result=subprocess.run(args,check=True,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**kw)
    return result.stdout.strip()
def main():
    if shutil.disk_usage(root).free<8*1024**3:raise RuntimeError('Less than 8 GiB free; validation stopped')
    run('docker','info','--format','{{.ServerVersion}}')
    run('docker','image','inspect','lifepilot-gateway:local-validation')
    run('docker','pull','postgres:17-alpine')
    folder=pathlib.Path(tempfile.mkdtemp(prefix='container-fixture-',dir=root/'.local/batch4'))
    run('openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(folder/'key.pem'),'-out',str(folder/'cert.pem'),'-days','2','-subj','/CN=db','-addext','subjectAltName=DNS:db')
    nonce=secrets.token_hex(5);network='lifepilot-test-'+nonce;db=network+'-db';app=network+'-app';password=secrets.token_hex(24)
    env={'NODE_ENV':'production','DEPLOYMENT_ENVIRONMENT':'staging','GATEWAY_ENABLED':'true','AI_GATEWAY_HOST':'0.0.0.0','PORT':'8787',
      'DATABASE_URL':'postgresql://postgres:'+password+'@db:5432/postgres','SUPABASE_URL':'https://auth.invalid','SUPABASE_PUBLISHABLE_KEY':'sb_publishable_disposable_fixture',
      'ACCOUNT_HMAC_SECRET':secrets.token_hex(32),'AI_PROVIDER_URL':'https://provider.invalid/chat','AI_PROVIDER_API_KEY':'disposable-fixture','AI_MODEL':'disposable-fixture'}
    # Docker env-file cannot carry multiline PEM; node entrypoint reads this test-only public CA.
    envfile=folder/'gateway.env';envfile.write_text('\n'.join(k+'='+v for k,v in env.items())+'\n');envfile.chmod(0o600)
    mounts=['--mount','type=bind,src='+str(folder)+',dst=/fixture,readonly']
    common=['--platform','linux/amd64','--network',network,'--env-file',str(envfile),*mounts]
    node="process.env.DATABASE_CA_PEM=require('fs').readFileSync('/fixture/cert.pem','utf8');"
    def nodejob(code):return run('docker','run','--rm',*common,'--entrypoint','node','lifepilot-gateway:local-validation','-e',node+code)
    run('docker','network','create','--internal',network)
    try:
      run('docker','run','-d','--name',db,'--network',network,'--network-alias','db','--tmpfs','/var/lib/postgresql/data',*mounts,
          '-e','POSTGRES_PASSWORD='+password,'postgres:17-alpine','sh','-c',
          'cp /fixture/key.pem /tmp/server.key && cp /fixture/cert.pem /tmp/server.crt && chown postgres:postgres /tmp/server.key /tmp/server.crt && chmod 600 /tmp/server.key && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_key_file=/tmp/server.key -c ssl_cert_file=/tmp/server.crt')
      for attempt in range(60):
        try:run('docker','exec',db,'pg_isready','-U','postgres');break
        except subprocess.CalledProcessError:time.sleep(0.5)
      else:raise RuntimeError('Disposable PostgreSQL did not start')
      for _ in range(2):
        nodejob("require('child_process').execFileSync(process.execPath,['dist/backend-runtime/backend/migrate.js'],{stdio:'inherit',env:process.env});")
      assert nodejob("const {databasePool}=require('./dist/backend-runtime/backend/runtime');const p=databasePool(process.env);(async()=>{console.log((await p.query('select count(*) from lifepilot_gateway.account_deletions')).rows[0].count);await p.end()})().catch(()=>process.exit(1));")=='0'
      nodejob("const {databasePool}=require('./dist/backend-runtime/backend/runtime');const p=databasePool(process.env);(async()=>{await p.query('UPDATE lifepilot_gateway.policy SET enabled=true,user_daily_requests=5,user_daily_micros=1000000,global_daily_micros=500000,global_monthly_micros=500000,user_concurrency=1,global_concurrency=2,input_micros_per_million=1000000,output_micros_per_million=1000000');await p.end()})().catch(()=>process.exit(1));")
      run('docker','run','-d','--name',app,*common,'--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--entrypoint','node','lifepilot-gateway:local-validation','-e',node+"require('./dist/backend-runtime/backend/runtime').startGateway();")
      def check(path,status):
        return run('docker','exec',app,'node','-e',"fetch('http://127.0.0.1:8787"+path+"').then(r=>{if(r.status!=="+str(status)+")process.exit(1)}).catch(()=>process.exit(1))")
      for _ in range(30):
        try:check('/health',200);break
        except subprocess.CalledProcessError:time.sleep(0.2)
      else:raise RuntimeError('Gateway startup failed')
      check('/ready',200)
      run('docker','exec',app,'node','-e',"fetch('http://127.0.0.1:8787/v1/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>{if(r.status!==401)process.exit(1)})")
      nodejob("const {databasePool}=require('./dist/backend-runtime/backend/runtime');const p=databasePool(process.env);(async()=>{await p.query('UPDATE lifepilot_gateway.policy SET enabled=false');await p.end()})().catch(()=>process.exit(1));")
      check('/ready',503);check('/health',200)
      run('docker','stop','--time','10',app)
      assert run('docker','inspect','--format','{{.State.ExitCode}}',app)=='0'
      evidence={'tls_migrations_twice':'passed','staging_startup':'passed','health':200,'ready_enabled':200,'ready_disabled':503,'unauthenticated_request':401,'graceful_sigterm_exit':0,'ports_published':False,'real_accounts_or_provider_calls':False,
        'image_id':run('docker','image','inspect','--format','{{.Id}}','lifepilot-gateway:local-validation')}
      (root/'.local/batch4/container-results.json').write_text(json.dumps(evidence,indent=2));print(json.dumps(evidence))
    finally:
      # Only uniquely named containers created by this invocation; no existing volume/data deletion.
      for name in [app,db]:subprocess.run(['docker','rm','-f','-v',name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
      subprocess.run(['docker','network','rm',network],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
if __name__=='__main__':
    try:main()
    except Exception:
      print('Disposable container validation failed. Inspect local protected logs; no production resources used.');raise SystemExit(1)
