// Serialize UI mutations of the same task. Other tasks and hydration remain independent.
const lanes = new WeakMap<object, Map<string, Promise<unknown>>>();
export function runTaskMutation<T>(database: object, taskId: string, operation: () => Promise<T>): Promise<T> {
  let tasks=lanes.get(database);if(!tasks){tasks=new Map();lanes.set(database,tasks);}
  const current=tasks;const previous=current.get(taskId)??Promise.resolve();
  const result=previous.catch(()=>undefined).then(operation);current.set(taskId,result);
  void result.finally(()=>{if(current.get(taskId)===result)current.delete(taskId);}).catch(()=>undefined);
  return result;
}
