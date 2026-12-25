import importlib.util,unittest
spec=importlib.util.spec_from_file_location('deploy','scripts/deploy-gateway.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class DeploymentPlanTest(unittest.TestCase):
 def test_environment_is_explicit(self):
  env={'RENDER_STAGING_SERVICE_ID':'srv-fixture','RENDER_PRODUCTION_SERVICE_ID':'srv-other'}
  self.assertEqual(module.plan('staging','a'*40,env)['service'],'srv-fixture')
  self.assertEqual(module.plan('production','a'*40,env)['service'],'srv-other')
 def test_invalid_input_rejected(self):
  for environment,sha,env in [('prod','a'*40,{}),('production','main',{}),('production','a'*40,{'RENDER_PRODUCTION_SERVICE_ID':'https://wrong.invalid'})]:
   with self.assertRaises(ValueError):module.plan(environment,sha,env)
 def test_redirects_cannot_receive_credentials(self):
  with self.assertRaises(ValueError):module.NoRedirect().redirect_request(None,None,None,None,None,None)
if __name__=='__main__':unittest.main()
