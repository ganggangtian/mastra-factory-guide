import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

export function startDemoModel() {
  const model = 'bookstore-sim';
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== 'Bearer factory-local-demo') {
      response.writeHead(401).end();
      return;
    }
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/v1/models') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ object: 'list', data: [{ object: 'model', id: model, owned_by: 'local-simulation' }] }));
      return;
    }
    if (request.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
      response.writeHead(404).end();
      return;
    }

    let input;
    try {
      const data = [];
      let length = 0;
      for await (const chunk of request) {
        length += chunk.length;
        if (length > 1024 * 1024) {
          response.writeHead(413).end();
          return;
        }
        data.push(chunk);
      }
      input = JSON.parse(Buffer.concat(data).toString('utf8'));
    } catch {
      response.writeHead(400).end();
      return;
    }

    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);
    const content = '这是本地演示模型的固定响应。星河书店验收用例应覆盖中文书名「三体」、英文大小写、以及 UTF-8 CSV 中的「张三」。';
    if (input.stream) {
      response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      const output = (delta, finish_reason = null) => response.write(`data: ${JSON.stringify({
        id, created, model, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }],
      })}\n\n`);
      output({ role: 'assistant', content });
      output({}, 'stop');
      response.end('data: [DONE]\n\n');
      return;
    }
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({
      id, created, model, object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(4112, '127.0.0.1', () => resolve(server));
  });
}
