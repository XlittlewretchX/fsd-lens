const formatter = new Intl.NumberFormat('en');

export function formatCount(count) {
  return formatter.format(count);
}
