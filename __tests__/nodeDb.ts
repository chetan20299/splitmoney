import { resetStore } from '../src/db/store';
import { setIdGenerator } from '../src/core/id';
import { randomUUID } from 'crypto';

/** Fresh, empty, memory-only store (IndexedDB persistence is not attached in tests). */
export function freshDb() {
  setIdGenerator(randomUUID);
  resetStore();
}
