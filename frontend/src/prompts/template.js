const variablePattern = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

export function templateVariables(template) {
  return [...new Set(Array.from(template.matchAll(variablePattern), ([, name]) => name))];
}

export function renderTemplate(template, values) {
  return template.replace(variablePattern, (placeholder, name) =>
    Object.hasOwn(values, name) && values[name] !== '' ? values[name] : placeholder);
}

// Show the changed region with unchanged leading and trailing context.
export function templateDiff(before, after) {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  let start = 0;
  while (start < Math.min(oldLines.length, newLines.length) && oldLines[start] === newLines[start]) start++;
  let end = 0;
  while (end < Math.min(oldLines.length, newLines.length) - start
    && oldLines.at(-1 - end) === newLines.at(-1 - end)) end++;
  return [
    ...oldLines.slice(0, start).map((line) => [' ', line]),
    ...oldLines.slice(start, oldLines.length - end).map((line) => ['-', line]),
    ...newLines.slice(start, newLines.length - end).map((line) => ['+', line]),
    ...oldLines.slice(oldLines.length - end).map((line) => [' ', line]),
  ];
}
