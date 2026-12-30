import RAPIER from '@dimforge/rapier3d-compat';

/** Seconds per physics step. Short steps keep fast cars from jumping past thin obstacles. */
export const STEP = 1 / 120;

type Quat = { x: number; y: number; z: number; w: number };
const NO_ROTATION: Quat = { x: 0, y: 0, z: 0, w: 1 };

export class PhysicsWorld {
  world: RAPIER.World;
  private scenery: RAPIER.RigidBody;

  constructor(gravityY: number) {
    this.world = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
    this.world.timestep = STEP;
    this.scenery = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  }

  /** Flat ground with its surface at y = 0. It is thick so nothing can be pushed through it. */
  addGround(half: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(half, 5, half).setTranslation(0, -5, 0), this.scenery);
  }

  addTrimesh(vertices: Float32Array, indices: Uint32Array): void {
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES), this.scenery);
  }

  addBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, rotation: Quat = NO_ROTATION): void {
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(rotation), this.scenery);
  }

  addPost(x: number, y: number, z: number, radius: number, height: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(x, y + height / 2, z), this.scenery);
  }

  /** A moving blocker. People and traffic use these so a bike cannot pass through them. */
  addKinematic(x: number, y: number, z: number, hx: number, hy: number, hz: number): RAPIER.RigidBody {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
    return body;
  }

  moveKinematic(body: RAPIER.RigidBody, x: number, y: number, z: number, yaw: number): void {
    body.setNextKinematicTranslation({ x, y, z });
    body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  }

  /** Height of the first solid surface below a point, or null when there is nothing under it. */
  groundBelow(x: number, y: number, z: number): number | null {
    const hit = this.world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 500, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
    return hit ? y - hit.timeOfImpact : null;
  }

  step(): void {
    this.world.step();
  }
}
