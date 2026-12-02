import type { EditorId } from '@fsd/core/contracts';

export const editorOptions: Record<EditorId, string> = {
  vscode: 'VS Code',
  'vscode-insiders': 'VS Code Insiders',
  cursor: 'Cursor',
  webstorm: 'WebStorm',
  idea: 'IntelliJ IDEA',
};
export const editorLinkPrefixes: Record<EditorId, string> = {
  vscode: 'vscode://file/',
  'vscode-insiders': 'vscode-insiders://file/',
  cursor: 'cursor://file/',
  webstorm: 'webstorm://open?',
  idea: 'idea://open?',
};
export const editorPreferenceKey = 'fsd-inspector.editor';
export const sourceErrorMessages: Record<number, string> = {
  404: 'Диагностика отсутствует в текущем результате. Загрузите отчёт заново.',
  409: 'Файл недоступен, изменён или превышает 1 МиБ. Повторите анализ проекта.',
};
export const sourceErrorFallback =
  'Не удалось загрузить исходник. Проверьте подключение к локальному серверу.';
