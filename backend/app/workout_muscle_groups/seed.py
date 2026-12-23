from sqlalchemy.orm import Session

from app.models import WorkoutMuscleGroup

DEFAULT_WORKOUT_MUSCLE_GROUPS: tuple[tuple[str, str], ...] = (
    ("가슴", "rose"),
    ("등", "sky"),
    ("하체", "emerald"),
    ("어깨", "amber"),
    ("팔", "violet"),
    ("코어", "teal"),
    ("유산소", "orange"),
)


def seed_default_workout_muscle_groups(db: Session, tracker_id: int) -> list[WorkoutMuscleGroup]:
    """Seed the 7 default muscle groups for a newly created workout Tracker."""
    groups = [
        WorkoutMuscleGroup(
            tracker_id=tracker_id,
            name=name,
            color=color,
            display_order=order,
        )
        for order, (name, color) in enumerate(DEFAULT_WORKOUT_MUSCLE_GROUPS)
    ]
    db.add_all(groups)
    return groups
