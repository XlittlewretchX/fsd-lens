/** Matches one path segment with * and ? in bounded time, including hidden names. */
function matchSegment(value: string, pattern: string): boolean {
  const characters = Array.from(value);
  let previous = Array<boolean>(characters.length + 1).fill(false);
  previous[0] = true;

  for (const token of pattern) {
    const current = Array<boolean>(characters.length + 1).fill(false);
    if (token === '*') current[0] = previous[0];
    for (let index = 1; index <= characters.length; index++) {
      current[index] =
        token === '*'
          ? previous[index] || current[index - 1]
          : previous[index - 1] && (token === '?' || token === characters[index - 1]);
    }
    previous = current;
  }

  return previous[characters.length];
}

/** Matches validated /-separated patterns; ** covers zero or more complete segments. */
export function matchPathGlob(path: string, pattern: string): boolean {
  const segments = path.split('/');
  let previous = Array<boolean>(segments.length + 1).fill(false);
  previous[0] = true;

  for (const part of pattern.split('/')) {
    const current = Array<boolean>(segments.length + 1).fill(false);
    if (part === '**') current[0] = previous[0];
    for (let index = 1; index <= segments.length; index++) {
      current[index] =
        part === '**'
          ? previous[index] || current[index - 1]
          : previous[index - 1] && matchSegment(segments[index - 1], part);
    }
    previous = current;
  }

  return previous[segments.length];
}
