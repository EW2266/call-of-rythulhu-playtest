export class Scene {
  enter( ) {}
  exit( ) {}
  update( ) {}
  render( ) {}
}

export class SceneManager {
  constructor() {
    this.current = null;
    this.shared = {};
  }

  switch(scene, payload) {
    if (this.current && typeof this.current.exit === "function") {
      this.current.exit(this);
    }
    this.current = scene;
    if (this.current && typeof this.current.enter === "function") {
      this.current.enter(this, payload);
    }
  }

  update(dt) {
    if (this.current && typeof this.current.update === "function") {
      this.current.update(dt);
    }
  }

  render(ctx) {
    if (this.current && typeof this.current.render === "function") {
      this.current.render(ctx);
    }
  }
}

export const sceneManager = new SceneManager();
