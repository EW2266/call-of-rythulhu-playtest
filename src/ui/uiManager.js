export class UIManager {
  constructor() {
    this.stack = [];
  }

  push(overlay) {
    if (typeof overlay.onPush === "function") overlay.onPush(this);
    this.stack.push(overlay);
  }

  pop() {
    const top = this.stack.pop();
    if (top && typeof top.onPop === "function") top.onPop(this);
    return top;
  }

  popUntil(predicate) {
    while (this.stack.length && !predicate(this.stack[this.stack.length - 1])) this.pop();
  }

  top() { return this.stack[this.stack.length - 1] ?? null; }

  isCapturingInput() {
    return this.stack.some(o => o.captureInput);
  }

  update(dt) {
    for (const o of this.stack) {
      if (typeof o.update === "function") o.update(dt);
    }

    for (let i = this.stack.length - 1; i >= 0; i--) {
      if (this.stack[i].finished) {
        const removed = this.stack.splice(i, 1)[0];
        if (typeof removed.onPop === "function") removed.onPop(this);
      }
    }
  }

  render(ctx) {
    for (const o of this.stack) {
      if (typeof o.render === "function") o.render(ctx);
    }
  }

  onKey(key) {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const o = this.stack[i];
      if (typeof o.onKey === "function" && o.onKey(key)) return true;
      if (o.captureInput) return true;
    }
    return false;
  }

  onClick(x, y) {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const o = this.stack[i];
      if (typeof o.onClick === "function" && o.onClick(x, y)) return true;
      if (o.captureInput) return true;
    }
    return false;
  }

  onWheel(deltaY, x, y) {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const o = this.stack[i];
      if (typeof o.onWheel === "function" && o.onWheel(deltaY, x, y)) return true;
      if (o.captureInput) return true;
    }
    return false;
  }
}

export const ui = new UIManager();
