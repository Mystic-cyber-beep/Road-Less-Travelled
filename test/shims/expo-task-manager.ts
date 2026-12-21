/** Fake TaskManager: keeps task executors so tests can deliver background location batches. */
const g = globalThis as any;
g.__tasks ??= new Map<string, (body: any) => Promise<any>>();
export function defineTask(name: string, fn: (body: any) => Promise<any>) { g.__tasks.set(name, fn); }
export function isTaskDefined(name: string) { return g.__tasks.has(name); }
