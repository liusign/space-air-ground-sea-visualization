# Small scenario

5 agents: 2 AUV, 1 USV, 1 UAV and 1 LEO. One additional fixed shore station is excluded from the agent count.

The replay contains 150 slots (about 150 seconds at 1×) and 158 successful hop transfers. It uses staged controlled routing in the real environment, seed 10002 and deadline_scale 6.0. It is not an evaluation of an autonomous learned policy.

Source configuration: `/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5/outputs_far_pac_v5_seed0_small/delay/small/far_pac/seed_0/config.json`.

Complete routes reaching the shore station:

- AUV → USV → SHORE: 7 tasks.
- AUV → USV → UAV → LEO → SHORE: 8 tasks.
- AUV → USV → UAV → SHORE: 33 tasks.

Arrival at shore is distinct from completion of shore computation. Individual events, task paths and metrics are stored in `replay.json`. Physical slots last 0.1 time units; display slots last one second. Device proportions, presentation motion and water transparency are visual approximations.

Open the main `web/index.html` and select this scenario. Playback, camera controls, 4K JPG screenshots and 2048P scene recordings are documented in the main README. Reproduce using the shared generator with `--scene small --seed 10002`.
