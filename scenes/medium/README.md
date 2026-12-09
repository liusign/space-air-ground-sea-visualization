# Medium scenario

9 agents: 4 AUV, 2 USV, 2 UAV and 1 LEO. One additional fixed shore station is excluded from the agent count.

The replay contains 150 slots (about 150 seconds at 1×) and 506 successful hop transfers. It uses staged controlled routing in the real environment, seed 10002 and deadline_scale 6.0. It is not an evaluation of an autonomous learned policy.

Source configuration: `/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5/outputs_far_pac_v5_seed0_medium/delay/medium/far_pac/seed_0/config.json`.

Complete routes reaching the shore station:

- AUV → USV → SHORE: 118 tasks.
- AUV → USV → UAV → LEO → SHORE: 11 tasks.
- AUV → USV → UAV → SHORE: 50 tasks.

Arrival at shore is distinct from completion of shore computation. Individual events, task paths and metrics are stored in `replay.json`. Physical slots last 0.1 time units; display slots last one second. Device proportions, presentation motion and water transparency are visual approximations.

Open the main `web/index.html` and select this scenario. Playback, camera controls, 4K JPG screenshots and 2048P scene recordings are documented in the main README. Reproduce using the shared generator with `--scene medium --seed 10002`.
