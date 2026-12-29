import { UIScript, Input, Expose, UIEmitter, UIEvent } from '@/core/ui-script';
export default class Timeline extends UIScript {
  @Input({ optional: true }) order?: string[];
  @Input({ optional: true }) cursor?: number;
  @UIEvent() requested = new UIEmitter<string>();
  @Expose() display(order: string[], cursor: number) {
    this.order = order;
    this.cursor = cursor;
  }
  bindings() {
    if (!this.order?.length || this.cursor === undefined) return {};
    const n = this.order.length,
      i = this.cursor % n;
    const actor = (offset: number) => this.order![(i + offset + n) % n];
    const data: Record<string, string | number> = {
      'turn.order': this.order.join('|'),
      'turn.index': i,
      'turn.round': 1 + Math.floor(this.cursor / n),
      'turn.message': '当前行动 · ' + actor(0),
      'turn.previous': this.cursor ? '上一位 · ' + actor(-1) : '战斗开始',
      'turn.count': this.cursor,
      'turn.next': '下一位 · ' + actor(1),
    };
    ['A', 'B', 'C', 'spider', 'dragon', 'skeleton'].forEach((key, j) => {
      data[key + '.status'] = i === j ? '行动中' : i > j ? '已行动' : '等待';
      data[key + '.active'] = Number(i === j);
      data[key + '.normal'] = Number(j >= i);
      data[key + '.extra'] = 0;
    });
    return data;
  }
  onAction(path: string) {
    if (!['turn:next', 'turn:reset'].includes(path)) return false;
    this.requested.emit(path);
    this.ui.send(path);
    return true;
  }
}
