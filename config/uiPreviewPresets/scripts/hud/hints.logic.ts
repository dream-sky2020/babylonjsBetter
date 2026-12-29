import {
  groupInputHintKeys,
  INPUT_HINTS_BINDING,
  INPUT_HINTS_LABEL_ALIGNMENT_BINDING,
  INPUT_HINTS_PLAIN_BINDING,
  inputHintKeyLabel,
  readInputHintRows,
} from '../../../../core/ui/inputHints.ts';
import { reader, type ViewProps } from '../shared/fields.logic.ts';
export function hintView(view: ViewProps) {
  const v = reader(view);
  const plain = v('plain', undefined, INPUT_HINTS_PLAIN_BINDING);
  return {
    plain: plain === true || plain === 1,
    labelAlignment: v('labelAlignment', undefined, INPUT_HINTS_LABEL_ALIGNMENT_BINDING),
    rows: readInputHintRows(v('rows', undefined, INPUT_HINTS_BINDING)).map((row) => ({
      ...row,
      groups: groupInputHintKeys(row).map(({ directional, keys }) => ({
        directional,
        keys: keys.map((code) =>
          code ? { code, label: inputHintKeyLabel(code), active: row.pressed?.includes(code) === true } : null,
        ),
      })),
    })),
  };
}
