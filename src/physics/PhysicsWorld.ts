import RAPIER from '@dimforge/rapier3d-compat';

export class PhysicsWorld {
  world: RAPIER.World;

  constructor(gravityY: number) {
    this.world = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
    this.world.timestep = 1 / 60;
  }

  addGround(hx: number, hy: number, hz: number, y = -hy): RAPIER.Collider {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, y, 0));
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(1.1), body);
  }

  addTrimesh(vertices: Float32Array, indices: Uint32Array): RAPIER.Collider {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    return this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(1.15),
      body,
    );
  }

  addHeightfield(nrows: number, ncols: number, heights: Float32Array, scaleX: number, scaleZ: number): RAPIER.Collider {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    return this.world.createCollider(
      RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, { x: scaleX, y: 1, z: scaleZ }).setFriction(1.2),
      body,
    );
  }

  addBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, friction = 0.8): RAPIER.Collider {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(friction), body);
  }

  step(): void {
    this.world.step();
  }

  setGravity(y: number): void {
    this.world.gravity = { x: 0, y, z: 0 };
  }
}
