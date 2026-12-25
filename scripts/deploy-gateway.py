#!/usr/bin/env python3
"""Manual, dry-run-first deployment of an approved committed revision. Never enables admission."""
import argparse,json,os,re,subprocess,urllib.request,urllib.error

def plan(environment,commit,environ):
    if environment not in ('staging','production') or not re.fullmatch(r'[0-9a-f]{40}',commit):
        raise ValueError('Explicit environment and full reviewed commit SHA required')
    service=environ.get('RENDER_'+environment.upper()+'_SERVICE_ID','')
    if not re.fullmatch(r'srv-[a-z0-9]+',service):raise ValueError('Set the matching environment service ID')
    return {'environment':environment,'service':service,'commitId':commit,'clearCache':'do_not_clear'}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):raise ValueError('Unexpected API redirect refused')

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('environment',choices=['staging','production']);parser.add_argument('--commit',required=True);parser.add_argument('--execute',action='store_true');args=parser.parse_args()
    target=plan(args.environment,args.commit,os.environ)
    subprocess.run(['git','cat-file','-e',args.commit+'^{commit}'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    if not args.execute:
        print(json.dumps({'dryRun':True,**target}));return
    # This interlock records operator intent; it does not replace explicit owner authorization.
    if os.environ.get('DEPLOYMENT_APPROVED')!=args.environment or not os.environ.get('RENDER_API_KEY'):
        raise ValueError('Explicit owner approval and protected API credentials required')
    opener=urllib.request.build_opener(NoRedirect())
    url='https://api.render.com/v1/services/'+target['service']
    headers={'Authorization':'Bearer '+os.environ['RENDER_API_KEY'],'Content-Type':'application/json'}
    with opener.open(urllib.request.Request(url,headers=headers),timeout=20) as response:service=json.load(response)
    if service.get('name')!='lifepilot-gateway-'+args.environment:raise ValueError('Remote service/environment mismatch')
    body=json.dumps({'commitId':args.commit,'clearCache':target['clearCache']}).encode()
    with opener.open(urllib.request.Request(url+'/deploys',data=body,headers=headers,method='POST'),timeout=30) as response:result=json.load(response)
    print(json.dumps({'submitted':True,'deployId':result.get('id'),'environment':args.environment,'note':'Poll Render deployment and readiness; submission is not success.'}))
if __name__=='__main__':
    try:main()
    except Exception:
        # Do not print API bodies, URLs containing credentials, or secret-bearing tracebacks.
        print('Deployment preparation failed. Check approved target, commit and protected service logs. No automatic retry.');raise SystemExit(1)
