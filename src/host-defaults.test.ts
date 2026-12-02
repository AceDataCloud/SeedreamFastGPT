import { afterEach, expect, test, vi } from 'vitest';
import plugin from '../index.ts';

afterEach(() => vi.unstubAllGlobals());

const context = { secrets: { apiKey: 'fixture-key' } } as never;
const imageUrl = 'https://example.com/authorized.png';

function mockAcceptedTask() {
  const fetch = vi.fn().mockResolvedValue(Response.json({ task_id: 'fixture-task', status: 'pending' }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

test.each([
  ['generate', { prompt: '  A blue sphere  ' }, { prompt: 'A blue sphere' }],
  ['editImage', { prompt: '  Make it blue  ', imageUrl }, { prompt: 'Make it blue', image: imageUrl }]
])('host %s applies declared defaults without pre-parsing', async (tool, input, fields) => {
  const fetch = mockAcceptedTask();
  const result = await plugin.getToolHandler(tool as string)!.handler(input as never, context);
  expect(result).toMatchObject({ taskId: 'fixture-task', status: 'pending' });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('https://api.acedata.cloud/seedream/images');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    ...fields, model: 'doubao-seedream-5-0-lite-260128', size: '2K', watermark: false,
    async: true, response_format: 'url'
  });
});

test.each([
  ['generate', { prompt: 'Generate', model: 'doubao-seedream-5-0-lite-260128', size: '4K', watermark: false }, undefined],
  ['editImage', { prompt: 'Edit', imageUrl, model: 'doubao-seedream-5-0-pro-260628', size: '1.5K', watermark: true }, imageUrl]
])('host %s preserves explicit supported options', async (tool, input, image) => {
  const fetch = mockAcceptedTask();
  await plugin.getToolHandler(tool as string)!.handler(input as never, context);
  expect(fetch).toHaveBeenCalledTimes(1);
  const payload = JSON.parse(fetch.mock.calls[0][1].body);
  expect(payload).toMatchObject({ prompt: (input as { prompt: string }).prompt, model: (input as { model: string }).model,
    size: (input as { size: string }).size, watermark: (input as { watermark: boolean }).watermark,
    async: true, response_format: 'url' });
  expect(payload).not.toHaveProperty('stream');
  if (image) expect(payload.image).toBe(image);
  else expect(payload).not.toHaveProperty('image');
});

test.each([
  ['generate', { prompt: '  ' }],
  ['generate', { prompt: 'Valid', model: '' }],
  ['generate', { prompt: 'Valid', size: '' }],
  ['generate', { prompt: 'Valid', watermark: 'false' }],
  ['editImage', { prompt: 'Edit' }],
  ['editImage', { prompt: 'Edit', imageUrl: 'http://example.com/image.png' }],
  ['editImage', { prompt: 'Edit', imageUrl: 'https://not a url' }],
  ['retrieveTask', { taskId: '  ' }],
  ['retrieveTasks', { taskIds: ['task-1', '  '] }],
  ['retrieveTasks', { taskIds: Array.from({ length: 21 }, (_, i) => `task-${i}`) }]
])('host %s rejects invalid input before sending', async (tool, input) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(plugin.getToolHandler(tool as string)!.handler(input as never, context)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

test('host trims and queries the same existing task', async () => {
  const fetch = mockAcceptedTask();
  await plugin.getToolHandler('retrieveTask')!.handler({ taskId: '  task-1  ' } as never, context);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('https://api.acedata.cloud/seedream/tasks');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'retrieve', id: 'task-1' });
});
