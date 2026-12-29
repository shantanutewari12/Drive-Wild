# Assets and licences

Drive Wild ships local copies of free assets so the game can run offline. No runtime CDN is used.

| Asset | Source | Licence |
| --- | --- | --- |
| Off-road 4x4 car (`public/assets/cars/`) | tevy, [Off-Road 4x4](https://tevy.dev/models/offroad-4x4) | CC0 1.0 |
| Hatchback, military 4x4, SUV, pickup (`public/assets/cars/`) | tevy, [Hatchback](https://tevy.dev/models/hatchback), [Military Utility Vehicle](https://tevy.dev/models/military-utility-vehicle), [Mid-Size SUV](https://tevy.dev/models/suv), [Crew-Cab Pickup](https://tevy.dev/models/pickup-truck) | CC0 1.0 |
| Rainforest sky (`public/assets/hdri/rainforest_trail_1k.hdr`) | Poly Haven, Rainforest Trail, Dimitrios Savva and Jarod Guest | CC0 1.0 |
| Mud and forest ground textures | Poly Haven, Mud Forest and Forest Ground 04 | CC0 1.0 |
| Trees, bushes, grass, rocks, logs | Quaternius, Ultimate Nature Pack | CC0 1.0 |
| Tent and bonfire | Quaternius, Survival Pack | CC0 1.0 |
| House and fence | Quaternius, Medieval Village Pack | CC0 1.0 |
| Basis texture transcoder | three.js examples | MIT |
| Engine, skid, rain, ambient audio | Generated with the Web Audio API | Original work |
| Three.js | npm `three` | MIT |
| Rapier | npm `@dimforge/rapier3d-compat` | Apache-2.0 |

Each garage car uses its own CC0 model: Thar Roxx uses the off-road 4x4, Thar 3-Door uses the hatchback, Scorpio-N uses the military utility vehicle, XUV700 uses the mid-size SUV, and Bolero uses the crew-cab pickup. These are stand-ins, not official Mahindra models. Display names stay in `src/config/branding.ts`.

Other maps still use the earlier procedural layout until their graphics pass.
