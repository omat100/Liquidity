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

class User(Document):
    """Authenticated account for organizers, stall vendors, ops managers, or guests."""

    meta = {  # noqa: RUF012
        "collection": "users",
        "indexes": [
            "email",
            "username",
            "role",
        ],
    }

    email = EmailField(required=True, unique=True)
    username = StringField(required=True, unique=True, min_length=3, max_length=50)
    password_hash = StringField(required=True)

    created_at = DateTimeField(default=lambda: datetime.now(timezone.utc))
    updated_at = DateTimeField(default=lambda: datetime.now(timezone.utc))
