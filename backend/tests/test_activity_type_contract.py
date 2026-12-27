"""Cross-stack contract tests between backend specs/schemas and frontend catalog/in-memory adapter."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.activity_types.spec import (
    BENCHMARK_UNITS,
    BUILTIN_SPECS,
    WORKOUT_TEMPLATE_DETAIL_KEYS,
    get_activity_type_spec,
)
from app.auth.sessions import create_db_session
from app.models import Member
from app.trackers.schemas import WorkoutTemplateFields
from app.workout_routines.schemas import WorkoutRoutineCreateRequest, WorkoutRoutineGoalType

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIR = REPO_ROOT / "frontend"

# Single reusable probe that loads the live TypeScript modules via Vite SSR without regex parsing.
_FRONTEND_PROBE_SCRIPT = r"""
import { createServer } from 'vite'

const inputRaw = await new Promise((resolve, reject) => {
  let buf = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => { buf += chunk })
  process.stdin.on('end', () => resolve(buf))
  process.stdin.on('error', reject)
})
const input = JSON.parse(inputRaw)

const server = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const catalogMod = await server.ssrLoadModule('/src/utils/activityCatalog.ts')
  const transportMod = await server.ssrLoadModule('/src/transport/inMemoryTrackerTransport.ts')

  const builtinCatalogs = {}
  for (const code of input.builtinCodes) {
    const resolved = catalogMod.resolveActivityCatalog({ code, field_schema: null })
    builtinCatalogs[code] = {
      code: resolved.code,
      requiresQuickEntryModal: Boolean(resolved.requiresQuickEntryModal),
      fields: resolved.fields.map((f) => ({
        key: f.key,
        type: f.type,
        required: Boolean(f.required),
        options: f.options ? [...f.options] : [],
        filterOptions: f.filterOptions ? [...f.filterOptions] : null,
        allowOptionOverride: Boolean(f.allowOptionOverride),
        min: f.min ?? null,
        max: f.max ?? null,
        inputMode: f.inputMode ?? null,
        step: f.step ?? null,
        skipCopyPrevious: Boolean(f.skipCopyPrevious),
      })),
    }
  }

  const templateProbes = {}
  for (const [name, templateFields] of Object.entries(input.templateCases)) {
    const resolved = catalogMod.resolveActivityCatalog({
      id: 901,
      category: 'workout',
      code: `custom_${name}`,
      field_schema: [],
      template_fields: templateFields,
    })
    templateProbes[name] = {
      showMemo: resolved.showMemo,
      fields: resolved.fields.map((f) => ({
        key: f.key,
        type: f.type,
        required: Boolean(f.required),
        options: f.options ? [...f.options] : [],
        min: f.min ?? null,
        max: f.max ?? null,
        skipCopyPrevious: Boolean(f.skipCopyPrevious),
      })),
      supportedPresetKeys: catalogMod.getSupportedPresetFields({
        id: 901,
        category: 'workout',
        code: `custom_${name}`,
        field_schema: [],
        template_fields: templateFields,
      }).map((f) => f.key),
    }
  }

  const benchmarkSummaryProbe = {}
  for (const unit of input.benchmarkUnits) {
    benchmarkSummaryProbe[unit] = catalogMod.formatEntrySummary(
      {
        activity_type_id: 902,
        activity_type_code: 'custom_pushup',
        details: { is_benchmark: true, metric_value: 15, unit },
        memo: null,
      },
      [
        {
          id: 902,
          tracker_id: 1,
          category: 'workout',
          code: 'custom_pushup',
          name: '푸시업',
          source_type: 'custom',
          supports_timer: false,
          display_order: 1,
          field_schema: [],
          template_fields: {
            sets: false,
            reps: true,
            duration_seconds: true,
            side: true,
            memo: true,
          },
        },
      ],
    )
  }

  const stretchType = {
    id: 201,
    tracker_id: 1,
    category: 'workout',
    code: 'custom_stretch',
    name: '발목 스트레칭',
    source_type: 'custom',
    supports_timer: true,
    is_active: true,
    display_order: 1,
    color: 'teal',
    subtype_colors: null,
    field_schema: [],
    template_fields: {
      sets: false,
      reps: false,
      duration_seconds: true,
      side: true,
      memo: true,
    },
  }
  const pushupType = {
    id: 202,
    tracker_id: 1,
    category: 'workout',
    code: 'custom_pushup',
    name: '푸시업',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    display_order: 2,
    color: 'indigo',
    subtype_colors: null,
    field_schema: [],
    template_fields: {
      sets: false,
      reps: true,
      duration_seconds: false,
      side: false,
      memo: true,
    },
  }

  const benchmarkHydrateDraft = catalogMod.hydrateEntryDraft({
    activityType: stretchType,
    entry: {
      started_at: '2026-12-25T08:00:00.000Z',
      ended_at: '2026-12-25T08:00:00.000Z',
      memo: null,
      details: { is_benchmark: true, metric_value: 60, unit: '초' },
    },
  })

  const makeTransport = () =>
    transportMod.createInMemoryTrackerTransport({
      trackers: [
        {
          id: 1,
          category: 'workout',
          name: '내 운동',
          birth_date: null,
          my_role: 'Owner',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          activity_types: [stretchType, pushupType],
        },
      ],
      muscleGroups: [
        {
          id: 301,
          tracker_id: 1,
          name: '가슴',
          color: 'rose',
          display_order: 0,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    })

  const routineResults = {}
  for (const tc of input.routineCases) {
    const transport = makeTransport()
    try {
      await transport.createWorkoutRoutine(1, tc.payload)
      routineResults[tc.id] = { accepted: true, status: 201 }
    } catch (err) {
      routineResults[tc.id] = {
        accepted: false,
        status: err?.status ?? null,
        message: err?.message ?? String(err),
      }
    }
  }

  const switchTransport = makeTransport()
  const seedRoutine = await switchTransport.createWorkoutRoutine(1, {
    name: '좌우 루틴',
    routine_type: 'regular',
    items: [
      {
        activity_type_id: 201,
        goal_type: 'seconds',
        goal_value: 30,
        goal_per_side: true,
      },
    ],
  })
  let switchToBenchmarkAccepted = true
  let switchToBenchmarkStatus = 200
  try {
    await switchTransport.updateWorkoutRoutine(1, seedRoutine.id, {
      routine_type: 'benchmark',
    })
  } catch (err) {
    switchToBenchmarkAccepted = false
    switchToBenchmarkStatus = err?.status ?? null
  }

  console.log(
    JSON.stringify({
      builtinCatalogs,
      templateProbes,
      benchmarkSummaryProbe,
      benchmarkHydrateDetails: benchmarkHydrateDraft.details,
      routineResults,
      switchToBenchmark: {
        accepted: switchToBenchmarkAccepted,
        status: switchToBenchmarkStatus,
      },
    }),
  )
} finally {
  await server.close()
}
"""

_GOAL_PER_SIDE_AND_ROUTINE_CASES: list[dict[str, Any]] = [
    {
        "id": "regular_side_seconds_goal_per_side_true",
        "expected_accepted": True,
        "payload": {
            "name": "좌우 초",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_type": "seconds",
                    "goal_value": 30,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_side_reps_goal_per_side_true",
        "expected_accepted": True,
        "payload": {
            "name": "좌우 횟수",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_type": "reps",
                    "goal_value": 15,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_side_sets_goal_per_side_true",
        "expected_accepted": True,
        "payload": {
            "name": "좌우 세트",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_type": "sets",
                    "goal_value": 3,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_side_minutes_goal_per_side_true",
        "expected_accepted": True,
        "payload": {
            "name": "좌우 분",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_type": "minutes",
                    "goal_value": 5,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_side_count_goal_per_side_true",
        "expected_accepted": True,
        "payload": {
            "name": "좌우 회수",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_type": "count",
                    "goal_value": 2,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_side_none_goal_per_side_true",
        "expected_accepted": False,
        "payload": {
            "name": "목표 없음 좌우",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_type": "none",
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_side_omitted_goal_type_goal_per_side_true",
        "expected_accepted": False,
        "payload": {
            "name": "목표 생략 좌우",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_non_side_activity_goal_per_side_true",
        "expected_accepted": False,
        "payload": {
            "name": "비방향 종목 좌우",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 202,
                    "goal_type": "reps",
                    "goal_value": 20,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_muscle_group_goal_per_side_true",
        "expected_accepted": False,
        "payload": {
            "name": "근육 부위 좌우",
            "routine_type": "regular",
            "items": [
                {
                    "muscle_group_id": 301,
                    "goal_type": "sets",
                    "goal_value": 5,
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "benchmark_side_activity_goal_per_side_true",
        "expected_accepted": False,
        "payload": {
            "name": "측정 좌우 금지",
            "routine_type": "benchmark",
            "items": [
                {
                    "activity_type_id": 201,
                    "metric_unit": "초",
                    "goal_per_side": True,
                }
            ],
        },
    },
    {
        "id": "regular_target_both_set",
        "expected_accepted": False,
        "payload": {
            "name": "타겟 중복",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 201,
                    "muscle_group_id": 301,
                    "goal_type": "sets",
                    "goal_value": 3,
                }
            ],
        },
    },
    {
        "id": "regular_target_none_set",
        "expected_accepted": False,
        "payload": {
            "name": "타겟 누락",
            "routine_type": "regular",
            "items": [
                {
                    "goal_type": "sets",
                    "goal_value": 3,
                }
            ],
        },
    },
    {
        "id": "benchmark_muscle_group_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "측정 부위 금지",
            "routine_type": "benchmark",
            "items": [
                {
                    "muscle_group_id": 301,
                    "metric_unit": "회",
                }
            ],
        },
    },
    {
        "id": "regular_with_metric_unit_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "일반 metric_unit 금지",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 202,
                    "goal_type": "reps",
                    "goal_value": 20,
                    "metric_unit": "회",
                }
            ],
        },
    },
    {
        "id": "regular_none_with_goal_value_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "none goal_value 금지",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 202,
                    "goal_type": "none",
                    "goal_value": 10,
                }
            ],
        },
    },
    {
        "id": "regular_positive_goal_missing_value_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "목표값 누락",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": 202,
                    "goal_type": "reps",
                }
            ],
        },
    },
    {
        "id": "benchmark_missing_metric_unit_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "측정 단위 누락",
            "routine_type": "benchmark",
            "items": [
                {
                    "activity_type_id": 202,
                }
            ],
        },
    },
    {
        "id": "benchmark_with_goal_fields_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "측정 목표 필드 금지",
            "routine_type": "benchmark",
            "items": [
                {
                    "activity_type_id": 202,
                    "goal_type": "reps",
                    "goal_value": 10,
                    "metric_unit": "회",
                }
            ],
        },
    },
]

_TEMPLATE_FIELD_CASES: dict[str, dict[str, bool]] = {
    "sets_only": {"sets": True, "reps": False, "duration_seconds": False, "side": False, "memo": True},
    "reps_only": {"sets": False, "reps": True, "duration_seconds": False, "side": False, "memo": True},
    "duration_only": {"sets": False, "reps": False, "duration_seconds": True, "side": False, "memo": True},
    "side_only": {"sets": False, "reps": False, "duration_seconds": False, "side": True, "memo": True},
    "memo_off": {"sets": False, "reps": False, "duration_seconds": False, "side": False, "memo": False},
    "all_on": {"sets": True, "reps": True, "duration_seconds": True, "side": True, "memo": True},
}


@pytest.fixture(scope="module")
def frontend_contract_snapshot() -> dict[str, Any]:
    """Load live frontend catalog and in-memory transport contract data once per module."""
    node_bin = shutil.which("node")
    assert node_bin is not None, "node is required to run cross-stack contract tests"

    payload = {
        "builtinCodes": sorted(BUILTIN_SPECS.keys()),
        "templateCases": _TEMPLATE_FIELD_CASES,
        "benchmarkUnits": list(BENCHMARK_UNITS),
        "routineCases": _GOAL_PER_SIDE_AND_ROUTINE_CASES,
    }
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", _FRONTEND_PROBE_SCRIPT],
        cwd=FRONTEND_DIR,
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=False,
        timeout=30,
    )
    assert proc.returncode == 0, (
        f"Frontend contract probe failed (exit {proc.returncode}):\n"
        f"STDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
    )
    return json.loads(proc.stdout)


def test_builtin_activity_type_specs_match_frontend_catalog(
    frontend_contract_snapshot: dict[str, Any],
) -> None:
    fe_catalogs = frontend_contract_snapshot["builtinCatalogs"]
    assert set(fe_catalogs.keys()) == set(BUILTIN_SPECS.keys())

    for code, be_spec in BUILTIN_SPECS.items():
        fe_fields = fe_catalogs[code]["fields"]
        assert [f["key"] for f in fe_fields] == [f.key for f in be_spec.fields], (
            f"Field keys mismatch for built-in '{code}'"
        )

        for be_field, fe_field in zip(be_spec.fields, fe_fields, strict=True):
            assert fe_field["type"] == be_field.field_type, f"{code}.{be_field.key} type mismatch"
            assert fe_field["required"] == be_field.required, f"{code}.{be_field.key} required mismatch"
            assert fe_field["allowOptionOverride"] == be_field.allow_option_override, (
                f"{code}.{be_field.key} allowOptionOverride mismatch"
            )
            if be_field.options:
                assert set(fe_field["options"]) == set(be_field.options), (
                    f"{code}.{be_field.key} options mismatch"
                )
                if fe_field["filterOptions"] is not None:
                    assert set(fe_field["filterOptions"]) == set(be_field.options), (
                        f"{code}.{be_field.key} filterOptions mismatch"
                    )
            if be_field.field_type == "number":
                assert fe_field["min"] == be_field.min_value, (
                    f"{code}.{be_field.key} min_value mismatch"
                )
                assert fe_field["max"] == be_field.max_value, (
                    f"{code}.{be_field.key} max_value mismatch"
                )


def test_workout_template_fields_contract_matches_across_stack(
    frontend_contract_snapshot: dict[str, Any],
) -> None:
    assert tuple(WorkoutTemplateFields.model_fields.keys()) == (*WORKOUT_TEMPLATE_DETAIL_KEYS, "memo")

    fe_probes = frontend_contract_snapshot["templateProbes"]
    for case_name, template_fields in _TEMPLATE_FIELD_CASES.items():
        be_spec = get_activity_type_spec(
            "custom", f"custom_{case_name}", [], template_fields=template_fields
        )
        fe_probe = fe_probes[case_name]

        assert fe_probe["showMemo"] is template_fields["memo"]
        assert [f["key"] for f in fe_probe["fields"]] == [f.key for f in be_spec.fields], (
            f"template_fields keys mismatch for {case_name}"
        )

        for be_field, fe_field in zip(be_spec.fields, fe_probe["fields"], strict=True):
            assert fe_field["type"] == be_field.field_type
            assert fe_field["required"] == be_field.required
            assert set(fe_field["options"]) == set(be_field.options)
            assert fe_field["min"] == be_field.min_value
            assert fe_field["max"] == be_field.max_value
            if be_field.key == "side":
                assert fe_field["skipCopyPrevious"] is True

        assert fe_probe["supportedPresetKeys"] == [
            *[f.key for f in be_spec.fields if f.field_type in ("text", "number")],
            "memo",
        ]


def test_is_benchmark_rules_match_across_stack(
    frontend_contract_snapshot: dict[str, Any],
) -> None:
    benchmark_spec = BUILTIN_SPECS["benchmark"]
    unit_field = next(f for f in benchmark_spec.fields if f.key == "unit")
    metric_field = next(f for f in benchmark_spec.fields if f.key == "metric_value")
    assert unit_field.options == BENCHMARK_UNITS
    assert metric_field.min_value == 0

    custom_workout_spec = get_activity_type_spec(
        "custom",
        "custom_pushup",
        [],
        template_fields={"sets": False, "reps": True, "duration_seconds": True, "side": True, "memo": True},
    )
    for unit in BENCHMARK_UNITS:
        normalized, _ = custom_workout_spec.validate_entry_payload(
            {"is_benchmark": True, "metric_value": 15, "unit": unit},
            None,
            allow_benchmark_metadata=True,
        )
        assert normalized == {"is_benchmark": True, "metric_value": 15, "unit": unit}
        assert frontend_contract_snapshot["benchmarkSummaryProbe"][unit] == f"기록 측정 15{unit}"

    # Reject benchmark metadata when not allowed (non-workout) or with invalid values
    with pytest.raises(ValueError):
        BUILTIN_SPECS["formula"].validate_entry_payload(
            {"is_benchmark": True, "metric_value": 10, "unit": "회"},
            None,
            allow_benchmark_metadata=False,
        )
    for bad_payload in (
        {"is_benchmark": False, "metric_value": 10, "unit": "회"},
        {"is_benchmark": True, "unit": "회"},
        {"is_benchmark": True, "metric_value": -1, "unit": "회"},
        {"is_benchmark": True, "metric_value": 10, "unit": "lb"},
    ):
        with pytest.raises(ValueError):
            custom_workout_spec.validate_entry_payload(
                bad_payload, None, allow_benchmark_metadata=True
            )

    # Opening a benchmark Entry on a side/duration_seconds custom Activity Type keeps those inputs blank
    hydrate_details = frontend_contract_snapshot["benchmarkHydrateDetails"]
    assert hydrate_details["side"] == ""
    assert hydrate_details["duration_seconds"] == ""


def test_goal_per_side_and_routine_item_validation_matches_backend_and_inmemory(
    client: TestClient,
    db_session: Session,
    frontend_contract_snapshot: dict[str, Any],
) -> None:
    member = Member(
        email="contract-owner@family.org",
        display_name="준",
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", session.id)

    tracker_id = client.post(
        "/api/trackers", json={"category": "workout", "name": "계약 운동"}
    ).json()["id"]
    stretch_id = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "발목 스트레칭",
            "supports_timer": True,
            "standalone": False,
            "template_fields": {
                "sets": False,
                "reps": False,
                "duration_seconds": True,
                "side": True,
                "memo": True,
            },
            "color": "teal",
            "field_schema": [],
        },
    ).json()["id"]
    pushup_id = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "푸시업",
            "supports_timer": False,
            "standalone": False,
            "template_fields": {
                "sets": False,
                "reps": True,
                "duration_seconds": False,
                "side": False,
                "memo": True,
            },
            "color": "indigo",
            "field_schema": [],
        },
    ).json()["id"]
    muscle_group_id = client.get(f"/api/trackers/{tracker_id}/muscle-groups").json()[0]["id"]

    id_map = {201: stretch_id, 202: pushup_id, 301: muscle_group_id}

    def remap_payload(raw: dict[str, Any]) -> dict[str, Any]:
        remapped_items = []
        for item in raw["items"]:
            copy_item = dict(item)
            if "activity_type_id" in copy_item:
                copy_item["activity_type_id"] = id_map[copy_item["activity_type_id"]]
            if "muscle_group_id" in copy_item:
                copy_item["muscle_group_id"] = id_map[copy_item["muscle_group_id"]]
            remapped_items.append(copy_item)
        return {**raw, "items": remapped_items}

    # Ensure WorkoutRoutineGoalType covers all goal types tested above
    assert "none" in WorkoutRoutineGoalType.__args__

    fe_results = frontend_contract_snapshot["routineResults"]
    mismatches: list[str] = []
    created_regular_id: int | None = None

    for tc in _GOAL_PER_SIDE_AND_ROUTINE_CASES:
        backend_payload = remap_payload(tc["payload"])
        http_res = client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json=backend_payload,
        )
        be_accepted = http_res.status_code == 201
        assert be_accepted is tc["expected_accepted"], (
            f"Backend unexpected result for {tc['id']}: status={http_res.status_code} body={http_res.text}"
        )
        if not be_accepted:
            assert http_res.status_code == 422
        elif tc["id"] == "regular_side_seconds_goal_per_side_true":
            created_regular_id = http_res.json()["id"]

        # Also cross-check schema validator directly when target IDs are valid
        if tc["id"] != "regular_non_side_activity_goal_per_side_true":
            if tc["expected_accepted"]:
                WorkoutRoutineCreateRequest.model_validate(backend_payload)
            else:
                with pytest.raises(ValidationError):
                    WorkoutRoutineCreateRequest.model_validate(backend_payload)

        fe_result = fe_results[tc["id"]]
        if fe_result["accepted"] != be_accepted:
            mismatches.append(
                f"{tc['id']}: backend accepted={be_accepted} (status {http_res.status_code}) "
                f"vs frontend inMemory accepted={fe_result['accepted']} (status {fe_result['status']})"
            )
        elif not fe_result["accepted"]:
            assert fe_result["status"] == 422, f"{tc['id']}: expected 422 from inMemory adapter"

    # PATCH switching routine_type from regular -> benchmark with goal_per_side=True must 422 on both
    assert created_regular_id is not None
    switch_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{created_regular_id}",
        json={"routine_type": "benchmark"},
    )
    assert switch_res.status_code == 422
    assert frontend_contract_snapshot["switchToBenchmark"] == {"accepted": False, "status": 422}

    assert not mismatches, "Backend/Frontend routine validation drift:\n" + "\n".join(mismatches)
