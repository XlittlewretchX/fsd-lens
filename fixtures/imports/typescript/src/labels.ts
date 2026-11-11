export interface Label {
  text: string;
}

export interface LabelOptions {
  uppercase: boolean;
}

export function formatLabel(label: Label, options: LabelOptions) {
  return options.uppercase ? label.text.toUpperCase() : label.text;
}
