import { startDemoModel } from './demo-model.mjs';
const server = await startDemoModel();
console.log('Teaching model ready on http://127.0.0.1:4112/v1');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
