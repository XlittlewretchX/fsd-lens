import type { Diagnostic, FsdLayer } from '@fsd/core/contracts';

export const reportDownloadFilename = 'fsd-inspector-report.json';

export const severityLabels: Record<Diagnostic['severity'], string> = {
  error: 'Ошибка',
  warning: 'Предупреждение',
  info: 'Информация',
};

export const layerLabels: Record<FsdLayer | 'unclassified', string> = {
  app: 'app',
  pages: 'pages',
  widgets: 'widgets',
  features: 'features',
  entities: 'entities',
  shared: 'shared',
  unclassified: 'Вне FSD',
};
