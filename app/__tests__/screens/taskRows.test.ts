import { TaskItem } from '../../src/api/contract';
import { filterTaskRows, isPastTask } from '../../src/components/TaskRow';

const task = (id: number, fields: Partial<TaskItem> = {}) => ({
  id, description: `Carry crate ${id}`, cancellation: 'ACTIVE', accepted_count: 0, completed_count: 0,
  ...fields,
} as TaskItem);

it('orders actionable work first and searches only the supplied page', () => {
  const cancelled = task(1, { cancellation: 'CANCELLED' });
  const complete = task(2, { my_assignment: { agreement: 'ACCEPTED', work_status: 'COMPLETED' } });
  const current = task(3);
  expect(filterTaskRows([cancelled, complete, current], '', 'All').map((item) => item.id)).toEqual([3, 1, 2]);
  expect(filterTaskRows([cancelled, complete, current], 'crate 2', 'Past')).toEqual([complete]);
  expect(filterTaskRows([cancelled], 'crate 2', 'All')).toEqual([]);
  expect(isPastTask(task(4, { accepted_count: 0, completed_count: 0 }))).toBe(false);
});
