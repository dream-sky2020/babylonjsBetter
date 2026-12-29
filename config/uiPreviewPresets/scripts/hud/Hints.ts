import { UIScript, Input, Expose, Action } from '@/core/ui-script';
import {
  INPUT_HINTS_BINDING,
  INPUT_HINTS_PLAIN_BINDING,
  INPUT_HINTS_LABEL_ALIGNMENT_BINDING,
  readInputHintRows,
  type InputHintRow,
} from '../../../../core/ui/inputHints.ts';
export default class Hints extends UIScript {
  @Input({ optional: true }) rows?: InputHintRow[];
  @Input({ optional: true }) plain?: boolean;
  @Input({ optional: true }) alignment?: string;
  @Expose() press(keys: string[]) {
    this.rows = (this.rows ?? readInputHintRows(this.ui.context[INPUT_HINTS_BINDING])).map((row) => ({
      ...row,
      pressed: keys.filter((k) => row.keys.includes(k)),
    }));
  }
  @Action({ label: '切换简洁模式' }) toggle() {
    this.plain = !(this.plain ?? this.ui.context[INPUT_HINTS_PLAIN_BINDING]);
  }
  bindings() {
    return {
      ...(this.rows && { [INPUT_HINTS_BINDING]: this.rows }),
      ...(this.plain !== undefined && { [INPUT_HINTS_PLAIN_BINDING]: this.plain }),
      ...(this.alignment && { [INPUT_HINTS_LABEL_ALIGNMENT_BINDING]: this.alignment }),
    };
  }
}
