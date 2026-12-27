"""Cross-stack contract tests between backend specs/schemas and frontend catalog/in-memory adapter.

Per ADR-0001, the backend remains the single source of truth for Entry.details validation.
Known UI-only omissions intentionally not enforced in frontend metadata checks:
- Text `max_length` hints are omitted on several frontend fields (only `benchmark.exercise_name` sets `maxLength: 120`).
- Some built-in integer fields (`formula.amount_ml`, `baby_food.amount_g`) use
  `inputMode: 'numeric'` with `step: 'any'` in the UI while the backend strictly enforces `integer_only=True`.
  (`calories_kcal` on `meal`/`snack`/`alcohol` declares both `inputMode: 'numeric'` and `step: '1'`.)
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any, get_args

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

PROBE_STRETCH_ID = 201
PROBE_PUSHUP_ID = 202
PROBE_MUSCLE_GROUP_ID = 301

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

function buildCustomActivity({ id, code, name, supportsTimer = false, color = 'teal', templateFields }) {
  return {
    id,
    tracker_id: 1,
    category: 'workout',
    code,
    name,
    source_type: 'custom',
    supports_timer: supportsTimer,
    is_active: true,
    display_order: 1,
    color,
    subtype_colors: null,
    field_schema: [],
    template_fields: templateFields,
  }
}

function mapCatalogField(f) {
  return {
    key: f.key,
    type: f.type,
    required: Boolean(f.required),
    options: f.options ? [...f.options] : [],
    filterOptions: f.filterOptions ? [...f.filterOptions] : null,
    allowOptionOverride: Boolean(f.allowOptionOverride),
    min: f.min ?? null,
    max: f.max ?? null,
    step: f.step ?? null,
    inputMode: f.inputMode ?? null,
    skipCopyPrevious: Boolean(f.skipCopyPrevious),
  }
}

function probeBuiltinCatalogs(catalogMod, builtinCodes) {
  const result = {}
  for (const code of builtinCodes) {
    const resolved = catalogMod.resolveActivityCatalog({ code, field_schema: null })
    result[code] = {
      fields: resolved.fields.map(mapCatalogField),
    }
  }
  return result
}

function probeTemplateFields(catalogMod, templateCases) {
  const result = {}
  for (const [name, templateFields] of Object.entries(templateCases)) {
    const descriptor = buildCustomActivity({
      id: input.ids.stretch,
      code: `custom_${name}`,
      name,
      templateFields,
    })
    const resolved = catalogMod.resolveActivityCatalog(descriptor)
    result[name] = {
      showMemo: resolved.showMemo,
      fields: resolved.fields.map(mapCatalogField),
      supportedPresetKeys: catalogMod.getSupportedPresetFields(descriptor).map((f) => f.key),
    }
  }
  return result
}

function probeBenchmark(catalogMod, benchmarkUnits, stretchType, pushupType) {
  const customSummaries = {}
  for (const unit of benchmarkUnits) {
    customSummaries[unit] = catalogMod.formatEntrySummary(
      {
        activity_type_id: pushupType.id,
        activity_type_code: pushupType.code,
        details: { is_benchmark: true, metric_value: 15, unit },
        memo: null,
      },
      [pushupType],
    )
  }

  const builtinSummary = catalogMod.formatEntrySummary({
    activity_type_id: 999,
    activity_type_code: 'benchmark',
    details: { exercise_name: '푸시업', metric_value: 30, unit: '회' },
    memo: null,
  })

  const filteredDetails = catalogMod.filterValidFieldDetails(stretchType, {
    is_benchmark: true,
    metric_value: 60,
    unit: '초',
    duration_seconds: 45,
  })

  const hydrateDraft = catalogMod.hydrateEntryDraft({
    activityType: stretchType,
    entry: {
      started_at: '2026-12-25T08:00:00.000Z',
      ended_at: '2026-12-25T08:00:00.000Z',
      memo: null,
      details: { is_benchmark: true, metric_value: 60, unit: '초' },
    },
  })

  return {
    customSummaries,
    builtinSummary,
    filteredDetails,
    hydrateDetails: hydrateDraft.details,
  }
}

async function probeRoutines(transportMod, routineCases, stretchType, pushupType) {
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
          id: input.ids.muscleGroup,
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
  for (const tc of routineCases) {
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
        activity_type_id: stretchType.id,
        goal_type: 'seconds',
        goal_value: 30,
        goal_per_side: true,
      },
    ],
  })
  let switchToBenchmark = { accepted: true, status: 200 }
  try {
    await switchTransport.updateWorkoutRoutine(1, seedRoutine.id, {
      routine_type: 'benchmark',
    })
  } catch (err) {
    switchToBenchmark = { accepted: false, status: err?.status ?? null }
  }

  return { routineResults, switchToBenchmark }
}

const server = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const catalogMod = await server.ssrLoadModule('/src/utils/activityCatalog.ts')
  const transportMod = await server.ssrLoadModule('/src/transport/inMemoryTrackerTransport.ts')

  const stretchType = buildCustomActivity({
    id: input.ids.stretch,
    code: 'custom_stretch',
    name: '발목 스트레칭',
    supportsTimer: true,
    color: 'teal',
    templateFields: {
      sets: false,
      reps: false,
      duration_seconds: true,
      side: true,
      memo: true,
    },
  })
  const pushupType = buildCustomActivity({
    id: input.ids.pushup,
    code: 'custom_pushup',
    name: '푸시업',
    color: 'indigo',
    templateFields: {
      sets: false,
      reps: true,
      duration_seconds: false,
      side: false,
      memo: true,
    },
  })

  const builtinCatalogs = probeBuiltinCatalogs(catalogMod, input.builtinCodes)
  const templateProbes = probeTemplateFields(catalogMod, input.templateCases)
  const benchmark = probeBenchmark(catalogMod, input.benchmarkUnits, stretchType, pushupType)
  const routines = await probeRoutines(transportMod, input.routineCases, stretchType, pushupType)

  console.log(JSON.stringify({ builtinCatalogs, templateProbes, benchmark, ...routines }))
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_PUSHUP_ID,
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
                    "muscle_group_id": PROBE_MUSCLE_GROUP_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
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
                    "activity_type_id": PROBE_STRETCH_ID,
                    "muscle_group_id": PROBE_MUSCLE_GROUP_ID,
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
                    "muscle_group_id": PROBE_MUSCLE_GROUP_ID,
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
                    "activity_type_id": PROBE_PUSHUP_ID,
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
                    "activity_type_id": PROBE_PUSHUP_ID,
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
                    "activity_type_id": PROBE_PUSHUP_ID,
                    "goal_type": "reps",
                }
            ],
        },
    },
    {
        "id": "regular_positive_goal_zero_value_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "목표값 0",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": PROBE_PUSHUP_ID,
                    "goal_type": "reps",
                    "goal_value": 0,
                }
            ],
        },
    },
    {
        "id": "regular_positive_goal_over_max_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "목표값 상한 초과",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": PROBE_PUSHUP_ID,
                    "goal_type": "reps",
                    "goal_value": 100001,
                }
            ],
        },
    },
    {
        "id": "regular_positive_goal_non_integer_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "목표값 소수",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": PROBE_PUSHUP_ID,
                    "goal_type": "reps",
                    "goal_value": 1.5,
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
                    "activity_type_id": PROBE_PUSHUP_ID,
                }
            ],
        },
    },
    {
        "id": "benchmark_invalid_metric_unit_rejected",
        "expected_accepted": False,
        "payload": {
            "name": "측정 단위 오류",
            "routine_type": "benchmark",
            "items": [
                {
                    "activity_type_id": PROBE_PUSHUP_ID,
                    "metric_unit": "lb",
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
                    "activity_type_id": PROBE_PUSHUP_ID,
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
        "ids": {
            "stretch": PROBE_STRETCH_ID,
            "pushup": PROBE_PUSHUP_ID,
            "muscleGroup": PROBE_MUSCLE_GROUP_ID,
        },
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
                if be_field.integer_only:
                    assert fe_field["inputMode"] == "numeric", (
                        f"{code}.{be_field.key} expected numeric inputMode for integer_only field"
                    )
                    if (code, be_field.key) not in {
                        ("formula", "amount_ml"),
                        ("baby_food", "amount_g"),
                    }:
                        assert fe_field["step"] == "1", (
                            f"{code}.{be_field.key} expected step='1' for integer_only field"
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
            if be_field.integer_only:
                assert fe_field["inputMode"] == "numeric"
                assert fe_field["step"] == "1"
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
    fe_benchmark = frontend_contract_snapshot["benchmark"]
    for unit in BENCHMARK_UNITS:
        normalized, _ = custom_workout_spec.validate_entry_payload(
            {"is_benchmark": True, "metric_value": 15, "unit": unit},
            None,
            allow_benchmark_metadata=True,
        )
        assert normalized == {"is_benchmark": True, "metric_value": 15, "unit": unit}
        assert fe_benchmark["customSummaries"][unit] == f"기록 측정 15{unit}"

    assert fe_benchmark["builtinSummary"] == "푸시업 · 30회"
    assert fe_benchmark["filteredDetails"] == {"duration_seconds": 45}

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
    hydrate_details = fe_benchmark["hydrateDetails"]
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

    id_map = {
        PROBE_STRETCH_ID: stretch_id,
        PROBE_PUSHUP_ID: pushup_id,
        PROBE_MUSCLE_GROUP_ID: muscle_group_id,
    }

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

    tested_goal_types = {
        item["goal_type"]
        for tc in _GOAL_PER_SIDE_AND_ROUTINE_CASES
        for item in tc["payload"]["items"]
        if "goal_type" in item
    }
    assert tested_goal_types == set(get_args(WorkoutRoutineGoalType))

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
