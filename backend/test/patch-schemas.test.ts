import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskInputSchema, taskPatchSchema } from '../src/modules/tasks/tasks.service';
import { subEventInputSchema, updateEventSchema, updateSubEventSchema } from '../src/modules/events/events.schemas';

// Regression: Zod 4 applies .default() even through .partial(), which made every PATCH silently overwrite fields.

test('task PATCH only contains what the caller sent', () => {
  assert.deepEqual(taskPatchSchema.parse({ status: 'COMPLETED' }), { status: 'COMPLETED' });
  assert.deepEqual(taskPatchSchema.parse({ title: 'Renamed' }), { title: 'Renamed' });
  assert.deepEqual(taskPatchSchema.parse({}), {});
});

test('task create still applies defaults', () => {
  const t = taskInputSchema.parse({ title: 'New task' });
  assert.equal(t.priority, 'MEDIUM');
  assert.equal(t.status, 'TODO');
  assert.deepEqual(t.assigneeIds, []);
});

test('sub-event PATCH does not reset kind; create still defaults it', () => {
  assert.deepEqual(updateSubEventSchema.parse({ location: 'Lab 3' }), { location: 'Lab 3' });
  assert.equal(subEventInputSchema.parse({ name: 'New item' }).kind, 'SUB_EVENT');
});

test('event PATCH only contains what the caller sent', () => {
  assert.deepEqual(updateEventSchema.parse({ location: 'Hall' }), { location: 'Hall' });
});
