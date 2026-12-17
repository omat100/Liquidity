from datetime import datetime, timezone
from mongoengine import (
    BooleanField,
    DateTimeField,
    Document,
    EmailField,
    FloatField,
    IntField,
    ListField,
    NULLIFY,
    PULL,
    ReferenceField,
    StringField,
)
from .business import Business, SHOP_TYPES
from .user import User

GROUP_TYPES = (
    "solo",
    "couple",
    "family",
    "friends",
    "student_group",
    "senior_group",
)

MOBILITY_PROFILES = (
    "standard",
    "reduced_mobility",
    "stroller_wheelchair",
    "elderly",
)

CUSTOMER_STATUSES = (
    "registered",
    "browsing",
    "queuing",
    "evacuating",
    "exited",
)


class Customer(Document):
    """Market attendee / crowd-twin guest profile (login optional for walk-ins)."""

    meta = {
        "collection": "customers",
        "indexes": [
            "venue_id",
            "status",
            "assigned_exit_id",
            "user",
            "preferred_shop_types",
        ],
    }

    # Optional account link & basic contact
    user = ReferenceField(User, reverse_delete_rule=NULLIFY, required=False)
    display_name = StringField(max_length=120)
    contact_email = EmailField(required=False)
    contact_phone = StringField(max_length=20)

    # Event & party profile
    venue_id = StringField(required=True, default="nye-waterfront", max_length=64)
    ticket_code = StringField(unique=True, sparse=True, max_length=40)
    party_size = IntField(required=True, default=1, min_value=1, max_value=20)
    dwell_time_min = IntField(default=45, min_value=0)
    evacuation_priority = IntField(default=1, min_value=1, max_value=5)  # 5 = highest priority
    group_type = StringField(choices=GROUP_TYPES, default="solo")
    mobility_profile = StringField(choices=MOBILITY_PROFILES, default="standard")
    needs_assistance = BooleanField(default=False)

    # Business / shop interactions
    preferred_shop_types = ListField(StringField(choices=SHOP_TYPES), default=list)
    current_business = ReferenceField(Business, reverse_delete_rule=NULLIFY, required=False)
    visited_businesses = ListField(
        ReferenceField(Business, reverse_delete_rule=PULL),
        default=list,
    )

    # MarketTwin crowd-twin & egress tracking (matches Rust sim / .mtwin units)
    entry_exit_id = StringField(max_length=32)     # e.g., "e2"
    assigned_exit_id = StringField(max_length=32)  # e.g., "e1", "e3"
    pos_x = FloatField(min_value=0.0)              # meters
    pos_y = FloatField(min_value=0.0)              # meters
    base_speed_mps = FloatField(default=1.25, min_value=0.2, max_value=2.5)
    congestion_norm = FloatField(default=0.0, min_value=0.0, max_value=1.0)
    in_hazard_zone = BooleanField(default=False)
    status = StringField(choices=CUSTOMER_STATUSES, default="browsing")
    egress_time_sec = FloatField(min_value=0.0)

    # Timestamps
    checked_in_at = DateTimeField()
    exited_at = DateTimeField()
    created_at = DateTimeField(default=lambda: datetime.now(timezone.utc))
    updated_at = DateTimeField(default=lambda: datetime.now(timezone.utc))

    def clean(self):
        if self.contact_email == "":
            self.contact_email = None
        elif self.contact_email:
            self.contact_email = self.contact_email.strip().lower()
        if self.ticket_code == "":
            self.ticket_code = None
        if self.display_name:
            self.display_name = self.display_name.strip()

    def save(self, *args, **kwargs):
        self.updated_at = datetime.now(timezone.utc)
        return super().save(*args, **kwargs)

    def to_dict(self) -> dict:
        return {
            "id": str(self.id),
            "user_id": str(self.user.id) if self.user else None,
            "display_name": self.display_name,
            "contact_email": self.contact_email,
            "contact_phone": self.contact_phone,
            "venue_id": self.venue_id,
            "ticket_code": self.ticket_code,
            "party_size": self.party_size,
            "dwell_time_min": self.dwell_time_min,
            "evacuation_priority": self.evacuation_priority,
            "group_type": self.group_type,
            "mobility_profile": self.mobility_profile,
            "needs_assistance": self.needs_assistance,
            "preferred_shop_types": list(self.preferred_shop_types),
            "current_business_id": str(self.current_business.id) if self.current_business else None,
            "visited_business_ids": [str(b.id) for b in self.visited_businesses],
            "entry_exit_id": self.entry_exit_id,
            "assigned_exit_id": self.assigned_exit_id,
            "pos_x": self.pos_x,
            "pos_y": self.pos_y,
            "base_speed_mps": self.base_speed_mps,
            "congestion_norm": self.congestion_norm,
            "in_hazard_zone": self.in_hazard_zone,
            "status": self.status,
            "egress_time_sec": self.egress_time_sec,
            "checked_in_at": self.checked_in_at.isoformat() if self.checked_in_at else None,
            "exited_at": self.exited_at.isoformat() if self.exited_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }