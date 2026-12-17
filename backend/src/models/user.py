from datetime import datetime, timezone
from mongoengine import (
    BooleanField,
    DateTimeField,
    Document,
    EmailField,
    IntField,
    ListField,
    StringField,
)

ROLE_CHOICES = (
    "organizer",
    "ops_manager",
    "vendor",
    "customer",
    "admin",
)


class User(Document):
    """Authenticated account for organizers, stall vendors, ops managers, or guests."""

    meta = {
        "collection": "users",
        "indexes": [
            "email",
            "username",
            "role",
            "assigned_venue_ids",
        ],
    }

    # Credentials (hash passwords in backend/src/auth/ before saving)
    email = EmailField(required=True, unique=True)
    username = StringField(required=True, unique=True, min_length=3, max_length=50)
    password_hash = StringField(required=True)

    # Profile & role
    full_name = StringField(required=True, max_length=120)
    phone = StringField(max_length=20)
    role = StringField(required=True, choices=ROLE_CHOICES, default="vendor")
    organization_name = StringField(max_length=150)

    # MarketTwin venue scope
    assigned_venue_ids = ListField(
        StringField(max_length=64),
        default=lambda: ["nye-waterfront"],
    )

    # Operational / auth tracking
    max_managed_stalls = IntField(default=5, min_value=0)
    failed_login_attempts = IntField(default=0, min_value=0)
    is_active = BooleanField(default=True)
    is_verified = BooleanField(default=False)
    last_login_at = DateTimeField()

    created_at = DateTimeField(default=lambda: datetime.now(timezone.utc))
    updated_at = DateTimeField(default=lambda: datetime.now(timezone.utc))

    def clean(self):
        if self.email:
            self.email = self.email.strip().lower()
        if self.username:
            self.username = self.username.strip().lower()
        if self.full_name:
            self.full_name = self.full_name.strip()

    def save(self, *args, **kwargs):
        self.updated_at = datetime.now(timezone.utc)
        return super().save(*args, **kwargs)

    def to_safe_dict(self) -> dict:
        """API-safe representation with password_hash excluded."""
        return {
            "id": str(self.id),
            "email": self.email,
            "username": self.username,
            "full_name": self.full_name,
            "phone": self.phone,
            "role": self.role,
            "organization_name": self.organization_name,
            "assigned_venue_ids": list(self.assigned_venue_ids),
            "max_managed_stalls": self.max_managed_stalls,
            "is_active": self.is_active,
            "is_verified": self.is_verified,
            "last_login_at": self.last_login_at.isoformat() if self.last_login_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }