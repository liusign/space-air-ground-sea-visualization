# Large scenario

13 agents: 6 AUV, 3 USV, 3 UAV and 1 LEO. One additional fixed shore station is excluded from the agent count.

The replay contains 150 slots (about 150 seconds at 1×) and 551 successful hop transfers. It uses staged controlled routing in the real environment, seed 10002 and deadline_scale 6.0. It is not an evaluation of an autonomous learned policy.

Source configuration: `/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5/outputs_non_iid_large_100k_v1/runs/strong/conflict_aware/seed_0/config.json`.

Complete routes reaching the shore station:

- AUV → USV → SHORE: 119 tasks.
- AUV → USV → UAV → LEO → SHORE: 7 tasks.
- AUV → USV → UAV → SHORE: 53 tasks.

Arrival at shore is distinct from completion of shore computation. Individual events, task paths and metrics are stored in `replay.json`. Physical slots last 0.1 time units; display slots last one second. Device proportions, presentation motion and water transparency are visual approximations.

Open the main `web/index.html` and select this scenario. Playback, camera controls, 4K JPG screenshots and 2048P scene recordings are documented in the main README. Reproduce using the shared generator with `--scene large --seed 10002`.
