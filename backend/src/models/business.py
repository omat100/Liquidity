from datetime import datetime, timezone
from mongoengine import (
    BooleanField,
    DateTimeField,
    Document,
    EmbeddedDocument,
    EmbeddedDocumentField,
    FloatField,
    IntField,
    ListField,
    NULLIFY,
    ReferenceField,
    StringField,
)
from .user import User

# Single source of truth for shop / unit choices across business.py and customer.py
SHOP_TYPES = (
    "hot_food",
    "hot_drinks",
    "bakery_dessert",
    "winter_apparel",
    "crafts_gifts",
    "festive_decor",
    "heater_tent",
    "stage_entertainment",
    "first_aid_info",
    "warming_seating",
    "queue_control",
    "other",
)

# Frozen MarketTwin obstacle types (venue-layout.schema.json)
OBSTACLE_TYPES = (
    "stall",
    "heater_tent",
    "stage",
    "barricade",
)

OPERATING_STATUSES = (
    "draft",
    "open",
    "busy",
    "paused",
    "closed",
)


class CedarViolation(EmbeddedDocument):
    """Stores a single formal Cedar safety-policy refusal for UI highlighting."""

    rule_id = StringField(required=True, max_length=64)
    message = StringField(required=True, max_length=300)
    severity = StringField(choices=("error", "warning"), default="error")


class Business(Document):
    """Winter-market stall, tent, stage, or barricade linked to MarketTwin layouts."""

    meta = {
        "collection": "businesses",
        "indexes": [
            {
                "fields": ["venue_id", "obstacle_id"],
                "unique": True,
                "partialFilterExpression": {"obstacle_id": {"$type": "string"}},
            },
            "shop_type",
            "obstacle_type",
            "owner",
            "operating_status",
        ],
    }

    # Ownership & identity
    owner = ReferenceField(User, reverse_delete_rule=NULLIFY, required=False)
    name = StringField(required=True, max_length=120)
    label = StringField(max_length=60)  # Short map label (e.g., "Food Row W")
    description = StringField(max_length=500)

    # Required fields
    shop_type = StringField(required=True, choices=SHOP_TYPES)
    stall_number = IntField(min_value=1)

    # Operational state
    operating_status = StringField(choices=OPERATING_STATUSES, default="open")
    is_active = BooleanField(default=True)

    # MarketTwin layout geometry (meters, origin top-left, +x right, +y down)
    venue_id = StringField(required=True, default="nye-waterfront", max_length=64)
    obstacle_id = StringField(max_length=32)  # Maps to Konva / Rust / Cedar (e.g., "st1")
    obstacle_type = StringField(required=True, choices=OBSTACLE_TYPES, default="stall")
    x = FloatField(required=True, min_value=0.0, default=0.0)
    y = FloatField(required=True, min_value=0.0, default=0.0)
    w = FloatField(required=True, min_value=0.5, default=4.0)
    h = FloatField(required=True, min_value=0.5, default=4.0)

    # Capacity, queue & staffing metrics (IntFields)
    queue_capacity = IntField(default=20, min_value=0)
    current_queue_count = IntField(default=0, min_value=0)  # Uncapped so surges can overflow
    max_occupancy = IntField(default=30, min_value=0)
    staff_count = IntField(default=2, min_value=0)
    avg_service_time_sec = IntField(default=45, min_value=1)
    power_draw_watts = IntField(default=1500, min_value=0)
    weather_resilient = BooleanField(default=True)
    current_peak_density = FloatField(default=0.0, min_value=0.0)  # ppl/m^2

    # Cedar & fire-safety state (flagged rather than rejected on save)
    has_propane_heater = BooleanField(default=False)
    is_flammable_canvas = BooleanField(default=False)
    required_clearance_cm = IntField(default=300, min_value=0)  # 300 cm aisle; 250 cm heater
    cedar_compliant = BooleanField(default=True)
    cedar_violations = ListField(EmbeddedDocumentField(CedarViolation), default=list)

    created_at = DateTimeField(default=lambda: datetime.now(timezone.utc))
    updated_at = DateTimeField(default=lambda: datetime.now(timezone.utc))

    def clean(self):
        if self.name:
            self.name = self.name.strip()
        if not self.label and self.name:
            self.label = self.name[:60]
        if self.obstacle_id == "":
            self.obstacle_id = None
        if self.shop_type == "heater_tent" or self.obstacle_type == "heater_tent":
            self.has_propane_heater = True

    def save(self, *args, **kwargs):
        self.updated_at = datetime.now(timezone.utc)
        return super().save(*args, **kwargs)

    def to_obstacle_dict(self) -> dict:
        """Exports the exact obstacle shape expected by venue-layout.schema.json."""
        return {
            "id": self.obstacle_id or str(self.id),
            "type": self.obstacle_type,
            "x": self.x,
            "y": self.y,
            "w": self.w,
            "h": self.h,
            "label": self.label or self.name,
        }

    def to_dict(self) -> dict:
        return {
            "id": str(self.id),
            "owner_id": str(self.owner.id) if self.owner else None,
            "name": self.name,
            "label": self.label,
            "description": self.description,
            "shop_type": self.shop_type,
            "stall_number": self.stall_number,
            "operating_status": self.operating_status,
            "is_active": self.is_active,
            "venue_id": self.venue_id,
            "obstacle_id": self.obstacle_id,
            "obstacle_type": self.obstacle_type,
            "x": self.x,
            "y": self.y,
            "w": self.w,
            "h": self.h,
            "queue_capacity": self.queue_capacity,
            "current_queue_count": self.current_queue_count,
            "max_occupancy": self.max_occupancy,
            "staff_count": self.staff_count,
            "avg_service_time_sec": self.avg_service_time_sec,
            "power_draw_watts": self.power_draw_watts,
            "weather_resilient": self.weather_resilient,
            "current_peak_density": self.current_peak_density,
            "has_propane_heater": self.has_propane_heater,
            "is_flammable_canvas": self.is_flammable_canvas,
            "required_clearance_cm": self.required_clearance_cm,
            "cedar_compliant": self.cedar_compliant,
            "cedar_violations": [
                {"rule_id": v.rule_id, "message": v.message, "severity": v.severity}
                for v in self.cedar_violations
            ],
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }