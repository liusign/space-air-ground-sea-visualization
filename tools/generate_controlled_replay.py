"""Export a gradual multi-path test from actual queue-environment transfers."""

import json
import argparse
from collections import Counter
from pathlib import Path

import numpy as np

from ServiceComputing.service_offloading.queue_env import DualHopQueueServiceOffloadingEnv
from scripts.make_replay import action_label, link_snapshot, node_snapshot, queue_snapshot


ROOT = Path("/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5")
CONFIG = ROOT / "outputs_non_iid_large_100k_v1/runs/strong/conflict_aware/seed_0/config.json"
OUTPUT = Path("/tmp/replay_controlled_multihop.json")
TRANSITION_KEYS = (
    "auv_to_usv_tasks", "usv_to_uav_tasks", "usv_to_shore_tasks",
    "uav_to_shore_tasks", "uav_to_leo_tasks", "leo_to_shore_tasks",
)
METRIC_KEYS = (
    "completion_ratio", "deadline_violation_rate", "average_aoi",
    "current_average_aoi", "secure_delivery_ratio", "contact_outage_events",
    "total_consumed_energy", "mean_queue_length", "generated_tasks",
    "completed_tasks", "timeout_tasks",
)


def action_for(env, aid, slot):
    if not env.queues[aid]:
        return 0
    role, ordinal = aid.split("_")
    ordinal = int(ordinal)
    if role == "auv":
        if slot < 6 or (slot < 18 and ordinal >= 2) or (slot < 34 and ordinal >= 4):
            return 0
        return 3 if ordinal % 2 == 0 else 4
    if role == "usv":
        if ordinal == 0:
            return 4 if 78 <= slot < 104 else 3
        return 4
    if role == "uav":
        return 4 if ordinal == 0 and 65 <= slot < 140 else 3
    if role == "leo":
        return 3
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seed', type=int, default=10000)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    parser.add_argument('--scene', choices=('small', 'medium', 'large'), default='large')
    args = parser.parse_args()
    global CONFIG
    CONFIG = Path({'small': '/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5/outputs_far_pac_v5_seed0_small/delay/small/far_pac/seed_0/config.json', 'medium': '/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5/outputs_far_pac_v5_seed0_medium/delay/medium/far_pac/seed_0/config.json', 'large': '/gly/Linc/LBW/Cross-domain/INFOCOM_AoI_SecureMARL_release/fpc_mappo_v5/outputs_non_iid_large_100k_v1/runs/strong/conflict_aware/seed_0/config.json'}[args.scene])
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    original_deadline_scale = float(config["env"]["deadline_scale"])
    config["env"]["deadline_scale"] = 6.0
    env = DualHopQueueServiceOffloadingEnv(config)
    env.reset(seed=args.seed)
    transfers = []
    completions = []
    original_completion = env._record_completion
    def record_completion(task):
        completions.append({'taskId': int(task.task_id), 'hops': int(task.hops),
                            'elapsed': float(task.elapsed), 'deadline': float(task.deadline),
                            'participants': list(task.participants)})
        return original_completion(task)
    env._record_completion = record_completion
    original_transfer = env._transfer_head

    def record_transfer(src, dst, link_type, power):
        task_id = env.queues[src][0].task_id if env.queues[src] else None
        moved, energy = original_transfer(src, dst, link_type, power)
        if moved:
            transfers.append({"taskId": int(task_id), "src": src, "dst": dst, "type": link_type})
        return moved, energy

    env._transfer_head = record_transfer
    frames = []
    episode_return = 0.0
    while True:
        transfers.clear()
        completions.clear()
        slot = env.step_count + 1
        actions = {aid: action_for(env, aid, slot) for aid in env.agent_ids}
        # Full-state controlled scheduler waits for contact instead of repeatedly
        # spending the task deadline on failed transmissions. No environment
        # contact or transfer result is overwritten.
        for aid, action in list(actions.items()):
            target = env._resource_transfer_target(aid, action)
            if target and not env._link_contact_available(target[1], aid, target[0]):
                actions[aid] = 0
        action_info = {}
        for aid, action in actions.items():
            label, target, link_type = action_label(env, aid, action)
            action_info[aid] = {"index": action, "label": label, "target": target, "link": link_type}
        _, rewards, done, _, info = env.step(actions)
        metrics = {key: float(value) for key, value in info["metrics"].items() if isinstance(value, (int, float))}
        transitions = {key: metrics.get(key, 0.0) for key in TRANSITION_KEYS}
        assert len(transfers) == sum(transitions.values()), (slot, transfers, transitions)
        frames.append({
            "episode": 0, "t": int(env.step_count),
            "nodes": node_snapshot(env, metrics), "links": link_snapshot(env),
            "tasks": queue_snapshot(env), "actions": action_info,
            "transitions": transitions, "transfers": list(transfers), "completions": list(completions),
            "metrics": {key: metrics.get(key, 0.0) for key in METRIC_KEYS},
        })
        episode_return += float(np.mean(list(rewards.values())))
        if done:
            break

    payload = {
        "title": "Controlled multi-hop transfer test",
        "method": "Environment transfers · Controlled routing",
        "scenario": f"Progressive multi-path test / Extended deadlines / seed {args.seed}",
        "config": {
            "episodeLength": env.episode_length, "queueCapacity": env.queue_capacity,
            "roles": {"auv": env.n_auv, "usv": env.n_usv, "uav": env.n_uav, "leo": env.n_leo, "shore": 1},
            "replayMode": "controlled_environment",
            "testOverrides": {"deadline_scale": 6.0},
            "sourceDeadlineScale": original_deadline_scale,
        },
        "episodes": [{"episode": 0, "seed": args.seed, "start": 0, "end": len(frames) - 1,
                      "return": episode_return, "metrics": frames[-1]["metrics"]}],
        "steps": frames,
    }
    paths = {}
    for frame in frames:
        counts = Counter()
        for event in frame['transfers']:
            src, dst = event['type'].split('_')
            counts[f'{src}_to_{dst}_tasks'] += 1
            path = paths.setdefault(event['taskId'], [event['src']])
            assert path[-1] == event['src'], (event, path)
            path.append(event['dst'])
        assert all(counts[key] == frame['transitions'][key] for key in TRANSITION_KEYS)
    payload['paths'] = [{'taskId': task, 'nodes': nodes} for task, nodes in paths.items()]
    payload['provenance'] = {'configPath': str(CONFIG), 'controller': 'staged full-state contact-aware routing',
        'isLearnedPolicy': False, 'eventSource': '_transfer_head returned True',
        'displaySecondsPerSlot': 1, 'physicalSlotDuration': env.slot_duration}
    args.output.write_text(json.dumps(payload, ensure_ascii=True, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"path": str(args.output), "seed": args.seed, "frames": len(frames),
                      "complete_leo_paths": sum('leo_0' in p and p[-1]=='shore_0' for p in paths.values()),
                      "transfers": sum(len(frame["transfers"]) for frame in frames),
                      "totals": {key: sum(frame["transitions"][key] for frame in frames)
                                 for key in TRANSITION_KEYS}}))


if __name__ == "__main__":
    main()
