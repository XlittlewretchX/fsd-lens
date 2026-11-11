import { useState } from 'react';
import { CountBadge } from './CountBadge.jsx';

export function Counter() {
  const [count, setCount] = useState(0);

  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      <CountBadge count={count} />
    </button>
  );
}
