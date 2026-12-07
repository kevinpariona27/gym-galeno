import assert from 'node:assert/strict';
import test from 'node:test';
import { draftOf, moveItem, planBody, validSets } from '../apps/web/src/training-utils.ts';
import { explain } from '../apps/web/src/reception-utils.ts';

test('A91 a plan is sent with its days numbered in order', () => {
  const plan = { name: 'Fuerza', days: [{ day: 1, exercises: [{ exerciseId: 'a' }, { exerciseId: 'b' }] }, { day: 2, exercises: [] }, { day: 3, exercises: [{ exerciseId: 'c' }] }] };
  const draft = draftOf(plan);
  assert.deepEqual(draft, { name: 'Fuerza', days: [['a', 'b'], [], ['c']] });
  assert.deepEqual(planBody({ name: ' Fuerza ', days: draft.days.filter((_, index) => index !== 1) }),
    { name: 'Fuerza', days: [{ day: 1, exerciseIds: ['a', 'b'] }, { day: 2, exerciseIds: ['c'] }] });
});

test('A91 reordering moves one exercise and never loses another', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(moveItem(list, 2, -1), ['a', 'c', 'b']);
  assert.deepEqual(moveItem(list, 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(list, 0, -1), list);
  assert.deepEqual(moveItem(list, 2, 1), list);
  assert.deepEqual(list, ['a', 'b', 'c']);
});

test('sets are saved only with whole grams, repetitions and seconds in range', () => {
  const weight = { exerciseId: 'a', type: 'weight_repetitions', weightGrams: 2500, repetitions: 1 };
  assert.equal(validSets([]), true);
  assert.equal(validSets([weight, { exerciseId: 'b', type: 'repetitions', repetitions: 10 }, { exerciseId: 'c', type: 'duration', durationSeconds: 60 }]), true);
  for (const wrong of [{ ...weight, weightGrams: 2500.5 }, { ...weight, weightGrams: NaN }, { ...weight, weightGrams: -1 }, { ...weight, repetitions: 0 },
    { exerciseId: 'c', type: 'duration', durationSeconds: 0 }, { exerciseId: 'c', type: 'duration', durationSeconds: 86401 }]) {
    assert.equal(validSets([weight, wrong]), false);
  }
});

test('A91 refusals tell the trainer what to do next', () => {
  assert.match(explain('saveRoutine', { status: 403, code: 'forbidden' }), /ya no está asignado/);
  assert.match(explain('saveRoutine', { status: 409, code: 'conflict' }), /rutina cambió/);
  assert.match(explain('saveWorkout', { status: 409, code: 'conflict' }), /entrenamiento cambió/);
  assert.match(explain('assignTrainer', { status: 409, code: 'conflict' }), /entrenador cambió/);
  assert.doesNotMatch(explain('saveTemplate', { status: 404, code: 'not_found' }), /socio/);
});
